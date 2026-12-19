/**
 * native_audio.rs
 * Motor de áudio nativo de baixa latência em Rust utilizando CPAL.
 *
 * Suporta:
 * - Drivers dedicados de hardware: ASIO e WASAPI Exclusive (Windows), CoreAudio (macOS), ALSA/JACK (Linux).
 * - Tamanhos de buffer ultra-baixos: 64, 128, 256 samples para latência inferior a 3-5ms.
 * - Roteamento de entrada (gravação de microfones e instrumentos físicos da placa de som).
 * - Monitoramento direto (Direct Monitoring) de latência zero para fones/monitores de estúdio.
 * - Síntese polifônica nativa de 32-bit float e acoplamento direto com o VstSessionManager.
 */

use std::sync::{Arc, Mutex, atomic::{AtomicBool, AtomicI32, Ordering}};
use serde::{Deserialize, Serialize};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{BufferSize, FromSample, Host, SampleFormat, SampleRate, SizedSample, Stream, StreamConfig};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NativeDeviceInfo {
    pub id: String,
    pub name: String,
    pub host_api: String, // "ASIO", "WASAPI", "CoreAudio", "ALSA"
    pub is_default_input: boolean_compat::BoolCompat,
    pub is_default_output: boolean_compat::BoolCompat,
    pub max_input_channels: u16,
    pub max_output_channels: u16,
    pub default_sample_rate: u32,
    pub supported_sample_rates: Vec<u32>,
    pub supported_buffer_sizes: Vec<u32>,
}

mod boolean_compat {
    pub type BoolCompat = bool;
}

fn default_sample_rate() -> u32 { 48000 }
fn default_buffer_size() -> u32 { 128 }
fn default_gain() -> f32 { 1.0 }

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct NativeAudioSettings {
    pub output_device_name: Option<String>,
    pub input_device_name: Option<String>,
    pub host_api: Option<String>, // "ASIO" | "WASAPI" | "CoreAudio"
    #[serde(default = "default_sample_rate")]
    pub sample_rate: u32,         // 44100, 48000, 96000
    #[serde(default = "default_buffer_size")]
    pub buffer_size: u32,         // 64, 128, 256, 512
    pub direct_monitoring: bool,  // Roteia entrada física direto na saída
    #[serde(default = "default_gain")]
    pub input_gain: f32,          // 0.0 a 2.0
    #[serde(default = "default_gain")]
    pub master_volume: f32,       // 0.0 a 1.5
}

impl Default for NativeAudioSettings {
    fn default() -> Self {
        Self {
            output_device_name: None,
            input_device_name: None,
            host_api: None,
            sample_rate: 48000,
            buffer_size: 128, // Ultra-baixa latência (2.67ms a 48kHz)
            direct_monitoring: false,
            input_gain: 1.0,
            master_volume: 1.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NativeEngineStatus {
    pub is_running: bool,
    pub active_host: String,
    pub active_output_device: String,
    pub active_input_device: String,
    pub sample_rate: u32,
    pub buffer_size: u32,
    pub latency_ms: f32,
    pub output_peak_db: f32,
    pub input_peak_db: f32,
    pub channel_peaks: Vec<f32>,
    pub direct_monitoring: bool,
}

// ─── Voz de Síntese Polifônica Nativa de 32 bits ─────────────────────────────────────

#[derive(Clone)]
struct NativeMidiVoice {
    note: u8,
    velocity: f32,
    phase: f32,
    phase_increment: f32,
    envelope: f32,
    decay_rate: f32,
    is_active: bool,
}

impl NativeMidiVoice {
    fn new(note: u8, velocity: u8, sample_rate: f32) -> Self {
        let freq = 440.0 * 2.0f32.powf((note as f32 - 69.0) / 12.0);
        let vel = (velocity as f32 / 127.0).clamp(0.05, 1.0);
        Self {
            note,
            velocity: vel,
            phase: 0.0,
            phase_increment: freq * 2.0 * std::f32::consts::PI / sample_rate,
            envelope: 1.0,
            decay_rate: 0.99996, // sustentação natural acústica enquanto a tecla é mantida
            is_active: true,
        }
    }

    fn render_sample(&mut self) -> f32 {
        if !self.is_active {
            return 0.0;
        }

        // Síntese harmônica acústica rica (fundamental + harmônicos quentes de baixa distorção)
        let sample = (self.phase.sin() + 0.35 * (self.phase * 2.0).sin() + 0.15 * (self.phase * 3.0).sin())
            * self.envelope
            * self.velocity
            * 0.28;

        self.phase = (self.phase + self.phase_increment) % (2.0 * std::f32::consts::PI);
        self.envelope *= self.decay_rate;

        if self.envelope < 0.0005 {
            self.is_active = false;
        }

        sample
    }
}

pub struct SendStream(pub Stream);
unsafe impl Send for SendStream {}
unsafe impl Sync for SendStream {}

const MONITOR_RING_CAP: usize = 8192;

pub struct LockFreeMonitorRing {
    buf: Vec<std::sync::atomic::AtomicU32>,
    write_idx: std::sync::atomic::AtomicUsize,
    read_idx: std::sync::atomic::AtomicUsize,
}

impl LockFreeMonitorRing {
    pub fn new() -> Self {
        let mut buf = Vec::with_capacity(MONITOR_RING_CAP);
        for _ in 0..MONITOR_RING_CAP {
            buf.push(std::sync::atomic::AtomicU32::new(0));
        }
        Self {
            buf,
            write_idx: std::sync::atomic::AtomicUsize::new(0),
            read_idx: std::sync::atomic::AtomicUsize::new(0),
        }
    }

    #[inline]
    pub fn available(&self) -> usize {
        let w = self.write_idx.load(Ordering::Acquire);
        let r = self.read_idx.load(Ordering::Relaxed);
        w.wrapping_sub(r)
    }

    #[inline]
    pub fn push(&self, sample: f32) {
        let w = self.write_idx.load(Ordering::Relaxed);
        let r = self.read_idx.load(Ordering::Acquire);
        if w.wrapping_sub(r) >= 512 {
            self.read_idx.store(w.wrapping_sub(256), Ordering::Release);
        }
        self.buf[w & (MONITOR_RING_CAP - 1)].store(sample.to_bits(), Ordering::Relaxed);
        self.write_idx.store(w.wrapping_add(1), Ordering::Release);
    }

    #[inline]
    pub fn pop(&self) -> Option<f32> {
        let r = self.read_idx.load(Ordering::Relaxed);
        let w = self.write_idx.load(Ordering::Acquire);
        if r == w {
            return None;
        }
        let bits = self.buf[r & (MONITOR_RING_CAP - 1)].load(Ordering::Relaxed);
        self.read_idx.store(r.wrapping_add(1), Ordering::Release);
        Some(f32::from_bits(bits))
    }

    #[inline]
    pub fn clear(&self) {
        let w = self.write_idx.load(Ordering::Acquire);
        self.read_idx.store(w, Ordering::Release);
    }
}

// ─── Motor de Áudio Nativo Principal ─────────────────────────────────────────────────

pub struct NativeAudioEngine {
    settings: NativeAudioSettings,
    output_stream: Option<SendStream>,
    input_stream: Option<SendStream>,
    active_voices: Arc<Mutex<Vec<NativeMidiVoice>>>,
    input_monitor_ring: Arc<LockFreeMonitorRing>,
    recorded_input_buffer: Arc<Mutex<Vec<f32>>>,
    recorded_channel_buffers: Arc<Mutex<Vec<Vec<f32>>>>,
    direct_monitoring_flag: Arc<AtomicBool>,
    is_recording_flag: Arc<AtomicBool>,
    selected_input_channel: Arc<AtomicI32>,
    output_peak: Arc<Mutex<f32>>,
    input_peak: Arc<Mutex<f32>>,
    channel_peaks: Arc<Mutex<[f32; 8]>>,
    active_host_name: String,
    active_out_name: String,
    active_in_name: String,
    active_max_in_channels: u16,
    active_max_out_channels: u16,
}

impl NativeAudioEngine {
    pub fn new() -> Self {
        Self {
            settings: NativeAudioSettings::default(),
            output_stream: None,
            input_stream: None,
            active_voices: Arc::new(Mutex::new(Vec::with_capacity(32))),
            input_monitor_ring: Arc::new(LockFreeMonitorRing::new()),
            recorded_input_buffer: Arc::new(Mutex::new(Vec::with_capacity(48000 * 10))),
            recorded_channel_buffers: Arc::new(Mutex::new(vec![Vec::with_capacity(48000 * 10); 8])),
            direct_monitoring_flag: Arc::new(AtomicBool::new(false)),
            is_recording_flag: Arc::new(AtomicBool::new(false)),
            selected_input_channel: Arc::new(AtomicI32::new(-1)),
            output_peak: Arc::new(Mutex::new(-96.0)),
            input_peak: Arc::new(Mutex::new(-96.0)),
            channel_peaks: Arc::new(Mutex::new([-96.0; 8])),
            active_host_name: "Inativo".to_string(),
            active_out_name: "Nenhum".to_string(),
            active_in_name: "Nenhum".to_string(),
            active_max_in_channels: 0,
            active_max_out_channels: 0,
        }
    }

    fn build_typed_output_stream<T>(
        out_device: &cpal::Device,
        out_config: &StreamConfig,
        voices_clone: Arc<Mutex<Vec<NativeMidiVoice>>>,
        direct_mon_clone: Arc<AtomicBool>,
        mon_ring_clone: Arc<LockFreeMonitorRing>,
        out_peak_clone: Arc<Mutex<f32>>,
        master_vol: f32,
    ) -> Result<Stream, String>
    where
        T: SizedSample + FromSample<f32>,
    {
        let out_ch_usize = (out_config.channels as usize).max(1);
        let mut last_mon_sample: f32 = 0.0;
        let mut mon_primed: bool = false;
        let mut inst_l = vec![0.0f32; 2048];
        let mut inst_r = vec![0.0f32; 2048];
        let mut mon_l = vec![0.0f32; 2048];
        let mut mon_r = vec![0.0f32; 2048];
        out_device
            .build_output_stream(
                out_config,
                move |data: &mut [T], _: &cpal::OutputCallbackInfo| {
                    let num_frames = data.len() / out_ch_usize;
                    let mut max_abs: f32 = 0.0;
                    let direct_mon = direct_mon_clone.load(Ordering::Relaxed);

                    if direct_mon && !mon_primed {
                        if mon_ring_clone.available() >= 64 {
                            mon_primed = true;
                        }
                    } else if !direct_mon {
                        mon_primed = false;
                    }

                    if inst_l.len() < num_frames {
                        inst_l.resize(num_frames, 0.0);
                    }
                    if inst_r.len() < num_frames {
                        inst_r.resize(num_frames, 0.0);
                    }
                    let il = &mut inst_l[..num_frames];
                    let ir = &mut inst_r[..num_frames];
                    il.fill(0.0);
                    ir.fill(0.0);
                    if let Ok(mut inst_mgr) = crate::vst_host::get_global_instrument_manager().try_lock() {
                        inst_mgr.render_all(il, ir);
                    }

                    if mon_l.len() < num_frames {
                        mon_l.resize(num_frames, 0.0);
                    }
                    if mon_r.len() < num_frames {
                        mon_r.resize(num_frames, 0.0);
                    }
                    let ml = &mut mon_l[..num_frames];
                    let mr = &mut mon_r[..num_frames];
                    for frame_idx in 0..num_frames {
                        let in_monitor = if direct_mon && mon_primed {
                            match mon_ring_clone.pop() {
                                Some(s) => {
                                    last_mon_sample = s;
                                    s
                                }
                                None => {
                                    mon_primed = false;
                                    last_mon_sample *= 0.995;
                                    last_mon_sample
                                }
                            }
                        } else {
                            last_mon_sample *= 0.995;
                            if last_mon_sample.abs() < 1e-6 {
                                last_mon_sample = 0.0;
                            }
                            last_mon_sample
                        };
                        ml[frame_idx] = in_monitor;
                        mr[frame_idx] = in_monitor;
                    }

                    if direct_mon {
                        if let Ok(mut fx_mgr) = crate::vst_host::get_global_input_fx_manager().try_lock() {
                            fx_mgr.process_stereo_all(ml, mr);
                        }
                    }

                    let mut voices_opt = voices_clone.try_lock().ok();

                    for frame_idx in 0..num_frames {
                        let mut synth_sample = 0.0f32;
                        if let Some(ref mut voices) = voices_opt {
                            for voice in voices.iter_mut() {
                                synth_sample += voice.render_sample();
                            }
                        }

                        let mut mixed_l = (synth_sample + il[frame_idx] + ml[frame_idx]) * master_vol;
                        let mut mixed_r = (synth_sample + ir[frame_idx] + mr[frame_idx]) * master_vol;

                        if mixed_l.is_nan() || mixed_l.is_infinite() {
                            mixed_l = 0.0;
                        } else {
                            mixed_l = mixed_l.clamp(-1.0, 1.0);
                        }
                        if mixed_r.is_nan() || mixed_r.is_infinite() {
                            mixed_r = 0.0;
                        } else {
                            mixed_r = mixed_r.clamp(-1.0, 1.0);
                        }

                        let abs = mixed_l.abs().max(mixed_r.abs());
                        if abs > max_abs {
                            max_abs = abs;
                        }

                        let base = frame_idx * out_ch_usize;
                        let s_l = T::from_sample(mixed_l);
                        let s_r = T::from_sample(mixed_r);
                        let s_zero = T::from_sample(0.0f32);
                        for c in 0..out_ch_usize {
                            data[base + c] = if c == 0 {
                                s_l
                            } else if c == 1 {
                                s_r
                            } else {
                                s_zero
                            };
                        }
                    }

                    if let Some(ref mut voices) = voices_opt {
                        voices.retain(|v| v.is_active);
                    }

                    if let Ok(mut peak_lock) = out_peak_clone.try_lock() {
                        *peak_lock = if max_abs > 1e-6 { 20.0 * max_abs.log10() } else { -96.0 };
                    }
                },
                |err| {
                    eprintln!("[NativeAudioEngine] Erro no stream de saída: {}", err);
                },
                None,
            )
            .map_err(|e| e.to_string())
    }

    fn build_typed_input_stream<T>(
        in_device: &cpal::Device,
        in_config: &StreamConfig,
        in_mon_ring: Arc<LockFreeMonitorRing>,
        direct_mon_clone: Arc<AtomicBool>,
        in_peak_clone: Arc<Mutex<f32>>,
        ch_peaks_clone: Arc<Mutex<[f32; 8]>>,
        rec_buffer_clone: Arc<Mutex<Vec<f32>>>,
        rec_channels_clone: Arc<Mutex<Vec<Vec<f32>>>>,
        is_rec_clone: Arc<AtomicBool>,
        sel_ch_clone: Arc<AtomicI32>,
        input_gain: f32,
    ) -> Result<Stream, String>
    where
        T: SizedSample,
        f32: FromSample<T>,
    {
        let ch_usize = (in_config.channels as usize).max(1);
        let in_sr = in_config.sample_rate.0;
        let mut tuner_scratch: Vec<f32> = Vec::with_capacity(512);
        in_device
            .build_input_stream(
                in_config,
                move |data: &[T], _: &cpal::InputCallbackInfo| {
                    let mut max_in_abs: f32 = 0.0;
                    let mut ch_max_abs = [0.0f32; 8];
                    let sel_ch = sel_ch_clone.load(Ordering::Relaxed);
                    let direct_mon = direct_mon_clone.load(Ordering::Relaxed);
                    let is_rec = is_rec_clone.load(Ordering::Relaxed);
                    let mut rec_guard = if is_rec { rec_buffer_clone.try_lock().ok() } else { None };
                    let mut rec_ch_guard = if is_rec { rec_channels_clone.try_lock().ok() } else { None };
                    tuner_scratch.clear();

                    if !direct_mon {
                        in_mon_ring.clear();
                    }

                    for frame in data.chunks_exact(ch_usize) {
                        for (c_idx, ch_v) in frame.iter().take(8).enumerate() {
                            let mut cs = ch_v.to_sample::<f32>() * input_gain;
                            if cs.is_nan() || cs.is_infinite() {
                                cs = 0.0;
                            }
                            let a = cs.abs();
                            if a > ch_max_abs[c_idx] {
                                ch_max_abs[c_idx] = a;
                            }
                            if let Some(ref mut rec_chs) = rec_ch_guard {
                                if c_idx < rec_chs.len() {
                                    rec_chs[c_idx].push(cs);
                                }
                            }
                        }

                        let raw_sample: f32 = if sel_ch >= 0 && (sel_ch as usize) < frame.len() {
                            frame[sel_ch as usize].to_sample::<f32>()
                        } else if frame.len() >= 2 {
                            (frame[0].to_sample::<f32>() + frame[1].to_sample::<f32>()) * 0.5
                        } else {
                            frame[0].to_sample::<f32>()
                        };

                        let mut s = raw_sample * input_gain;
                        if s.is_nan() || s.is_infinite() {
                            s = 0.0;
                        }
                        if sel_ch < 0 && frame.len() > 2 {
                            for ch_v in frame {
                                let a = (ch_v.to_sample::<f32>() * input_gain).abs();
                                if a > max_in_abs && !a.is_nan() {
                                    max_in_abs = a;
                                }
                            }
                        } else {
                            let abs = s.abs();
                            if abs > max_in_abs {
                                max_in_abs = abs;
                            }
                        }

                        if direct_mon {
                            in_mon_ring.push(s);
                        }
                        tuner_scratch.push(s);
                        if let Some(ref mut rec) = rec_guard {
                            rec.push(s);
                        }
                    }

                    if !tuner_scratch.is_empty() {
                        if let Ok(mut tb) = global_tuner_buffer().try_lock() {
                            tb.1 = in_sr;
                            tb.0.extend_from_slice(&tuner_scratch);
                            if tb.0.len() > 2048 {
                                let excess = tb.0.len() - 2048;
                                tb.0.drain(0..excess);
                            }
                        }
                    }

                    if let Ok(mut in_p) = in_peak_clone.try_lock() {
                        *in_p = if max_in_abs > 1e-6 { 20.0 * max_in_abs.log10() } else { -96.0 };
                    }
                    if let Ok(mut ch_p) = ch_peaks_clone.try_lock() {
                        for c_idx in 0..8 {
                            ch_p[c_idx] = if ch_max_abs[c_idx] > 1e-6 { 20.0 * ch_max_abs[c_idx].log10() } else { -96.0 };
                        }
                    }
                },
                |err| {
                    eprintln!("[NativeAudioEngine] Erro no stream de entrada: {}", err);
                },
                None,
            )
            .map_err(|e| e.to_string())
    }

    fn find_preferred_hardware_device(
        host: &Host,
        _is_input: bool,
        hint: Option<&str>,
    ) -> Option<cpal::Device> {
        let hint_lower = hint.unwrap_or("").to_lowercase();
        let is_generic_wrapper = |n: &str| {
            let nl = n.to_lowercase();
            nl.contains("asio4all") || nl.contains("flexasio") || nl.contains("jack")
        };
        let brand_kws = [
            "umc", "behringer", "scarlett", "focusrite", "presonus",
            "steinberg", "audient", "motu", "arturia", "m-audio", "volt",
        ];

        // Importante no ASIO: iterar lazily sem .collect() para não manter múltiplos drivers carregados ao mesmo tempo
        if hint_lower.is_empty() == false {
            if let Ok(devices) = host.devices() {
                for d in devices {
                    if let Ok(n) = d.name() {
                        let nl = n.to_lowercase();
                        if !is_generic_wrapper(&n) && brand_kws.iter().any(|kw| hint_lower.contains(kw) && nl.contains(kw)) {
                            return Some(d);
                        }
                    }
                }
            }
        }

        if let Ok(devices) = host.devices() {
            for d in devices {
                if let Ok(n) = d.name() {
                    let nl = n.to_lowercase();
                    if !is_generic_wrapper(&n) && brand_kws.iter().any(|kw| nl.contains(kw)) {
                        return Some(d);
                    }
                }
            }
        }

        if let Ok(devices) = host.devices() {
            for d in devices {
                if let Ok(n) = d.name() {
                    if !is_generic_wrapper(&n) {
                        return Some(d);
                    }
                }
            }
        }

        None
    }

    /// Lista todos os dispositivos de áudio físicos disponíveis (ASIO, WASAPI, CoreAudio, ALSA)
    pub fn get_available_devices() -> Vec<NativeDeviceInfo> {
        static CACHED_ASIO_DEVICES: std::sync::Mutex<Option<Vec<NativeDeviceInfo>>> = std::sync::Mutex::new(None);
        let mut list = Vec::new();

        // 1. Tentar host ASIO se compilado no Windows (cacheado para nunca re-enumerar drivers ASIO com stream ativo)
        #[cfg(all(target_os = "windows", feature = "asio"))]
        {
            let cached = CACHED_ASIO_DEVICES.lock().ok().and_then(|g| g.clone());
            if let Some(asio_devs) = cached {
                list.extend(asio_devs);
            } else {
                let asio_running = get_native_audio_engine()
                    .lock()
                    .map(|e| e.output_stream.is_some() && e.active_host_name == "ASIO")
                    .unwrap_or(false);

                if !asio_running {
                    if let Ok(asio_host) = cpal::host_from_id(cpal::HostId::Asio) {
                        let mut asio_list = Vec::new();
                        Self::collect_host_devices(&asio_host, "ASIO", &mut asio_list);
                        if !asio_list.is_empty() {
                            if let Ok(mut guard) = CACHED_ASIO_DEVICES.lock() {
                                *guard = Some(asio_list.clone());
                            }
                            list.extend(asio_list);
                        }
                    }
                } else if let Ok(eng) = get_native_audio_engine().lock() {
                    if !eng.active_out_name.is_empty() && eng.active_out_name != "Nenhum" {
                        list.push(NativeDeviceInfo {
                            id: format!("ASIO:{}", eng.active_out_name),
                            name: eng.active_out_name.clone(),
                            host_api: "ASIO".to_string(),
                            is_default_input: true,
                            is_default_output: true,
                            max_input_channels: eng.active_max_in_channels.max(2),
                            max_output_channels: eng.active_max_out_channels.max(2),
                            default_sample_rate: eng.settings.sample_rate,
                            supported_sample_rates: vec![44100, 48000, 88200, 96000, 192000],
                            supported_buffer_sizes: vec![64, 128, 256, 512, 1024],
                        });
                    }
                }
            }
        }

        // 2. Host padrão do SO (WASAPI no Windows, CoreAudio no macOS, ALSA no Linux)
        let default_host = cpal::default_host();
        let host_name = default_host.id().name();
        Self::collect_host_devices(&default_host, host_name, &mut list);

        list
    }

    fn collect_host_devices(host: &Host, host_name: &str, list: &mut Vec<NativeDeviceInfo>) {
        let default_in = host.default_input_device().and_then(|d| d.name().ok());
        let default_out = host.default_output_device().and_then(|d| d.name().ok());

        let mut host_list: Vec<NativeDeviceInfo> = Vec::new();
        if let Ok(devices) = host.devices() {
            for dev in devices {
                if let Ok(name) = dev.name() {
                    let mut max_in = 0;
                    let mut max_out = 0;
                    let mut rates = Vec::new();

                    if let Ok(def_in) = dev.default_input_config() {
                        max_in = max_in.max(def_in.channels());
                    }
                    if let Ok(configs) = dev.supported_input_configs() {
                        for c in configs {
                            max_in = max_in.max(c.channels());
                            rates.push(c.min_sample_rate().0);
                            rates.push(c.max_sample_rate().0);
                        }
                    }

                    if let Ok(def_out) = dev.default_output_config() {
                        max_out = max_out.max(def_out.channels());
                    }
                    if let Ok(configs) = dev.supported_output_configs() {
                        for c in configs {
                            max_out = max_out.max(c.channels());
                            rates.push(c.min_sample_rate().0);
                            rates.push(c.max_sample_rate().0);
                        }
                    }

                    rates.sort_unstable();
                    rates.dedup();
                    let standard_rates: Vec<u32> = [44100, 48000, 88200, 96000, 192000]
                        .iter()
                        .filter(|&&r| rates.is_empty() || (r >= *rates.first().unwrap_or(&44100) && r <= *rates.last().unwrap_or(&192000)))
                        .copied()
                        .collect();

                    let is_def_in = default_in.as_ref().map(|d| d == &name).unwrap_or(false);
                    let is_def_out = default_out.as_ref().map(|d| d == &name).unwrap_or(false);

                    host_list.push(NativeDeviceInfo {
                        id: format!("{}:{}", host_name, name),
                        name: name.clone(),
                        host_api: host_name.to_string(),
                        is_default_input: is_def_in,
                        is_default_output: is_def_out,
                        max_input_channels: max_in,
                        max_output_channels: max_out,
                        default_sample_rate: 48000,
                        supported_sample_rates: if standard_rates.is_empty() { vec![44100, 48000] } else { standard_rates },
                        supported_buffer_sizes: vec![64, 128, 256, 512, 1024],
                    });
                }
            }
        }

        let has_dedicated_hw_asio = host_name == "ASIO"
            && host_list.iter().any(|d| {
                let nl = d.name.to_lowercase();
                !nl.contains("asio4all") && !nl.contains("flexasio") && !nl.contains("jack")
            });
        if has_dedicated_hw_asio {
            host_list.retain(|d| {
                let nl = d.name.to_lowercase();
                !nl.contains("asio4all") && !nl.contains("flexasio") && !nl.contains("jack")
            });
        }
        list.extend(host_list);
    }

    /// Inicializa os streams de áudio de ultra-baixa latência (ASIO / WASAPI / CoreAudio)
    pub fn start(&mut self, settings: NativeAudioSettings) -> Result<NativeEngineStatus, String> {
        // Se já estiver rodando com exatamente a mesma configuração de hardware, evita reiniciar o driver ASIO
        if self.output_stream.is_some()
            && self.input_stream.is_some()
            && self.settings.host_api == settings.host_api
            && self.settings.output_device_name == settings.output_device_name
            && self.settings.input_device_name == settings.input_device_name
            && self.settings.sample_rate == settings.sample_rate
            && self.settings.buffer_size == settings.buffer_size
        {
            self.direct_monitoring_flag.store(settings.direct_monitoring, Ordering::SeqCst);
            self.settings.direct_monitoring = settings.direct_monitoring;
            self.settings.input_gain = settings.input_gain;
            return Ok(self.get_status());
        }

        // 1. Seleciona o Host de Áudio (ASIO preferencial no Windows, CoreAudio no Mac)
        let host = if let Some(ref api_name) = settings.host_api {
            if api_name.to_uppercase() == "ASIO" {
                #[cfg(all(target_os = "windows", feature = "asio"))]
                {
                    cpal::host_from_id(cpal::HostId::Asio)
                        .map_err(|e| format!("Driver ASIO não encontrado ou não disponível: {}", e))?
                }
                #[cfg(not(all(target_os = "windows", feature = "asio")))]
                {
                    cpal::default_host()
                }
            } else {
                cpal::default_host()
            }
        } else {
            // Prioriza ASIO no Windows se disponível
            #[cfg(all(target_os = "windows", feature = "asio"))]
            {
                cpal::host_from_id(cpal::HostId::Asio).unwrap_or_else(|_| cpal::default_host())
            }
            #[cfg(not(all(target_os = "windows", feature = "asio")))]
            {
                cpal::default_host()
            }
        };

        let host_name = host.id().name().to_string();

        // Para o stream atual ANTES de enumerar drivers ASIO (evita carregar outro driver como JACK sobre o stream ativo)
        self.stop();

        // 2. Dispositivo de Saída (usa host.devices() para não carregar DLLs de ASIO4ALL/JACK durante a busca)
        let out_device = if let Some(ref dev_name) = settings.output_device_name {
            let nl = dev_name.to_lowercase();
            let is_generic = nl.contains("asio4all") || nl.contains("flexasio") || nl.contains("jack");
            if is_generic {
                Self::find_preferred_hardware_device(&host, false, None)
                    .or_else(|| host.devices().ok().and_then(|mut devs| devs.find(|d| d.name().map(|n| &n == dev_name).unwrap_or(false))))
                    .or_else(|| host.default_output_device())
                    .ok_or_else(|| format!("Dispositivo de saída '{}' não encontrado.", dev_name))?
            } else {
                host.devices()
                    .ok()
                    .and_then(|mut devs| devs.find(|d| d.name().map(|n| &n == dev_name).unwrap_or(false)))
                    .or_else(|| Self::find_preferred_hardware_device(&host, false, Some(dev_name)))
                    .or_else(|| host.default_output_device())
                    .ok_or_else(|| format!("Dispositivo de saída '{}' não encontrado.", dev_name))?
            }
        } else {
            Self::find_preferred_hardware_device(&host, false, None)
                .or_else(|| host.default_output_device())
                .ok_or_else(|| "Nenhum dispositivo de saída de áudio padrão encontrado.".to_string())?
        };

        let out_device_name = out_device.name().unwrap_or_else(|_| "Saída Principal".to_string());

        // Se o mesmo driver já está rodando, evita reinicializar o ASIO desnecessariamente
        if self.output_stream.is_some()
            && self.active_host_name == host_name
            && self.active_out_name == out_device_name
            && self.settings.sample_rate == settings.sample_rate
            && self.settings.buffer_size == settings.buffer_size
        {
            self.direct_monitoring_flag.store(settings.direct_monitoring, Ordering::SeqCst);
            return Ok(self.get_status());
        }

        self.stop();

        // 3. Configura Tamanho de Bloco Ultra-Baixo (128 ou 256) e Sample Rate (com fallback para config padrão do driver ASIO)
        let default_out_cfg = out_device.default_output_config().ok();
        let default_out_sr = default_out_cfg.as_ref().map(|c| c.sample_rate()).unwrap_or(SampleRate(settings.sample_rate));
        let default_out_ch = default_out_cfg.as_ref().map(|c| c.channels()).unwrap_or(2).clamp(1, 8);
        let max_out_ch = out_device
            .supported_output_configs()
            .ok()
            .and_then(|cfgs| cfgs.map(|c| c.channels()).max())
            .unwrap_or(default_out_ch)
            .clamp(1, 8);

        let mut candidate_out_channels = vec![2u16];
        if !candidate_out_channels.contains(&default_out_ch) { candidate_out_channels.push(default_out_ch); }
        if !candidate_out_channels.contains(&max_out_ch) { candidate_out_channels.push(max_out_ch); }

        let mut candidate_srs = vec![SampleRate(settings.sample_rate)];
        if !candidate_srs.contains(&default_out_sr) { candidate_srs.push(default_out_sr); }
        for fallback_sr in [SampleRate(48000), SampleRate(44100)] {
            if !candidate_srs.contains(&fallback_sr) { candidate_srs.push(fallback_sr); }
        }

        let out_sample_format = default_out_cfg
            .as_ref()
            .map(|c| c.sample_format())
            .unwrap_or(SampleFormat::F32);

        let mut candidate_out_formats = Vec::new();
        if matches!(out_sample_format, SampleFormat::F32 | SampleFormat::I32 | SampleFormat::I16) {
            candidate_out_formats.push(out_sample_format);
        }
        for fmt in [SampleFormat::F32, SampleFormat::I32, SampleFormat::I16] {
            if !candidate_out_formats.contains(&fmt) {
                candidate_out_formats.push(fmt);
            }
        }

        let buffer_size = BufferSize::Fixed(settings.buffer_size);
        let mut active_sample_rate = SampleRate(settings.sample_rate);

        // 4. Criação do Stream de Saída em Alta Fidelidade (F32 / I32 / I16 para ASIO e WASAPI)
        let mut built_out_stream: Option<Stream> = None;
        let mut last_out_err = String::new();

        'out_loop: for &out_fmt in &candidate_out_formats {
          for &out_ch in &candidate_out_channels {
            for &sr_try in &candidate_srs {
              for out_buf_try in [buffer_size, BufferSize::Default] {
                let out_config = StreamConfig {
                    channels: out_ch,
                    sample_rate: sr_try,
                    buffer_size: out_buf_try,
                };
                self.direct_monitoring_flag.store(settings.direct_monitoring, Ordering::SeqCst);

                let res = match out_fmt {
                    SampleFormat::I32 => Self::build_typed_output_stream::<i32>(
                        &out_device,
                        &out_config,
                        self.active_voices.clone(),
                        self.direct_monitoring_flag.clone(),
                        self.input_monitor_ring.clone(),
                        self.output_peak.clone(),
                        settings.master_volume,
                    ),
                    SampleFormat::I16 => Self::build_typed_output_stream::<i16>(
                        &out_device,
                        &out_config,
                        self.active_voices.clone(),
                        self.direct_monitoring_flag.clone(),
                        self.input_monitor_ring.clone(),
                        self.output_peak.clone(),
                        settings.master_volume,
                    ),
                    _ => Self::build_typed_output_stream::<f32>(
                        &out_device,
                        &out_config,
                        self.active_voices.clone(),
                        self.direct_monitoring_flag.clone(),
                        self.input_monitor_ring.clone(),
                        self.output_peak.clone(),
                        settings.master_volume,
                    ),
                };

                match res {
                    Ok(s) => {
                        active_sample_rate = sr_try;
                        built_out_stream = Some(s);
                        println!(
                            "[NativeAudioEngine] Saída iniciada: '{}' ({}ch @ {}Hz, {:?})",
                            out_device_name, out_ch, sr_try.0, out_fmt
                        );
                        break 'out_loop;
                    }
                    Err(e) => {
                        last_out_err = format!("Falha ao construir stream de saída ({:?}, {:?}): {}", out_config, out_fmt, e);
                    }
                }
              }
            }
          }
        }

        let out_stream = built_out_stream.ok_or(last_out_err)?;

        // 5. Stream de Entrada de Áudio (construído ANTES de chamar play() na saída para não travar buffers ASIO)
        let in_device_res = if host_name == "ASIO" {
            // Em ASIO, entrada e saída compartilham o mesmo driver; re-enumerar host.devices() carregaria outros drivers ASIO (ex: JACK) e derrubaria o driver ativo
            Some(out_device.clone())
        } else if let Some(ref in_name) = settings.input_device_name {
            let nl = in_name.to_lowercase();
            let is_generic = nl.contains("asio4all") || nl.contains("flexasio") || nl.contains("jack");
            if is_generic {
                Self::find_preferred_hardware_device(&host, true, None)
                    .or_else(|| host.devices().ok().and_then(|mut devs| devs.find(|d| d.name().map(|n| &n == in_name).unwrap_or(false))))
                    .or_else(|| host.default_input_device())
            } else {
                host.devices()
                    .ok()
                    .and_then(|mut devs| devs.find(|d| d.name().map(|n| &n == in_name).unwrap_or(false)))
                    .or_else(|| Self::find_preferred_hardware_device(&host, true, Some(in_name)))
                    .or_else(|| host.default_input_device())
            }
        } else {
            Self::find_preferred_hardware_device(&host, true, None)
                .or_else(|| host.default_input_device())
        };

        let mut active_in_str = "Nenhum".to_string();

        let mut active_in_ch_count: u16 = 0;

        if let Some(in_device) = in_device_res {
            active_in_str = in_device.name().unwrap_or_else(|_| "Entrada Principal".to_string());

            let default_in_cfg = in_device.default_input_config().ok();
            let in_sample_format = default_in_cfg
                .as_ref()
                .map(|c| c.sample_format())
                .unwrap_or(SampleFormat::F32);
            let mut candidate_in_formats = Vec::new();
            if matches!(in_sample_format, SampleFormat::F32 | SampleFormat::I32 | SampleFormat::I16) {
                candidate_in_formats.push(in_sample_format);
            }
            for fmt in [SampleFormat::I32, SampleFormat::F32, SampleFormat::I16] {
                if !candidate_in_formats.contains(&fmt) {
                    candidate_in_formats.push(fmt);
                }
            }

            let def_in_ch = default_in_cfg.as_ref().map(|c| c.channels()).unwrap_or(0);
            let max_supported_ch = in_device
                .supported_input_configs()
                .ok()
                .and_then(|cfgs| cfgs.map(|c| c.channels()).max())
                .unwrap_or(0)
                .max(def_in_ch)
                .clamp(0, 8);

            let mut candidate_channels = Vec::new();
            if max_supported_ch >= 4 {
                candidate_channels.push(max_supported_ch);
            }
            if host_name == "ASIO" && !candidate_channels.contains(&4) {
                candidate_channels.push(4);
            }
            if max_supported_ch > 0 && !candidate_channels.contains(&max_supported_ch) {
                candidate_channels.push(max_supported_ch);
            }
            if !candidate_channels.contains(&2) { candidate_channels.push(2); }
            if !candidate_channels.contains(&1) { candidate_channels.push(1); }

            // Prioriza todos os canais físicos (ex.: 4ch da interface) antes de reduzir para 2ch/1ch
            'in_loop: for &ch_count in &candidate_channels {
              for &in_fmt in &candidate_in_formats {
                for buf_try in [buffer_size, BufferSize::Default] {
                  let in_config = StreamConfig {
                      channels: ch_count,
                      sample_rate: active_sample_rate,
                      buffer_size: buf_try,
                  };

                  let res = match in_fmt {
                      SampleFormat::I32 => Self::build_typed_input_stream::<i32>(
                          &in_device,
                          &in_config,
                          self.input_monitor_ring.clone(),
                          self.direct_monitoring_flag.clone(),
                          self.input_peak.clone(),
                          self.channel_peaks.clone(),
                          self.recorded_input_buffer.clone(),
                          self.recorded_channel_buffers.clone(),
                          self.is_recording_flag.clone(),
                          self.selected_input_channel.clone(),
                          settings.input_gain,
                      ),
                      SampleFormat::I16 => Self::build_typed_input_stream::<i16>(
                          &in_device,
                          &in_config,
                          self.input_monitor_ring.clone(),
                          self.direct_monitoring_flag.clone(),
                          self.input_peak.clone(),
                          self.channel_peaks.clone(),
                          self.recorded_input_buffer.clone(),
                          self.recorded_channel_buffers.clone(),
                          self.is_recording_flag.clone(),
                          self.selected_input_channel.clone(),
                          settings.input_gain,
                      ),
                      _ => Self::build_typed_input_stream::<f32>(
                          &in_device,
                          &in_config,
                          self.input_monitor_ring.clone(),
                          self.direct_monitoring_flag.clone(),
                          self.input_peak.clone(),
                          self.channel_peaks.clone(),
                          self.recorded_input_buffer.clone(),
                          self.recorded_channel_buffers.clone(),
                          self.is_recording_flag.clone(),
                          self.selected_input_channel.clone(),
                          settings.input_gain,
                      ),
                  };

                  if let Ok(in_stream) = res {
                      let _ = in_stream.play();
                      self.input_stream = Some(SendStream(in_stream));
                      active_in_ch_count = ch_count;
                      println!(
                          "[NativeAudioEngine] Entrada iniciada: '{}' ({} canais físicos @ {}Hz, {:?})",
                          active_in_str, ch_count, active_sample_rate.0, in_fmt
                      );
                      break 'in_loop;
                  }
                }
              }
            }
        }

        out_stream.play().map_err(|e| format!("Falha ao iniciar playback de áudio: {}", e))?;
        self.output_stream = Some(SendStream(out_stream));
        self.settings = settings;
        self.active_host_name = host_name;
        self.active_out_name = out_device_name;
        self.active_in_name = active_in_str;
        self.active_max_in_channels = active_in_ch_count;
        self.active_max_out_channels = max_out_ch;

        Ok(self.get_status())
    }

    /// Desliga os streams de áudio do driver de hardware
    pub fn stop(&mut self) {
        if let Some(stream) = self.output_stream.take() {
            let _ = stream.0.pause();
        }
        if let Some(stream) = self.input_stream.take() {
            let _ = stream.0.pause();
        }
        if let Ok(mut voices) = self.active_voices.lock() {
            voices.clear();
        }
        self.active_host_name = "Inativo".to_string();
    }

    /// Dispara uma nota MIDI para ser renderizada com zero latência no driver nativo
    pub fn trigger_midi_note_on(&self, note: u8, velocity: u8) {
        if let Ok(mut voices) = self.active_voices.lock() {
            voices.retain(|v| v.note != note);
            voices.push(NativeMidiVoice::new(note, velocity, self.settings.sample_rate as f32));
        }
    }

    /// Libera uma nota MIDI
    pub fn trigger_midi_note_off(&self, note: u8) {
        if let Ok(mut voices) = self.active_voices.lock() {
            for v in voices.iter_mut() {
                if v.note == note {
                    v.decay_rate = 0.992; // release rápido ao soltar
                }
            }
        }
    }

    /// Silencia todas as vozes (Panic)
    pub fn panic(&self) {
        if let Ok(mut voices) = self.active_voices.lock() {
            voices.clear();
        }
    }

    /// Habilita ou desabilita direct monitoring (retorno de fone sem delay)
    pub fn set_direct_monitoring(&self, enabled: bool) {
        self.direct_monitoring_flag.store(enabled, Ordering::SeqCst);
    }

    /// Seleciona o canal físico ativo (0, 1, 2, 3 ou -1 para estéreo) para monitoramento e gravação
    pub fn set_input_channel(&self, input_channel: Option<i32>) {
        self.selected_input_channel.store(input_channel.unwrap_or(-1), Ordering::SeqCst);
    }

    /// Inicia gravação física de microfones da placa no canal físico solicitado (0, 1, 2, 3...)
    pub fn start_recording(&self, input_channel: Option<i32>) {
        self.selected_input_channel.store(input_channel.unwrap_or(-1), Ordering::SeqCst);
        if let Ok(mut rec) = self.recorded_input_buffer.lock() {
            rec.clear();
        }
        if let Ok(mut rec_chs) = self.recorded_channel_buffers.lock() {
            for ch in rec_chs.iter_mut() {
                ch.clear();
            }
        }
        self.is_recording_flag.store(true, Ordering::SeqCst);
    }

    /// Finaliza gravação e retorna os dados de áudio em 32-bit float
    pub fn stop_recording(&self) -> Vec<f32> {
        self.is_recording_flag.store(false, Ordering::SeqCst);
        if let Ok(mut rec) = self.recorded_input_buffer.lock() {
            let data = rec.clone();
            rec.clear();
            data
        } else {
            Vec::new()
        }
    }

    /// Finaliza gravação multicanal e retorna buffers individuais por canal físico (0..7)
    pub fn stop_recording_multichannel(&self) -> Vec<Vec<f32>> {
        self.is_recording_flag.store(false, Ordering::SeqCst);
        if let Ok(mut rec) = self.recorded_input_buffer.lock() {
            rec.clear();
        }
        if let Ok(mut rec_chs) = self.recorded_channel_buffers.lock() {
            let data = rec_chs.clone();
            for ch in rec_chs.iter_mut() {
                ch.clear();
            }
            data
        } else {
            Vec::new()
        }
    }

    /// Finaliza gravação e grava arquivos WAV 32-bit Float IEEE (sem clipping) diretamente no disco
    pub fn stop_recording_wavs(&self) -> (Vec<String>, u32) {
        let channels = self.stop_recording_multichannel();
        let sr = self.settings.sample_rate.max(8000);
        let dir = std::env::temp_dir().join("sonority-recordings");
        let _ = std::fs::create_dir_all(&dir);
        let ts = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);

        let mut paths = Vec::with_capacity(channels.len());
        for (idx, samples) in channels.iter().enumerate() {
            if samples.is_empty() {
                paths.push(String::new());
                continue;
            }
            let file_path = dir.join(format!("rec_{}_ch{}.wav", ts, idx));
            if write_f32_wav_file(&file_path, samples, sr).is_ok() {
                paths.push(file_path.to_string_lossy().to_string());
            } else {
                paths.push(String::new());
            }
        }
        (paths, sr)
    }

    pub fn get_status(&self) -> NativeEngineStatus {
        let is_running = self.output_stream.is_some();
        let latency_ms = if is_running && self.settings.sample_rate > 0 {
            (self.settings.buffer_size as f32 / self.settings.sample_rate as f32) * 1000.0
        } else {
            0.0
        };

        let out_p = self.output_peak.lock().map(|p| *p).unwrap_or(-96.0);
        let in_p = self.input_peak.lock().map(|p| *p).unwrap_or(-96.0);
        let ch_p = self.channel_peaks.lock().map(|p| p.to_vec()).unwrap_or_else(|_| vec![-96.0; 8]);

        NativeEngineStatus {
            is_running,
            active_host: self.active_host_name.clone(),
            active_output_device: self.active_out_name.clone(),
            active_input_device: self.active_in_name.clone(),
            sample_rate: self.settings.sample_rate,
            buffer_size: self.settings.buffer_size,
            latency_ms,
            output_peak_db: out_p,
            input_peak_db: in_p,
            channel_peaks: ch_p,
            direct_monitoring: self.direct_monitoring_flag.load(Ordering::Relaxed),
        }
    }
}

// Singleton global protegido por Mutex
use std::sync::OnceLock;
static NATIVE_AUDIO_ENGINE: OnceLock<Mutex<NativeAudioEngine>> = OnceLock::new();

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NativeTunerResult {
    pub freq: f32,
    pub note: String,
    pub cents: f32,
    pub clarity: f32,
}

fn global_tuner_buffer() -> &'static Mutex<(Vec<f32>, u32)> {
    static BUF: OnceLock<Mutex<(Vec<f32>, u32)>> = OnceLock::new();
    BUF.get_or_init(|| Mutex::new((Vec::with_capacity(2048), 48000)))
}

pub fn detect_input_pitch() -> NativeTunerResult {
    let (samples, sr) = match global_tuner_buffer().lock() {
        Ok(g) => (g.0.clone(), g.1.max(8000)),
        Err(_) => {
            return NativeTunerResult {
                freq: 0.0,
                note: "--".to_string(),
                cents: 0.0,
                clarity: 0.0,
            }
        }
    };
    if samples.len() < 1024 {
        return NativeTunerResult {
            freq: 0.0,
            note: "--".to_string(),
            cents: 0.0,
            clarity: 0.0,
        };
    }

    let n = samples.len();
    let mean: f32 = samples.iter().sum::<f32>() / (n as f32);
    let mut centered: Vec<f32> = samples.iter().map(|&x| x - mean).collect();
    let energy: f32 = centered.iter().map(|&x| x * x).sum();
    let rms = (energy / (n as f32)).sqrt();
    if rms < 0.002 {
        return NativeTunerResult {
            freq: 0.0,
            note: "--".to_string(),
            cents: 0.0,
            clarity: 0.0,
        };
    }

    // Autocorrelation normalized (YIN-style CMNDF / NSDF) for 55 Hz - 1000 Hz
    let min_lag = ((sr as f32) / 1000.0).floor().max(16.0) as usize;
    let max_lag = ((sr as f32) / 55.0).ceil().min((n / 2) as f32) as usize;
    if max_lag <= min_lag + 2 {
        return NativeTunerResult {
            freq: 0.0,
            note: "--".to_string(),
            cents: 0.0,
            clarity: 0.0,
        };
    }

    let mut nsdf = vec![0.0f32; max_lag + 1];
    for lag in min_lag..=max_lag {
        let len = n - lag;
        let mut acf = 0.0f32;
        let mut norm = 0.0f32;
        for i in 0..len {
            let a = centered[i];
            let b = centered[i + lag];
            acf += a * b;
            norm += a * a + b * b;
        }
        nsdf[lag] = if norm > 1e-9 { (2.0 * acf) / norm } else { 0.0 };
    }

    // Find first strong peak above 0.45
    let mut best_lag = 0usize;
    let mut best_val = 0.0f32;
    let mut in_pos = false;
    let mut local_best_lag = 0usize;
    let mut local_best_val = 0.0f32;
    let overall_max = nsdf[min_lag..=max_lag].iter().copied().fold(0.0f32, f32::max);
    let thresh = (overall_max * 0.85).max(0.45);

    for lag in min_lag..=max_lag {
        let v = nsdf[lag];
        if v > 0.0 {
            if !in_pos {
                in_pos = true;
                local_best_lag = lag;
                local_best_val = v;
            } else if v > local_best_val {
                local_best_val = v;
                local_best_lag = lag;
            }
        } else if in_pos {
            in_pos = false;
            if local_best_val >= thresh {
                best_lag = local_best_lag;
                best_val = local_best_val;
                break;
            }
        }
    }
    if best_lag == 0 && local_best_val >= thresh {
        best_lag = local_best_lag;
        best_val = local_best_val;
    }

    if best_lag == 0 || best_val < 0.4 {
        return NativeTunerResult {
            freq: 0.0,
            note: "--".to_string(),
            cents: 0.0,
            clarity: best_val.max(0.0),
        };
    }

    // Parabolic interpolation
    let refined_lag = if best_lag > min_lag && best_lag < max_lag {
        let y0 = nsdf[best_lag - 1];
        let y1 = nsdf[best_lag];
        let y2 = nsdf[best_lag + 1];
        let denom = 2.0 * (y0 - 2.0 * y1 + y2);
        if denom.abs() > 1e-6 {
            (best_lag as f32) + (y0 - y2) / denom
        } else {
            best_lag as f32
        }
    } else {
        best_lag as f32
    };

    let freq = (sr as f32) / refined_lag.max(1.0);
    let midi_float = 69.0 + 12.0 * (freq / 440.0).log2();
    let midi_round = midi_float.round() as i32;
    let cents = (midi_float - (midi_round as f32)) * 100.0;
    const NAMES: [&str; 12] = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
    let note_idx = ((midi_round % 12) + 12) % 12;
    let octave = (midi_round / 12) - 1;
    let note = format!("{}{}", NAMES[note_idx as usize], octave);

    let _ = &mut centered;
    NativeTunerResult {
        freq,
        note,
        cents,
        clarity: best_val.clamp(0.0, 1.0),
    }
}

pub fn get_native_audio_engine() -> &'static Mutex<NativeAudioEngine> {
    NATIVE_AUDIO_ENGINE.get_or_init(|| Mutex::new(NativeAudioEngine::new()))
}

fn write_f32_wav_file(path: &std::path::Path, samples: &[f32], sample_rate: u32) -> std::io::Result<()> {
    use std::io::Write;
    let file = std::fs::File::create(path)?;
    let mut writer = std::io::BufWriter::with_capacity(65536, file);
    let data_bytes = (samples.len() * 4) as u32;
    let riff_size = 36u32.saturating_add(data_bytes);
    let byte_rate = sample_rate.saturating_mul(4);

    writer.write_all(b"RIFF")?;
    writer.write_all(&riff_size.to_le_bytes())?;
    writer.write_all(b"WAVE")?;
    writer.write_all(b"fmt ")?;
    writer.write_all(&16u32.to_le_bytes())?;
    writer.write_all(&3u16.to_le_bytes())?; // IEEE Float
    writer.write_all(&1u16.to_le_bytes())?; // Mono
    writer.write_all(&sample_rate.to_le_bytes())?;
    writer.write_all(&byte_rate.to_le_bytes())?;
    writer.write_all(&4u16.to_le_bytes())?;
    writer.write_all(&32u16.to_le_bytes())?;
    writer.write_all(b"data")?;
    writer.write_all(&data_bytes.to_le_bytes())?;

    for &s in samples {
        writer.write_all(&s.to_le_bytes())?;
    }
    writer.flush()
}
