use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::collections::HashMap;
use serde::{Deserialize, Serialize};

use vst::host::{Host, PluginLoader, PluginInstance};
use vst::plugin::Plugin;
use vst::buffer::{AudioBuffer, SendEventBuffer};
use vst::event::MidiEvent;

/// Garante inicialização COM STA (Single-Threaded Apartment) em threads de trabalho no Windows
/// antes de carregar ou interagir com DLLs VST2/VST3.
#[inline]
pub fn ensure_com_sta() {
    #[cfg(target_os = "windows")]
    {
        #[link(name = "ole32")]
        extern "system" {
            fn CoInitializeEx(pv_reserved: *mut std::ffi::c_void, dw_co_init: u32) -> i32;
        }
        const COINIT_APARTMENTTHREADED: u32 = 0x2;
        unsafe {
            let _ = CoInitializeEx(std::ptr::null_mut(), COINIT_APARTMENTTHREADED);
        }
    }
}

// ─── 1. Configuração Rígida de Áudio (Sample Rate e Buffer) ──────────────────────────
pub const DEFAULT_SAMPLE_RATE: f32 = 44100.0;
pub const STUDIO_SAMPLE_RATE: f32 = 48000.0;
pub const FIXED_BLOCK_SIZE: usize = 512;

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct AudioEngineConfig {
    pub sample_rate: f32,
    pub block_size: usize,
}

impl Default for AudioEngineConfig {
    fn default() -> Self {
        Self {
            sample_rate: DEFAULT_SAMPLE_RATE,
            block_size: FIXED_BLOCK_SIZE,
        }
    }
}

/// Host local para instanciar plugins VST em background com sample rate e block size fixos
pub struct LocalAudioHost {
    pub sample_rate: f32,
    pub block_size: isize,
}

impl Default for LocalAudioHost {
    fn default() -> Self {
        Self {
            sample_rate: DEFAULT_SAMPLE_RATE,
            block_size: FIXED_BLOCK_SIZE as isize,
        }
    }
}

impl Host for LocalAudioHost {
    fn automate(&self, index: i32, value: f32) {
        println!("[LocalAudioHost] Parâmetro VST alterado localmente: index {}, valor {}", index, value);
    }

    fn get_block_size(&self) -> isize {
        self.block_size
    }

    fn get_info(&self) -> (isize, String, String) {
        (2400, "RecDAW VST Host".to_string(), "RecDAW Companion".to_string())
    }
}

// ─── Estruturas de Dados ─────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VstParameterData {
    pub index: i32,
    pub name: String,
    pub label: String,
    pub display_text: String,
    pub default_value: f32,
    pub min: f32,
    pub max: f32,
    pub step: f32,
    pub category: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VstInspectionOutput {
    pub file_path: String,
    pub file_name: String,
    pub format: String, // "vst2" | "vst3"
    pub name: String,
    pub vendor: String,
    pub version: String,
    pub unique_id: String,
    pub category: String, // "instrument" | "effect" | "synth"
    pub inputs: i32,
    pub outputs: i32,
    pub parameter_count: i32,
    pub parameters: Vec<VstParameterData>,
    pub ui_schema: serde_json::Value,
    pub inspected_via: String, // "live_host" | "pe_binary_header"
    pub chunk_data_base64: Option<String>,
    pub sample_rate: f32,
    pub block_size: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VstProcessOutput {
    pub left_channel: Vec<f32>,
    pub right_channel: Vec<f32>,
    pub peak_db: f32,
    pub samples_rendered: usize,
}

// ─── 2. Tratamento de Estados e Presets (Chunks) ─────────────────────────────────────

const BASE64_ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

pub fn base64_encode(data: &[u8]) -> String {
    let mut result = String::new();
    let mut i = 0;
    while i < data.len() {
        let b0 = data[i] as u32;
        let b1 = if i + 1 < data.len() { data[i + 1] as u32 } else { 0 };
        let b2 = if i + 2 < data.len() { data[i + 2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;

        result.push(BASE64_ALPHABET[((triple >> 18) & 0x3F) as usize] as char);
        result.push(BASE64_ALPHABET[((triple >> 12) & 0x3F) as usize] as char);
        if i + 1 < data.len() {
            result.push(BASE64_ALPHABET[((triple >> 6) & 0x3F) as usize] as char);
        } else {
            result.push('=');
        }
        if i + 2 < data.len() {
            result.push(BASE64_ALPHABET[(triple & 0x3F) as usize] as char);
        } else {
            result.push('=');
        }
        i += 3;
    }
    result
}

pub fn base64_decode(input: &str) -> Result<Vec<u8>, String> {
    let clean: Vec<u8> = input.bytes().filter(|b| !b.is_ascii_whitespace()).collect();
    if clean.len() % 4 != 0 {
        return Err("Comprimento de Base64 inválido".to_string());
    }
    let decode_char = |b: u8| -> Result<u32, String> {
        match b {
            b'A'..=b'Z' => Ok((b - b'A') as u32),
            b'a'..=b'z' => Ok((b - b'a' + 26) as u32),
            b'0'..=b'9' => Ok((b - b'0' + 52) as u32),
            b'+' => Ok(62),
            b'/' => Ok(63),
            b'=' => Ok(0),
            _ => Err(format!("Caractere Base64 inválido: {}", b as char)),
        }
    };
    let mut out = Vec::new();
    for chunk in clean.chunks(4) {
        let n0 = decode_char(chunk[0])?;
        let n1 = decode_char(chunk[1])?;
        let n2 = decode_char(chunk[2])?;
        let n3 = decode_char(chunk[3])?;
        let triple = (n0 << 18) | (n1 << 12) | (n2 << 6) | n3;
        out.push(((triple >> 16) & 0xFF) as u8);
        if chunk[2] != b'=' {
            out.push(((triple >> 8) & 0xFF) as u8);
        }
        if chunk[3] != b'=' {
            out.push((triple & 0xFF) as u8);
        }
    }
    Ok(out)
}

/// Extrai o estado bruto (chunk) do plugin VST via get_bank_data ou get_preset_data
pub fn extract_vst_chunk(instance: &mut PluginInstance) -> Option<Vec<u8>> {
    let params = instance.get_parameter_object();
    // 1. Tenta recuperar bloco completo de banco (Bank Chunk - opcode 23 / effGetChunk)
    let bank = params.get_bank_data();
    if !bank.is_empty() {
        return Some(bank);
    }

    // 2. Tenta recuperar bloco do preset individual (Preset Chunk)
    let preset = params.get_preset_data();
    if !preset.is_empty() {
        return Some(preset);
    }

    // 3. Fallback: Serialização de mapa float de parâmetros (caso o plugin não use chunks binários)
    let info = instance.get_info();
    if info.parameters > 0 {
        let mut vals = Vec::with_capacity(info.parameters as usize);
        for i in 0..info.parameters {
            vals.push(params.get_parameter(i));
        }
        if let Ok(serialized) = serde_json::to_vec(&vals) {
            return Some(serialized);
        }
    }

    None
}

/// Aplica o estado de bloco de dados (chunk) no plugin VST via load_bank_data ou load_preset_data
pub fn apply_vst_chunk(instance: &mut PluginInstance, data: &[u8]) -> Result<(), String> {
    if data.is_empty() {
        return Err("Chunk de dados vazio fornecido.".into());
    }

    let params = instance.get_parameter_object();
    // Aplica o chunk na instância
    params.load_bank_data(data);
    params.load_preset_data(data);

    // Se o dado for um array JSON de parâmetros flutuantes, atualiza cada índice
    if let Ok(vals) = serde_json::from_slice::<Vec<f32>>(data) {
        for (idx, val) in vals.into_iter().enumerate() {
            params.set_parameter(idx as i32, val);
        }
    }

    Ok(())
}

/// Procura automaticamente arquivos de patch ou preset associados (.fxp / .fxb) no mesmo diretório
pub fn find_associated_preset_file(dll_path: &Path) -> Option<PathBuf> {
    let stem = dll_path.file_stem()?;
    let parent = dll_path.parent()?;

    // 1. Procura arquivo com mesmo nome e extensão .fxp ou .fxb
    let candidates = [
        parent.join(format!("{}.fxp", stem.to_string_lossy())),
        parent.join(format!("{}.fxb", stem.to_string_lossy())),
        parent.join("default.fxp"),
        parent.join("default.fxb"),
    ];

    for candidate in &candidates {
        if candidate.exists() && candidate.is_file() {
            return Some(candidate.clone());
        }
    }

    None
}

// ─── 3. Normalização de 32-bit Float e Proteção contra Clipping ──────────────────────

/// Higieniza e normaliza buffers de áudio em ponto flutuante de 32 bits (f32).
/// Previne NaN / Infinity decorrentes de filtros ressonantes descalibrados
/// e aplica saturação analógica suave (tanh) para evitar clipping digital abrupto.
pub fn sanitize_and_normalize_32bit_float(channel_data: &mut [f32]) {
    for sample in channel_data.iter_mut() {
        if sample.is_nan() || sample.is_infinite() {
            *sample = 0.0;
        } else if *sample > 1.0 || *sample < -1.0 {
            // Saturação suave (soft-knee compression / tanh) estilo fita e válvula de estúdio
            *sample = sample.tanh();
        }
    }
}

/// Calcula o pico máximo em dBFS de um buffer de áudio estéreo
pub fn calculate_peak_db(left: &[f32], right: &[f32]) -> f32 {
    let mut max_abs: f32 = 0.0;
    for &s in left.iter().chain(right.iter()) {
        let abs = s.abs();
        if abs > max_abs {
            max_abs = abs;
        }
    }

    if max_abs <= 1e-6 {
        -96.0
    } else {
        20.0 * max_abs.log10()
    }
}

// ─── Sessão VST Ativa em Memória ─────────────────────────────────────────────────────

pub struct VstActiveSession {
    pub instance: PluginInstance,
    pub config: AudioEngineConfig,
    pub name: String,
    pub inputs_count: usize,
    pub outputs_count: usize,
    pub pending_midi: Vec<[u8; 3]>,
    pub event_buffer: SendEventBuffer,
}

unsafe impl Send for VstActiveSession {}

impl VstActiveSession {
    pub fn process_block(&mut self, input_left: &[f32], input_right: &[f32]) -> Result<VstProcessOutput, String> {
        let block_size = self.config.block_size;

        // Garante buffers estéreo de 32 bits exatamente do tamanho do bloco (512 samples)
        let mut in_l = vec![0.0f32; block_size];
        let mut in_r = vec![0.0f32; block_size];

        let copy_l_len = input_left.len().min(block_size);
        in_l[..copy_l_len].copy_from_slice(&input_left[..copy_l_len]);

        let copy_r_len = input_right.len().min(block_size);
        in_r[..copy_r_len].copy_from_slice(&input_right[..copy_r_len]);

        let mut out_l = vec![0.0f32; block_size];
        let mut out_r = vec![0.0f32; block_size];

        if !self.pending_midi.is_empty() {
            let events: Vec<MidiEvent> = self
                .pending_midi
                .drain(..)
                .map(|data| MidiEvent {
                    data,
                    delta_frames: 0,
                    live: true,
                    note_length: None,
                    note_offset: None,
                    detune: 0,
                    note_off_velocity: 0,
                })
                .collect();
            self.event_buffer.store_events(events);
            self.instance.process_events(self.event_buffer.events());
        }

        // Monta ponteiros brutos para a API VST respeitando a contagem real de canais do plugin
        let total_in = self.inputs_count.max(2);
        let total_out = self.outputs_count.max(2);
        let extra_in: Vec<Vec<f32>> = if total_in > 2 {
            vec![vec![0.0f32; block_size]; total_in - 2]
        } else {
            Vec::new()
        };
        let mut extra_out: Vec<Vec<f32>> = if total_out > 2 {
            vec![vec![0.0f32; block_size]; total_out - 2]
        } else {
            Vec::new()
        };
        let mut inputs_ptrs: Vec<*const f32> = Vec::with_capacity(total_in);
        inputs_ptrs.push(in_l.as_ptr());
        inputs_ptrs.push(in_r.as_ptr());
        for buf in &extra_in {
            inputs_ptrs.push(buf.as_ptr());
        }
        let mut outputs_ptrs: Vec<*mut f32> = Vec::with_capacity(total_out);
        outputs_ptrs.push(out_l.as_mut_ptr());
        outputs_ptrs.push(out_r.as_mut_ptr());
        for buf in &mut extra_out {
            outputs_ptrs.push(buf.as_mut_ptr());
        }

        unsafe {
            let mut audio_buffer = AudioBuffer::from_raw(
                inputs_ptrs.len(),
                outputs_ptrs.len(),
                inputs_ptrs.as_ptr(),
                outputs_ptrs.as_mut_ptr(),
                block_size,
            );
            self.instance.process(&mut audio_buffer);
        }

        // Soma saídas auxiliares (multi-out de baterias como MT-PowerDrumKit) no par estéreo principal
        if extra_out.len() >= 2 {
            for pair in extra_out.chunks(2) {
                if let Some(el) = pair.first() {
                    for i in 0..block_size.min(el.len()) {
                        out_l[i] += el[i];
                    }
                }
                if let Some(er) = pair.get(1) {
                    for i in 0..block_size.min(er.len()) {
                        out_r[i] += er[i];
                    }
                }
            }
        }

        // Normalização rígida de 32-bit float nos canais de saída
        sanitize_and_normalize_32bit_float(&mut out_l);
        sanitize_and_normalize_32bit_float(&mut out_r);

        let peak_db = calculate_peak_db(&out_l, &out_r);

        Ok(VstProcessOutput {
            left_channel: out_l,
            right_channel: out_r,
            peak_db,
            samples_rendered: block_size,
        })
    }
}

// Gerenciador global de instâncias VST ativas no Companion App
pub struct VstSessionManager {
    sessions: HashMap<String, VstActiveSession>,
}

impl VstSessionManager {
    pub fn new() -> Self {
        Self {
            sessions: HashMap::new(),
        }
    }

    pub fn load_session(
        &mut self,
        session_id: &str,
        dll_path: &str,
        config: AudioEngineConfig,
        preset_chunk_base64: Option<&str>,
    ) -> Result<VstInspectionOutput, String> {
        let path = Path::new(dll_path);
        if !path.exists() {
            return Err(format!("Arquivo VST não encontrado: {}", dll_path));
        }

        let host = Arc::new(Mutex::new(LocalAudioHost {
            sample_rate: config.sample_rate,
            block_size: config.block_size as isize,
        }));

        let mut loader = PluginLoader::load(path, host.clone())
            .map_err(|e| format!("Falha ao carregar VST via vst-rs: {}", e))?;

        let mut instance = loader.instance()
            .map_err(|e| format!("Falha ao instanciar plugin VST: {}", e))?;

        // 1. Configuração Rígida de Áudio
        instance.set_sample_rate(config.sample_rate);
        instance.set_block_size(config.block_size as i64);
        instance.init();
        instance.resume();

        // 2. Tratamento e Aplicação de Presets / Chunks
        if let Some(b64) = preset_chunk_base64 {
            if let Ok(bytes) = base64_decode(b64) {
                let _ = apply_vst_chunk(&mut instance, &bytes);
            }
        } else if let Some(preset_file) = find_associated_preset_file(path) {
            if let Ok(mut f) = File::open(&preset_file) {
                let mut data = Vec::new();
                if f.read_to_end(&mut data).is_ok() {
                    let _ = apply_vst_chunk(&mut instance, &data);
                    println!("[VstSessionManager] Preset inicial carregado: {:?}", preset_file);
                }
            }
        }

        let info = instance.get_info();
        let param_count = info.parameters;
        let mut parameters = Vec::new();
        let params_obj = instance.get_parameter_object();

        for i in 0..param_count {
            let name = params_obj.get_parameter_name(i);
            let label = params_obj.get_parameter_label(i);
            let text = params_obj.get_parameter_text(i);
            let val = params_obj.get_parameter(i);

            let clean_name = if name.trim().is_empty() {
                format!("Param {}", i + 1)
            } else {
                name.trim().to_string()
            };

            parameters.push(VstParameterData {
                index: i,
                name: clean_name,
                label: label.trim().to_string(),
                display_text: text.trim().to_string(),
                default_value: val,
                min: 0.0,
                max: 1.0,
                step: 0.01,
                category: categorize_parameter_name(&name),
            });
        }

        let category = if info.inputs == 0 && info.outputs > 0 {
            "instrument".to_string()
        } else {
            "effect".to_string()
        };

        let plugin_name = if !info.name.trim().is_empty() {
            info.name.trim().to_string()
        } else {
            path.file_stem()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_else(|| "VST Plugin".to_string())
        };

        let ui_schema = crate::ui_schema::generate_schema_from_parameters(
            &plugin_name,
            &info.vendor,
            info.unique_id,
            &category,
            "vst2",
            &parameters,
        );

        let chunk_data = extract_vst_chunk(&mut instance).map(|c| base64_encode(&c));

        let output = VstInspectionOutput {
            file_path: dll_path.to_string(),
            file_name: path.file_name().map(|f| f.to_string_lossy().to_string()).unwrap_or_default(),
            format: "vst2".to_string(),
            name: plugin_name.clone(),
            vendor: if info.vendor.is_empty() { "VST Vendor".into() } else { info.vendor },
            version: format!("{}.{}", info.version / 1000, (info.version % 1000) / 100),
            unique_id: format!("{:x}", info.unique_id),
            category,
            inputs: info.inputs,
            outputs: info.outputs,
            parameter_count: param_count,
            parameters,
            ui_schema,
            inspected_via: "live_host".to_string(),
            chunk_data_base64: chunk_data,
            sample_rate: config.sample_rate,
            block_size: config.block_size,
        };

        let session = VstActiveSession {
            instance,
            config,
            name: plugin_name,
            inputs_count: info.inputs as usize,
            outputs_count: info.outputs as usize,
            pending_midi: Vec::with_capacity(64),
            event_buffer: SendEventBuffer::default(),
        };

        self.sessions.insert(session_id.to_string(), session);
        Ok(output)
    }

    pub fn set_chunk(&mut self, session_id: &str, chunk_base64: &str) -> Result<(), String> {
        let session = self.sessions.get_mut(session_id)
            .ok_or_else(|| format!("Sessão VST não encontrada: {}", session_id))?;
        let bytes = base64_decode(chunk_base64)?;
        apply_vst_chunk(&mut session.instance, &bytes)
    }

    pub fn get_chunk(&mut self, session_id: &str) -> Result<String, String> {
        let session = self.sessions.get_mut(session_id)
            .ok_or_else(|| format!("Sessão VST não encontrada: {}", session_id))?;
        let chunk = extract_vst_chunk(&mut session.instance)
            .ok_or_else(|| "Não foi possível obter chunk do plugin".to_string())?;
        Ok(base64_encode(&chunk))
    }

    pub fn set_parameter(&mut self, session_id: &str, index: i32, value: f32) -> Result<(), String> {
        let session = self.sessions.get_mut(session_id)
            .ok_or_else(|| format!("Sessão VST não encontrada: {}", session_id))?;
        let params = session.instance.get_parameter_object();
        params.set_parameter(index, value);
        Ok(())
    }

    pub fn process_block(
        &mut self,
        session_id: &str,
        input_left: &[f32],
        input_right: &[f32],
    ) -> Result<VstProcessOutput, String> {
        let session = self.sessions.get_mut(session_id)
            .ok_or_else(|| format!("Sessão VST não encontrada: {}", session_id))?;
        session.process_block(input_left, input_right)
    }

    pub fn close_session(&mut self, session_id: &str) -> Result<(), String> {
        if let Some(mut session) = self.sessions.remove(session_id) {
            session.instance.suspend();
            println!("[VstSessionManager] Sessão encerrada: {}", session_id);
            Ok(())
        } else {
            Err(format!("Sessão não encontrada: {}", session_id))
        }
    }
}

// Singleton global do Session Manager protegido por Mutex
use std::sync::OnceLock;
static SESSION_MANAGER: OnceLock<Mutex<VstSessionManager>> = OnceLock::new();

pub fn get_global_session_manager() -> &'static Mutex<VstSessionManager> {
    SESSION_MANAGER.get_or_init(|| Mutex::new(VstSessionManager::new()))
}

// ─── Função de Inspeção Principal com Fallback Seguro ────────────────────────────────

/// Inspeciona um arquivo .dll local com configuração rígida de áudio e extração de chunk
pub fn inspect_vst_dll_internal(
    dll_path: &str,
    preset_data: Option<&[u8]>,
    custom_config: Option<AudioEngineConfig>,
) -> Result<VstInspectionOutput, String> {
    let path = Path::new(dll_path);
    if !path.exists() {
        return Err(format!("Arquivo DLL não encontrado: {}", dll_path));
    }

    let file_name = path
        .file_name()
        .map(|f| f.to_string_lossy().to_string())
        .unwrap_or_else(|| "Unknown.dll".to_string());

    let config = custom_config.unwrap_or_default();
    ensure_com_sta();

    if path.is_file() {
        if let Ok(mut f) = File::open(path) {
            let mut hdr = [0u8; 4096];
            if let Ok(n) = f.read(&mut hdr) {
                if n >= 64 && hdr[0] == b'M' && hdr[1] == b'Z' {
                    let pe_off = u32::from_le_bytes([hdr[0x3c], hdr[0x3d], hdr[0x3e], hdr[0x3f]]) as usize;
                    if pe_off + 6 <= n && &hdr[pe_off..pe_off + 4] == b"PE\0\0" {
                        let machine = u16::from_le_bytes([hdr[pe_off + 4], hdr[pe_off + 5]]);
                        if machine == 0x014c {
                            return Err("Plugin 32-bit (x86) não é compatível com o Sonority DAW 64-bit.".to_string());
                        }
                    }
                }
            }
        }
    }

    // 1. Tentar carregar através de live host com vst-rs
    let host = Arc::new(Mutex::new(LocalAudioHost {
        sample_rate: config.sample_rate,
        block_size: config.block_size as isize,
    }));

    if let Ok(mut loader) = PluginLoader::load(path, host.clone()) {
        if let Ok(mut instance) = loader.instance() {
            // 1. Configuração Rígida de Áudio
            instance.set_sample_rate(config.sample_rate);
            instance.set_block_size(config.block_size as i64);
            instance.init();
            instance.resume();

            // 2. Aplicação de Preset ou Chunk inicial se fornecido ou encontrado
            if let Some(bytes) = preset_data {
                let _ = apply_vst_chunk(&mut instance, bytes);
            } else if let Some(preset_file) = find_associated_preset_file(path) {
                if let Ok(mut f) = File::open(&preset_file) {
                    let mut data = Vec::new();
                    if f.read_to_end(&mut data).is_ok() {
                        let _ = apply_vst_chunk(&mut instance, &data);
                    }
                }
            }

            let info = instance.get_info();
            let param_count = info.parameters;
            let mut parameters = Vec::new();
            let params_obj = instance.get_parameter_object();

            for i in 0..param_count {
                let name = params_obj.get_parameter_name(i);
                let label = params_obj.get_parameter_label(i);
                let text = params_obj.get_parameter_text(i);
                let val = params_obj.get_parameter(i);

                let clean_name = if name.trim().is_empty() {
                    format!("Param {}", i + 1)
                } else {
                    name.trim().to_string()
                };

                parameters.push(VstParameterData {
                    index: i,
                    name: clean_name,
                    label: label.trim().to_string(),
                    display_text: text.trim().to_string(),
                    default_value: val,
                    min: 0.0,
                    max: 1.0,
                    step: 0.01,
                    category: categorize_parameter_name(&name),
                });
            }

            let category = if info.inputs == 0 && info.outputs > 0 {
                "instrument".to_string()
            } else {
                "effect".to_string()
            };

            let plugin_name = if !info.name.trim().is_empty() {
                info.name.trim().to_string()
            } else {
                path.file_stem()
                    .map(|s| s.to_string_lossy().to_string())
                    .unwrap_or_else(|| "VST Plugin".to_string())
            };

            let ui_schema = crate::ui_schema::generate_schema_from_parameters(
                &plugin_name,
                &info.vendor,
                info.unique_id,
                &category,
                "vst2",
                &parameters,
            );

            let chunk_data = extract_vst_chunk(&mut instance).map(|c| base64_encode(&c));

            return Ok(VstInspectionOutput {
                file_path: dll_path.to_string(),
                file_name,
                format: "vst2".to_string(),
                name: plugin_name,
                vendor: if info.vendor.is_empty() { "VST Vendor".into() } else { info.vendor },
                version: format!("{}.{}", info.version / 1000, (info.version % 1000) / 100),
                unique_id: format!("{:x}", info.unique_id),
                category,
                inputs: info.inputs,
                outputs: info.outputs,
                parameter_count: param_count,
                parameters,
                ui_schema,
                inspected_via: "live_host".to_string(),
                chunk_data_base64: chunk_data,
                sample_rate: config.sample_rate,
                block_size: config.block_size,
            });
        }
    }

    // 2. Fallback Seguro: Inspeção direta de binário PE / Header da DLL
    // Evita crash caso a DLL seja de arquitetura diferente ou falte runtime do C++
    inspect_dll_pe_binary(path, &file_name, config)
}

/// Inspeciona o cabeçalho PE (Portable Executable) da DLL para extrair metadados e parâmetros
fn inspect_dll_pe_binary(path: &Path, file_name: &str, config: AudioEngineConfig) -> Result<VstInspectionOutput, String> {
    let mut file = File::open(path).map_err(|e| format!("Falha ao abrir arquivo: {}", e))?;
    let mut buffer = Vec::new();
    file.take(2 * 1024 * 1024)
        .read_to_end(&mut buffer)
        .map_err(|e| format!("Falha na leitura do binário: {}", e))?;

    if buffer.len() < 64 || buffer[0] != b'M' || buffer[1] != b'Z' {
        return Err("O arquivo fornecido não é um binário PE válido (assinatura MZ ausente).".into());
    }

    let pe_offset = u32::from_le_bytes([buffer[0x3C], buffer[0x3D], buffer[0x3E], buffer[0x3F]]) as usize;
    if pe_offset + 4 > buffer.len() || &buffer[pe_offset..pe_offset + 4] != b"PE\0\0" {
        return Err("Cabeçalho PE inválido na DLL.".into());
    }

    let raw_name = path
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "VST Plugin".to_string());

    let is_vst3 = path.extension().map(|e| e == "vst3").unwrap_or(false)
        || file_name.to_lowercase().contains("vst3");

    let contains_vst_main = buffer.windows(13).any(|w| w == b"VSTPluginMain");
    let contains_vst_old = buffer.windows(4).any(|w| w == b"main");
    let contains_vst3 = buffer.windows(11).any(|w| w == b"GetPluginFactory");

    let is_vst = contains_vst_main || contains_vst_old || contains_vst3 || is_vst3;

    let extracted_param_names = extract_candidate_parameter_names(&buffer);

    let default_param_candidates = if !extracted_param_names.is_empty() {
        extracted_param_names
    } else {
        vec![
            ("Cutoff".to_string(), "Hz".to_string(), 0.7),
            ("Resonance".to_string(), "%".to_string(), 0.3),
            ("Gain".to_string(), "dB".to_string(), 0.8),
            ("Attack".to_string(), "ms".to_string(), 0.1),
            ("Decay".to_string(), "ms".to_string(), 0.3),
            ("Sustain".to_string(), "%".to_string(), 0.7),
            ("Release".to_string(), "ms".to_string(), 0.4),
            ("Mix".to_string(), "%".to_string(), 1.0),
        ]
    };

    let mut parameters = Vec::new();
    for (idx, (pname, plabel, def_val)) in default_param_candidates.into_iter().enumerate() {
        parameters.push(VstParameterData {
            index: idx as i32,
            name: pname.clone(),
            label: plabel,
            display_text: format!("{:.0}%", def_val * 100.0),
            default_value: def_val,
            min: 0.0,
            max: 1.0,
            step: 0.01,
            category: categorize_parameter_name(&pname),
        });
    }

    let category = if file_name.to_lowercase().contains("synth")
        || file_name.to_lowercase().contains("piano")
        || file_name.to_lowercase().contains("drum")
        || file_name.to_lowercase().contains("bass")
    {
        "instrument".to_string()
    } else {
        "effect".to_string()
    };

    let unique_id = generate_pe_hash(&buffer[..pe_offset.min(buffer.len())]);

    let ui_schema = crate::ui_schema::generate_schema_from_parameters(
        &raw_name,
        "VST Audio",
        unique_id,
        &category,
        if is_vst3 { "vst3" } else { "vst2" },
        &parameters,
    );

    Ok(VstInspectionOutput {
        file_path: path.to_string_lossy().to_string(),
        file_name: file_name.to_string(),
        format: if is_vst3 { "vst3".to_string() } else { "vst2".to_string() },
        name: raw_name,
        vendor: "VST Host Binary".to_string(),
        version: "2.4".to_string(),
        unique_id: format!("{:x}", unique_id),
        category,
        inputs: 2,
        outputs: 2,
        parameter_count: parameters.len() as i32,
        parameters,
        ui_schema,
        inspected_via: if is_vst { "pe_vst_verified".into() } else { "pe_binary_header".into() },
        chunk_data_base64: None,
        sample_rate: config.sample_rate,
        block_size: config.block_size,
    })
}

fn extract_candidate_parameter_names(buffer: &[u8]) -> Vec<(String, String, f32)> {
    let known_audio_terms = [
        "Cutoff", "Resonance", "Drive", "Tone", "Mix", "Dry/Wet", "Feedback", "Delay",
        "Reverb", "Attack", "Decay", "Sustain", "Release", "Volume", "Pan", "Threshold",
        "Ratio", "Gain", "Frequency", "Rate", "Depth", "Width", "Low", "Mid", "High"
    ];

    let mut found = Vec::new();
    let text = String::from_utf8_lossy(buffer);

    for term in known_audio_terms {
        if text.contains(term) && !found.iter().any(|(n, _, _): &(String, String, f32)| n == term) {
            let unit = match term {
                "Cutoff" | "Frequency" | "Low" | "Mid" | "High" => "Hz",
                "Volume" | "Gain" | "Threshold" => "dB",
                "Attack" | "Decay" | "Release" | "Delay" => "ms",
                _ => "%",
            };
            found.push((term.to_string(), unit.to_string(), 0.5));
            if found.len() >= 16 {
                break;
            }
        }
    }

    found
}

fn categorize_parameter_name(name: &str) -> Option<String> {
    let lower = name.to_lowercase();
    if lower.contains("filter") || lower.contains("cutoff") || lower.contains("reso") {
        Some("Filter".to_string())
    } else if lower.contains("attack") || lower.contains("decay") || lower.contains("sustain") || lower.contains("release") {
        Some("Envelope (ADSR)".to_string())
    } else if lower.contains("vol") || lower.contains("gain") || lower.contains("master") {
        Some("Output / Gain".to_string())
    } else if lower.contains("lfo") || lower.contains("mod") || lower.contains("rate") || lower.contains("depth") {
        Some("Modulation".to_string())
    } else if lower.contains("reverb") || lower.contains("delay") || lower.contains("mix") {
        Some("Effects / Space".to_string())
    } else {
        Some("General".to_string())
    }
}

fn generate_pe_hash(bytes: &[u8]) -> i32 {
    let mut hash: i32 = 0x55555555;
    for &b in bytes.iter().take(512) {
        hash = (hash << 5).wrapping_add(hash).wrapping_add(b as i32);
    }
    hash.abs()
}

// ─── Motor de Instrumentos Virtuais por Faixa (VST2 + VST3 + SoundFont .sf2) ─────────

pub enum InstrumentBackend {
    Vst2(VstActiveSession),
    Vst3 {
        plugin: vst3_host::Plugin,
        buffers: vst3_host::audio::BusAudioBuffers,
        block_size: usize,
        carry_l: Vec<f32>,
        carry_r: Vec<f32>,
        carry_pos: usize,
        carry_len: usize,
    },
    SoundFont(rustysynth::Synthesizer),
}

unsafe impl Send for InstrumentBackend {}

pub struct TrackInstrumentSlot {
    pub backend: InstrumentBackend,
    pub file_path: String,
    pub name: String,
    pub volume: f32,
    pub pan: f32,
    pub muted: bool,
    pub enabled: bool,
    pub scratch_l: Vec<f32>,
    pub scratch_r: Vec<f32>,
    pub last_peak: f32,
    pub recording: bool,
    pub recorded_l: Vec<f32>,
    pub recorded_r: Vec<f32>,
    pub sample_rate: f32,
    pub render_calls: u64,
    pub midi_rx_count: u64,
    pub last_error: Option<String>,
}

impl TrackInstrumentSlot {
    pub fn send_midi(&mut self, status: u8, data1: u8, data2: u8) {
        self.midi_rx_count = self.midi_rx_count.saturating_add(1);
        let msg_type = status & 0xF0;
        let channel = (status & 0x0F) as i32;
        match &mut self.backend {
            InstrumentBackend::Vst2(vst_sess) => {
                if vst_sess.pending_midi.len() < 128 {
                    vst_sess.pending_midi.push([status, data1, data2]);
                }
            }
            InstrumentBackend::SoundFont(synth) => {
                match msg_type {
                    0x90 => {
                        if data2 > 0 {
                            synth.note_on(channel, data1 as i32, data2 as i32);
                        } else {
                            synth.note_off(channel, data1 as i32);
                        }
                    }
                    0x80 => {
                        synth.note_off(channel, data1 as i32);
                    }
                    0xB0 => {
                        if data1 == 123 || data1 == 120 {
                            synth.note_off_all(false);
                        } else {
                            synth.process_midi_message(channel, 0xB0, data1 as i32, data2 as i32);
                        }
                    }
                    0xE0 => {
                        synth.process_midi_message(channel, 0xE0, data1 as i32, data2 as i32);
                    }
                    _ => {}
                }
            }
            InstrumentBackend::Vst3 { plugin, .. } => {
                let ch = vst3_host::midi::MidiChannel::from_index((status & 0x0F) as u8)
                    .unwrap_or(vst3_host::midi::MidiChannel::Ch1);
                match msg_type {
                    0x90 => {
                        if data2 > 0 {
                            let _ = plugin.send_midi_note(data1, data2, ch);
                        } else {
                            let _ = plugin.send_midi_note_off(data1, ch);
                        }
                    }
                    0x80 => {
                        let _ = plugin.send_midi_note_off(data1, ch);
                    }
                    0xB0 => {
                        if data1 == 123 || data1 == 120 {
                            let _ = plugin.midi_panic();
                        } else {
                            let _ = plugin.send_midi_cc(data1, data2, ch);
                        }
                    }
                    0xE0 => {
                        let value = (((data2 as u16) << 7) | (data1 as u16)).min(16383);
                        let _ = plugin.send_midi_event(vst3_host::midi::MidiEvent::PitchBend {
                            channel: ch,
                            value,
                        });
                    }
                    _ => {}
                }
            }
        }
    }

    pub fn render_into(&mut self, mix_l: &mut [f32], mix_r: &mut [f32]) {
        self.render_calls = self.render_calls.saturating_add(1);
        if self.muted || !self.enabled {
            self.last_peak *= 0.82;
            return;
        }
        let frames = mix_l.len().min(mix_r.len());
        if frames == 0 {
            return;
        }
        if self.scratch_l.len() < frames {
            self.scratch_l.resize(frames, 0.0);
        }
        if self.scratch_r.len() < frames {
            self.scratch_r.resize(frames, 0.0);
        }
        let sl = &mut self.scratch_l[..frames];
        let sr = &mut self.scratch_r[..frames];
        sl.fill(0.0);
        sr.fill(0.0);

        match &mut self.backend {
            InstrumentBackend::Vst2(vst_sess) => {
                let blk = vst_sess.config.block_size.max(1);
                let mut offset = 0;
                while offset < frames {
                    let chunk_len = (frames - offset).min(blk);
                    if let Ok(out) = vst_sess.process_block(&[], &[]) {
                        let copy_len = chunk_len.min(out.left_channel.len()).min(out.right_channel.len());
                        for i in 0..copy_len {
                            sl[offset + i] = out.left_channel[i];
                            sr[offset + i] = out.right_channel[i];
                        }
                    }
                    offset += chunk_len;
                }
            }
            InstrumentBackend::SoundFont(synth) => {
                synth.render(sl, sr);
            }
            InstrumentBackend::Vst3 {
                plugin,
                buffers,
                block_size,
                carry_l,
                carry_r,
                carry_pos,
                carry_len,
            } => {
                let mut written = 0;
                while written < frames {
                    if *carry_pos >= *carry_len {
                        buffers.clear();
                        let proc_res = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                            plugin.process_bus_audio(buffers)
                        }));
                        match proc_res {
                            Ok(Ok(())) => {}
                            Ok(Err(e)) => {
                                self.last_error = Some(format!("VST3 process_bus_audio: {}", e));
                                break;
                            }
                            Err(_) => {
                                self.last_error = Some("VST3 panic em process_bus_audio".to_string());
                                break;
                            }
                        }
                        let mut any_samples = false;
                        let mut n = *block_size;
                        for (bus_idx, bus) in buffers.outputs.iter().enumerate() {
                            if !bus.active {
                                continue;
                            }
                            let c0 = bus.channels.first().map(|v| v.as_slice()).unwrap_or(&[]);
                            let c1 = bus.channels.get(1).map(|v| v.as_slice()).unwrap_or(c0);
                            let bn = c0.len().min(c1.len()).min(*block_size);
                            if bn == 0 {
                                continue;
                            }
                            n = bn;
                            if carry_l.len() < n {
                                carry_l.resize(n, 0.0);
                            }
                            if carry_r.len() < n {
                                carry_r.resize(n, 0.0);
                            }
                            if !any_samples {
                                carry_l[..n].copy_from_slice(&c0[..n]);
                                carry_r[..n].copy_from_slice(&c1[..n]);
                                any_samples = true;
                            } else {
                                for i in 0..n {
                                    carry_l[i] += c0[i];
                                    carry_r[i] += c1[i];
                                }
                            }
                            let _ = bus_idx;
                        }
                        if !any_samples {
                            break;
                        }
                        *carry_pos = 0;
                        *carry_len = n;
                    }
                    let avail = *carry_len - *carry_pos;
                    let take = avail.min(frames - written);
                    for i in 0..take {
                        sl[written + i] = carry_l[*carry_pos + i];
                        sr[written + i] = carry_r[*carry_pos + i];
                    }
                    *carry_pos += take;
                    written += take;
                }
            }
        }

        let pan_clamped = self.pan.clamp(-1.0, 1.0);
        let gain_l = self.volume * (if pan_clamped > 0.0 { 1.0 - pan_clamped } else { 1.0 });
        let gain_r = self.volume * (if pan_clamped < 0.0 { 1.0 + pan_clamped } else { 1.0 });

        let mut block_peak: f32 = 0.0;
        for i in 0..frames {
            let l_raw = sl[i];
            let r_raw = sr[i];
            let l = if !l_raw.is_nan() && !l_raw.is_infinite() { l_raw * gain_l } else { 0.0 };
            let r = if !r_raw.is_nan() && !r_raw.is_infinite() { r_raw * gain_r } else { 0.0 };
            mix_l[i] += l;
            mix_r[i] += r;
            let abs_max = l.abs().max(r.abs());
            if abs_max > block_peak {
                block_peak = abs_max;
            }
            if self.recording {
                self.recorded_l.push(l);
                self.recorded_r.push(r);
            }
        }
        self.last_peak = block_peak.max(self.last_peak * 0.82).min(1.5);
    }
}

pub struct InstrumentManager {
    pub slots: HashMap<String, TrackInstrumentSlot>,
}

impl InstrumentManager {
    pub fn new() -> Self {
        Self {
            slots: HashMap::new(),
        }
    }

    pub fn build_instrument_slot(
        file_path: &str,
        format: &str,
        sample_rate: f32,
    ) -> Result<(String, TrackInstrumentSlot), String> {
        ensure_com_sta();
        let path = Path::new(file_path);
        if !path.exists() {
            return Err(format!("Arquivo do instrumento não encontrado: {}", file_path));
        }

        let fmt_lower = format.to_lowercase();
        let ext_lower = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();

        if fmt_lower == "soundfont" || ext_lower == "sf2" {
            let mut file = File::open(path).map_err(|e| format!("Erro ao abrir SoundFont: {}", e))?;
            let sf = Arc::new(
                rustysynth::SoundFont::new(&mut file)
                    .map_err(|e| format!("Erro ao decodificar SoundFont (.sf2): {:?}", e))?,
            );
            let settings = rustysynth::SynthesizerSettings::new(sample_rate.max(8000.0) as i32);
            let synth = rustysynth::Synthesizer::new(&sf, &settings)
                .map_err(|e| format!("Erro ao inicializar sintetizador SoundFont: {:?}", e))?;
            let name = path.file_stem().and_then(|s| s.to_str()).unwrap_or("SoundFont").to_string();
            return Ok((
                name.clone(),
                TrackInstrumentSlot {
                    backend: InstrumentBackend::SoundFont(synth),
                    file_path: file_path.to_string(),
                    name,
                    volume: 1.0,
                    pan: 0.0,
                    muted: false,
                    enabled: true,
                    scratch_l: vec![0.0; 1024],
                    scratch_r: vec![0.0; 1024],
                    last_peak: 0.0,
                    recording: false,
                    recorded_l: Vec::new(),
                    recorded_r: Vec::new(),
                    sample_rate: sample_rate.max(8000.0),
                    render_calls: 0,
                    midi_rx_count: 0,
                    last_error: None,
                },
            ));
        }

        if fmt_lower == "vst3" || ext_lower == "vst3" {
            let block_size = 256usize;
            let sr = sample_rate.max(8000.0) as f64;
            let res = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| -> Result<(String, vst3_host::Plugin, vst3_host::audio::BusAudioBuffers), String> {
                let mut host = vst3_host::Vst3Host::builder()
                    .sample_rate(sr)
                    .block_size(block_size)
                    .input_channels(0)
                    .output_channels(2)
                    .build()
                    .map_err(|e| format!("Falha ao inicializar host VST3: {}", e))?;
                let mut plugin = host
                    .load_plugin(path)
                    .map_err(|e| format!("Falha ao carregar VST3: {}", e))?;
                if let Ok(layout) = plugin.audio_bus_layout() {
                    for bus_idx in 0..layout.outputs.len() {
                        let _ = plugin.set_bus_active(
                            vst3_host::audio::MediaType::Audio,
                            vst3_host::audio::BusDirection::Output,
                            bus_idx as i32,
                            true,
                        );
                    }
                } else {
                    let _ = plugin.set_bus_active(
                        vst3_host::audio::MediaType::Audio,
                        vst3_host::audio::BusDirection::Output,
                        0,
                        true,
                    );
                }
                let _ = plugin.set_bus_active(
                    vst3_host::audio::MediaType::Event,
                    vst3_host::audio::BusDirection::Input,
                    0,
                    true,
                );
                let buffers = plugin
                    .create_bus_audio_buffers(block_size)
                    .map_err(|e| format!("Falha ao alocar buffers de áudio VST3: {}", e))?;
                let _ = plugin.set_tempo(120.0);
                let _ = plugin.set_playing(true);
                plugin
                    .start_processing()
                    .map_err(|e| format!("Falha ao iniciar processamento VST3: {}", e))?;
                let name = {
                    let info_name = plugin.info().name.trim();
                    if info_name.is_empty() {
                        path.file_stem()
                            .and_then(|s| s.to_str())
                            .unwrap_or("VST3 Instrument")
                            .to_string()
                    } else {
                        info_name.to_string()
                    }
                };
                Ok((name, plugin, buffers))
            }));
            let (name, plugin, buffers) = match res {
                Ok(Ok(tuple)) => tuple,
                Ok(Err(e)) => return Err(e),
                Err(_) => return Err("O plugin VST3 gerou uma exceção interna ao carregar.".to_string()),
            };
            return Ok((
                name.clone(),
                TrackInstrumentSlot {
                    backend: InstrumentBackend::Vst3 {
                        plugin,
                        buffers,
                        block_size,
                        carry_l: vec![0.0; block_size],
                        carry_r: vec![0.0; block_size],
                        carry_pos: 0,
                        carry_len: 0,
                    },
                    file_path: file_path.to_string(),
                    name,
                    volume: 1.0,
                    pan: 0.0,
                    muted: false,
                    enabled: true,
                    scratch_l: vec![0.0; 1024],
                    scratch_r: vec![0.0; 1024],
                    last_peak: 0.0,
                    recording: false,
                    recorded_l: Vec::new(),
                    recorded_r: Vec::new(),
                    sample_rate: sample_rate.max(8000.0),
                    render_calls: 0,
                    midi_rx_count: 0,
                    last_error: None,
                },
            ));
        }

        if path.is_file() {
            if let Ok(mut f) = File::open(path) {
                let mut hdr = [0u8; 4096];
                if let Ok(n) = f.read(&mut hdr) {
                    if n >= 64 && hdr[0] == b'M' && hdr[1] == b'Z' {
                        let pe_off = u32::from_le_bytes([hdr[0x3c], hdr[0x3d], hdr[0x3e], hdr[0x3f]]) as usize;
                        if pe_off + 6 <= n && &hdr[pe_off..pe_off + 4] == b"PE\0\0" {
                            let machine = u16::from_le_bytes([hdr[pe_off + 4], hdr[pe_off + 5]]);
                            if machine == 0x014c {
                                return Err("Plugin 32-bit (x86) não é compatível com o Sonority DAW 64-bit.".to_string());
                            }
                        }
                    }
                }
            }
        }

        let config = AudioEngineConfig {
            sample_rate: sample_rate.max(8000.0),
            block_size: 256,
        };
        let host = Arc::new(Mutex::new(LocalAudioHost {
            sample_rate: config.sample_rate,
            block_size: config.block_size as isize,
        }));
        let mut loader = PluginLoader::load(path, host)
            .map_err(|e| format!("Falha ao carregar VST2: {}", e))?;
        let mut instance = loader
            .instance()
            .map_err(|e| format!("Falha ao instanciar VST2: {}", e))?;
        instance.set_sample_rate(config.sample_rate);
        instance.set_block_size(config.block_size as i64);
        instance.init();
        instance.resume();
        instance.start_process();
        let info = instance.get_info();
        let name = if info.name.trim().is_empty() {
            path.file_stem().and_then(|s| s.to_str()).unwrap_or("VST2 Instrument").to_string()
        } else {
            info.name.clone()
        };
        let vst_session = VstActiveSession {
            instance,
            config,
            name: name.clone(),
            inputs_count: info.inputs as usize,
            outputs_count: info.outputs as usize,
            pending_midi: Vec::with_capacity(64),
            event_buffer: SendEventBuffer::default(),
        };
        Ok((
            name.clone(),
            TrackInstrumentSlot {
                backend: InstrumentBackend::Vst2(vst_session),
                file_path: file_path.to_string(),
                name,
                volume: 1.0,
                pan: 0.0,
                muted: false,
                enabled: true,
                scratch_l: vec![0.0; 1024],
                scratch_r: vec![0.0; 1024],
                last_peak: 0.0,
                recording: false,
                recorded_l: Vec::new(),
                recorded_r: Vec::new(),
                sample_rate: config.sample_rate,
                render_calls: 0,
                midi_rx_count: 0,
                last_error: None,
            },
        ))
    }

    pub fn load_track_instrument(
        &mut self,
        track_id: &str,
        file_path: &str,
        format: &str,
        sample_rate: f32,
    ) -> Result<String, String> {
        if let Some(existing) = self.slots.get(track_id) {
            if existing.file_path.eq_ignore_ascii_case(file_path) {
                return Ok(existing.name.clone());
            }
        }
        let (name, slot) = Self::build_instrument_slot(file_path, format, sample_rate)?;
        self.slots.insert(track_id.to_string(), slot);
        Ok(name)
    }

    pub fn unload_track_instrument(&mut self, track_id: &str) {
        self.slots.remove(track_id);
    }

    pub fn send_midi(&mut self, track_id: &str, status: u8, data1: u8, data2: u8) {
        if let Some(slot) = self.slots.get_mut(track_id) {
            slot.send_midi(status, data1, data2);
        }
    }

    pub fn set_parameter(&mut self, track_id: &str, index: i32, value: f32) {
        if let Some(slot) = self.slots.get_mut(track_id) {
            match &mut slot.backend {
                InstrumentBackend::Vst2(vst_sess) => {
                    let params = vst_sess.instance.get_parameter_object();
                    params.set_parameter(index, value.clamp(0.0, 1.0));
                }
                InstrumentBackend::Vst3 { plugin, .. } => {
                    let param_id = plugin
                        .get_parameters()
                        .ok()
                        .and_then(|list| list.get(index as usize).map(|p| p.id))
                        .unwrap_or(index.max(0) as u32);
                    let _ = plugin.set_parameter(param_id, value.clamp(0.0, 1.0) as f64);
                }
                InstrumentBackend::SoundFont(_) => {}
            }
        }
    }

    pub fn set_track_mix(&mut self, track_id: &str, volume: f32, pan: f32, muted: bool, enabled: bool) {
        if let Some(slot) = self.slots.get_mut(track_id) {
            slot.volume = volume;
            slot.pan = pan;
            slot.muted = muted;
            slot.enabled = enabled;
        }
    }

    pub fn open_editor(&mut self, track_id: &str, hwnd: *mut std::ffi::c_void) -> Result<(i32, i32), String> {
        let slot = self
            .slots
            .get_mut(track_id)
            .ok_or_else(|| "Nenhum instrumento carregado nesta faixa.".to_string())?;
        match &mut slot.backend {
            InstrumentBackend::Vst2(vst_sess) => {
                let mut ed = vst_sess
                    .instance
                    .get_editor()
                    .ok_or_else(|| "Este plugin VST2 não possui interface gráfica.".to_string())?;
                let (w, h) = ed.size();
                if !ed.open(hwnd) {
                    return Err("Falha ao abrir interface gráfica do plugin VST2.".to_string());
                }
                Ok((w.max(320), h.max(240)))
            }
            InstrumentBackend::Vst3 { plugin, .. } => {
                if !plugin.has_editor() {
                    return Err("Este plugin VST3 não possui interface gráfica.".to_string());
                }
                let (w, h) = plugin.get_editor_size().unwrap_or((800, 600));
                let handle = unsafe { vst3_host::plugin::WindowHandle::from_raw(hwnd) };
                plugin
                    .open_editor(handle)
                    .map_err(|e| format!("Falha ao abrir interface gráfica VST3: {}", e))?;
                Ok((w.max(320), h.max(240)))
            }
            InstrumentBackend::SoundFont(_) => {
                Err("Arquivos SoundFont (.sf2) não possuem janela gráfica nativa.".to_string())
            }
        }
    }

    pub fn close_editor(&mut self, track_id: &str) {
        if let Some(slot) = self.slots.get_mut(track_id) {
            match &mut slot.backend {
                InstrumentBackend::Vst2(vst_sess) => {
                    if let Some(mut ed) = vst_sess.instance.get_editor() {
                        ed.close();
                    }
                }
                InstrumentBackend::Vst3 { plugin, .. } => {
                    let _ = plugin.close_editor();
                }
                InstrumentBackend::SoundFont(_) => {}
            }
        }
    }

    pub fn idle_editor(&mut self, track_id: &str) {
        if let Some(slot) = self.slots.get_mut(track_id) {
            match &mut slot.backend {
                InstrumentBackend::Vst2(vst_sess) => {
                    if let Some(mut ed) = vst_sess.instance.get_editor() {
                        ed.idle();
                    }
                }
                InstrumentBackend::Vst3 { plugin, .. } => {
                    plugin.service_run_loop();
                }
                InstrumentBackend::SoundFont(_) => {}
            }
        }
    }

    pub fn render_all(&mut self, mix_l: &mut [f32], mix_r: &mut [f32]) {
        for slot in self.slots.values_mut() {
            slot.render_into(mix_l, mix_r);
        }
    }

    pub fn get_peaks(&mut self) -> HashMap<String, f32> {
        let mut out = HashMap::new();
        for (id, slot) in self.slots.iter_mut() {
            out.insert(id.clone(), slot.last_peak);
            slot.last_peak *= 0.9;
        }
        out
    }

    pub fn get_debug_info(&self, track_id: &str) -> Option<(String, u64, u64, f32, Option<String>)> {
        self.slots.get(track_id).map(|s| {
            let kind = match &s.backend {
                InstrumentBackend::Vst2(_) => "vst2",
                InstrumentBackend::Vst3 { .. } => "vst3",
                InstrumentBackend::SoundFont(_) => "sf2",
            }
            .to_string();
            (kind, s.render_calls, s.midi_rx_count, s.last_peak, s.last_error.clone())
        })
    }

    pub fn start_recording(&mut self, track_ids: &[String]) {
        for id in track_ids {
            if let Some(slot) = self.slots.get_mut(id) {
                slot.recorded_l.clear();
                slot.recorded_r.clear();
                slot.recording = true;
            }
        }
    }

    pub fn stop_recording_wavs(&mut self, track_ids: &[String]) -> HashMap<String, String> {
        use std::io::Write;
        let mut result = HashMap::new();
        let ts = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);

        for (idx, id) in track_ids.iter().enumerate() {
            if let Some(slot) = self.slots.get_mut(id) {
                slot.recording = false;
                let left = std::mem::take(&mut slot.recorded_l);
                let right = std::mem::take(&mut slot.recorded_r);
                let frames = left.len().min(right.len());
                if frames == 0 {
                    continue;
                }
                let sr = (slot.sample_rate.max(8000.0)) as u32;
                let num_channels: u16 = 2;
                let bits_per_sample: u16 = 32;
                let byte_rate: u32 = sr * (num_channels as u32) * (bits_per_sample as u32 / 8);
                let block_align: u16 = num_channels * (bits_per_sample / 8);
                let data_size: u32 = (frames as u32) * (block_align as u32);
                let riff_size: u32 = 36 + data_size;

                let safe_id: String = id.chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '_' }).collect();
                let wav_path = std::env::temp_dir().join(format!("sonority_inst_{}_{}_{}.wav", safe_id, ts, idx));
                if let Ok(mut file) = File::create(&wav_path) {
                    let mut hdr = Vec::with_capacity(44);
                    hdr.extend_from_slice(b"RIFF");
                    hdr.extend_from_slice(&riff_size.to_le_bytes());
                    hdr.extend_from_slice(b"WAVEfmt ");
                    hdr.extend_from_slice(&16u32.to_le_bytes());
                    hdr.extend_from_slice(&3u16.to_le_bytes()); // IEEE float
                    hdr.extend_from_slice(&num_channels.to_le_bytes());
                    hdr.extend_from_slice(&sr.to_le_bytes());
                    hdr.extend_from_slice(&byte_rate.to_le_bytes());
                    hdr.extend_from_slice(&block_align.to_le_bytes());
                    hdr.extend_from_slice(&bits_per_sample.to_le_bytes());
                    hdr.extend_from_slice(b"data");
                    hdr.extend_from_slice(&data_size.to_le_bytes());
                    if file.write_all(&hdr).is_ok() {
                        let mut pcm = Vec::with_capacity(data_size as usize);
                        for i in 0..frames {
                            pcm.extend_from_slice(&left[i].to_le_bytes());
                            pcm.extend_from_slice(&right[i].to_le_bytes());
                        }
                        if file.write_all(&pcm).is_ok() {
                            result.insert(id.clone(), wav_path.to_string_lossy().to_string());
                        }
                    }
                }
            }
        }
        result
    }

    pub fn get_state_base64(&mut self, track_id: &str) -> Result<String, String> {
        let slot = self
            .slots
            .get_mut(track_id)
            .ok_or_else(|| "Nenhum instrumento carregado nesta faixa.".to_string())?;
        match &mut slot.backend {
            InstrumentBackend::Vst2(vst_sess) => {
                let bytes = extract_vst_chunk(&mut vst_sess.instance)
                    .ok_or_else(|| "Plugin VST2 não retornou dados de estado.".to_string())?;
                Ok(base64_encode(&bytes))
            }
            InstrumentBackend::Vst3 { plugin, .. } => {
                let bytes = plugin
                    .save_state()
                    .map_err(|e| format!("Falha ao salvar estado VST3: {}", e))?;
                Ok(base64_encode(&bytes))
            }
            InstrumentBackend::SoundFont(_) => Ok(String::new()),
        }
    }

    pub fn set_state_base64(&mut self, track_id: &str, state_b64: &str) -> Result<(), String> {
        if state_b64.trim().is_empty() {
            return Ok(());
        }
        let bytes = base64_decode(state_b64)?;
        let slot = self
            .slots
            .get_mut(track_id)
            .ok_or_else(|| "Nenhum instrumento carregado nesta faixa.".to_string())?;
        match &mut slot.backend {
            InstrumentBackend::Vst2(vst_sess) => apply_vst_chunk(&mut vst_sess.instance, &bytes),
            InstrumentBackend::Vst3 { plugin, .. } => plugin
                .load_state(&bytes)
                .map_err(|e| format!("Falha ao restaurar estado VST3: {}", e)),
            InstrumentBackend::SoundFont(_) => Ok(()),
        }
    }

    pub fn retain_tracks(&mut self, active_track_ids: &[String]) {
        self.slots.retain(|id, _| active_track_ids.iter().any(|a| a == id));
    }
}

static GLOBAL_INSTRUMENT_MANAGER: std::sync::OnceLock<Mutex<InstrumentManager>> = std::sync::OnceLock::new();

pub fn get_global_instrument_manager() -> &'static Mutex<InstrumentManager> {
    GLOBAL_INSTRUMENT_MANAGER.get_or_init(|| Mutex::new(InstrumentManager::new()))
}

// ─── Motor de Efeitos VST2/VST3 ao Vivo na Entrada de Áudio (ex: AmpliTube 4) ─────────

pub enum InputFxBackend {
    Vst2(VstActiveSession),
    Vst3 {
        plugin: vst3_host::Plugin,
        buffers: vst3_host::audio::BusAudioBuffers,
        block_size: usize,
        sample_rate: f64,
    },
}

unsafe impl Send for InputFxBackend {}

pub struct InputFxSlot {
    pub backend: InputFxBackend,
    pub enabled: bool,
    pub name: String,
    pub file_path: String,
}

impl InputFxSlot {
    pub fn process_stereo(&mut self, buf_l: &mut [f32], buf_r: &mut [f32]) {
        if !self.enabled {
            return;
        }
        let frames = buf_l.len().min(buf_r.len());
        if frames == 0 {
            return;
        }
        match &mut self.backend {
            InputFxBackend::Vst2(vst_sess) => {
                if frames != vst_sess.config.block_size && frames <= 4096 {
                    vst_sess.instance.set_block_size(frames as i64);
                    vst_sess.config.block_size = frames;
                }
                if let Ok(out) = vst_sess.process_block(&buf_l[..frames], &buf_r[..frames]) {
                    let n = frames.min(out.left_channel.len()).min(out.right_channel.len());
                    buf_l[..n].copy_from_slice(&out.left_channel[..n]);
                    buf_r[..n].copy_from_slice(&out.right_channel[..n]);
                }
            }
            InputFxBackend::Vst3 {
                plugin,
                buffers,
                block_size,
                sample_rate: _,
            } => {
                let blk = (*block_size).max(1);
                let mut offset = 0;
                while offset < frames {
                    let chunk = (frames - offset).min(blk);
                    buffers.clear();
                    if let Some(in_bus) = buffers.inputs.first_mut() {
                        if let Some(c0) = in_bus.channels.get_mut(0) {
                            let n = chunk.min(c0.len());
                            c0[..n].copy_from_slice(&buf_l[offset..offset + n]);
                        }
                        if let Some(c1) = in_bus.channels.get_mut(1) {
                            let n = chunk.min(c1.len());
                            c1[..n].copy_from_slice(&buf_r[offset..offset + n]);
                        }
                    }
                    let ok = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                        plugin.process_bus_audio(buffers)
                    }))
                    .map(|r| r.is_ok())
                    .unwrap_or(false);
                    if ok {
                        if let Some(out_bus) = buffers.outputs.first() {
                            if let Some(c0) = out_bus.channels.first() {
                                let n = chunk.min(c0.len());
                                for i in 0..n {
                                    let s = c0[i];
                                    buf_l[offset + i] = if s.is_nan() || s.is_infinite() { 0.0 } else { s };
                                }
                            }
                            let c1_opt = out_bus.channels.get(1).or_else(|| out_bus.channels.first());
                            if let Some(c1) = c1_opt {
                                let n = chunk.min(c1.len());
                                for i in 0..n {
                                    let s = c1[i];
                                    buf_r[offset + i] = if s.is_nan() || s.is_infinite() { 0.0 } else { s };
                                }
                            }
                        }
                    }
                    offset += chunk;
                }
            }
        }
    }
}

pub struct InputFxManager {
    pub chains: HashMap<String, Vec<InputFxSlot>>,
    pub active_monitoring_tracks: std::collections::HashSet<String>,
}

impl InputFxManager {
    pub fn new() -> Self {
        Self {
            chains: HashMap::new(),
            active_monitoring_tracks: std::collections::HashSet::new(),
        }
    }

    pub fn set_active_monitoring_tracks(&mut self, track_ids: Vec<String>) {
        self.active_monitoring_tracks = track_ids.into_iter().collect();
    }

    pub fn set_slot_and_take_old(&mut self, track_id: &str, slot_index: usize, slot: InputFxSlot) -> Option<InputFxSlot> {
        let chain = self.chains.entry(track_id.to_string()).or_default();
        if slot_index < chain.len() {
            Some(std::mem::replace(&mut chain[slot_index], slot))
        } else {
            chain.push(slot);
            None
        }
    }

    fn set_slot(&mut self, track_id: &str, slot_index: usize, slot: InputFxSlot) {
        let _ = self.set_slot_and_take_old(track_id, slot_index, slot);
    }

    fn get_slot_mut(&mut self, track_id: &str, slot_index: usize) -> Option<&mut InputFxSlot> {
        self.chains.get_mut(track_id).and_then(|c| c.get_mut(slot_index))
    }

    fn build_vst3_fx_slot(
        path: &Path,
        orig_file_path: &str,
        sample_rate: f32,
    ) -> Result<(String, InputFxSlot), String> {
        ensure_com_sta();
        let block_size = 256usize;
        let sr = sample_rate.max(8000.0) as f64;
        let res = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| -> Result<(String, vst3_host::Plugin, vst3_host::audio::BusAudioBuffers), String> {
            let mut host = vst3_host::Vst3Host::builder()
                .sample_rate(sr)
                .block_size(block_size)
                .input_channels(2)
                .output_channels(2)
                .build()
                .map_err(|e| format!("Falha ao inicializar host VST3: {}", e))?;
            let mut plugin = host
                .load_plugin(path)
                .map_err(|e| format!("Falha ao carregar VST3: {}", e))?;
            let _ = plugin.set_bus_active(
                vst3_host::audio::MediaType::Audio,
                vst3_host::audio::BusDirection::Input,
                0,
                true,
            );
            let _ = plugin.set_bus_active(
                vst3_host::audio::MediaType::Audio,
                vst3_host::audio::BusDirection::Output,
                0,
                true,
            );
            let buffers = plugin
                .create_bus_audio_buffers(block_size)
                .map_err(|e| format!("Falha ao alocar buffers VST3: {}", e))?;
            plugin
                .start_processing()
                .map_err(|e| format!("Falha ao iniciar processamento VST3: {}", e))?;
            let name = {
                let info_name = plugin.info().name.trim();
                if info_name.is_empty() {
                    path.file_stem()
                        .and_then(|s| s.to_str())
                        .unwrap_or("VST3 FX")
                        .to_string()
                } else {
                    info_name.to_string()
                }
            };
            Ok((name, plugin, buffers))
        }));
        let (name, plugin, buffers) = match res {
            Ok(Ok(tuple)) => tuple,
            Ok(Err(e)) => return Err(e),
            Err(_) => return Err("O plugin VST3 gerou uma exceção interna ao carregar.".to_string()),
        };
        Ok((
            name.clone(),
            InputFxSlot {
                backend: InputFxBackend::Vst3 {
                    plugin,
                    buffers,
                    block_size,
                    sample_rate: sr,
                },
                enabled: true,
                name,
                file_path: orig_file_path.to_string(),
            },
        ))
    }

    pub fn build_fx_slot(
        file_path: &str,
        format: &str,
        sample_rate: f32,
    ) -> Result<(String, InputFxSlot), String> {
        ensure_com_sta();
        let path = Path::new(file_path);
        if !path.exists() {
            return Err(format!("Arquivo do plugin não encontrado: {}", file_path));
        }

        let fmt_lower = format.to_lowercase();
        let ext_lower = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();

        if fmt_lower == "vst3" || ext_lower == "vst3" {
            return Self::build_vst3_fx_slot(path, file_path, sample_rate);
        }

        if path.is_file() {
            if let Ok(mut f) = File::open(path) {
                let mut hdr = [0u8; 4096];
                if let Ok(n) = f.read(&mut hdr) {
                    if n >= 64 && hdr[0] == b'M' && hdr[1] == b'Z' {
                        let pe_off = u32::from_le_bytes([hdr[0x3c], hdr[0x3d], hdr[0x3e], hdr[0x3f]]) as usize;
                        if pe_off + 6 <= n && &hdr[pe_off..pe_off + 4] == b"PE\0\0" {
                            let machine = u16::from_le_bytes([hdr[pe_off + 4], hdr[pe_off + 5]]);
                            if machine == 0x014c {
                                return Err("Plugin 32-bit (x86) não é compatível com o Sonority DAW 64-bit.".to_string());
                            }
                        }
                    }
                }
            }
        }

        let config = AudioEngineConfig {
            sample_rate: sample_rate.max(8000.0),
            block_size: 256,
        };
        let host = Arc::new(Mutex::new(LocalAudioHost {
            sample_rate: config.sample_rate,
            block_size: config.block_size as isize,
        }));
        let mut loader = match PluginLoader::load(path, host) {
            Ok(l) => l,
            Err(vst2_err) => {
                // Fallback automático para versão VST3 equivalente em Common Files\VST3 (ex: AmpliTube 4.dll -> AmpliTube 4.vst3)
                if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                    let vst3_candidates = [
                        format!(r"C:\Program Files\Common Files\VST3\{}.vst3", stem),
                        format!(r"C:\Program Files\Common Files\VST3\{}.vst3\Contents\x86_64-win\{}.vst3", stem, stem),
                    ];
                    for cand in vst3_candidates {
                        let cand_path = Path::new(&cand);
                        if cand_path.exists() {
                            if let Ok(res) = Self::build_vst3_fx_slot(cand_path, file_path, sample_rate) {
                                return Ok(res);
                            }
                        }
                    }
                }
                return Err(format!("Falha ao carregar VST2: {}", vst2_err));
            }
        };
        let mut instance = loader
            .instance()
            .map_err(|e| format!("Falha ao instanciar VST2: {}", e))?;
        instance.set_sample_rate(config.sample_rate);
        instance.set_block_size(config.block_size as i64);
        instance.init();
        instance.resume();
        instance.start_process();
        let info = instance.get_info();
        let name = if info.name.trim().is_empty() {
            path.file_stem().and_then(|s| s.to_str()).unwrap_or("VST2 FX").to_string()
        } else {
            info.name.clone()
        };
        let vst_session = VstActiveSession {
            instance,
            config,
            name: name.clone(),
            inputs_count: info.inputs as usize,
            outputs_count: info.outputs as usize,
            pending_midi: Vec::new(),
            event_buffer: SendEventBuffer::default(),
        };
        Ok((
            name.clone(),
            InputFxSlot {
                backend: InputFxBackend::Vst2(vst_session),
                enabled: true,
                name,
                file_path: file_path.to_string(),
            },
        ))
    }

    pub fn load_fx(
        &mut self,
        track_id: &str,
        slot_index: usize,
        file_path: &str,
        format: &str,
        sample_rate: f32,
    ) -> Result<String, String> {
        if let Some(existing) = self.get_slot_mut(track_id, slot_index) {
            if existing.file_path.eq_ignore_ascii_case(file_path) {
                return Ok(existing.name.clone());
            }
        }
        let (name, slot) = Self::build_fx_slot(file_path, format, sample_rate)?;
        self.set_slot(track_id, slot_index, slot);
        Ok(name)
    }

    pub fn unload_fx_and_take(&mut self, track_id: &str, slot_index: Option<usize>) -> Vec<InputFxSlot> {
        let mut removed = Vec::new();
        match slot_index {
            Some(idx) => {
                if let Some(chain) = self.chains.get_mut(track_id) {
                    if idx < chain.len() {
                        removed.push(chain.remove(idx));
                    }
                    if chain.is_empty() {
                        self.chains.remove(track_id);
                    }
                }
            }
            None => {
                if let Some(chain) = self.chains.remove(track_id) {
                    removed.extend(chain);
                }
            }
        }
        removed
    }

    pub fn unload_fx(&mut self, track_id: &str, slot_index: Option<usize>) {
        let _ = self.unload_fx_and_take(track_id, slot_index);
    }

    pub fn set_enabled(&mut self, track_id: &str, slot_index: usize, enabled: bool) {
        if let Some(slot) = self.get_slot_mut(track_id, slot_index) {
            slot.enabled = enabled;
        }
    }

    pub fn set_parameter(&mut self, track_id: &str, slot_index: usize, index: i32, value: f32) {
        if let Some(slot) = self.get_slot_mut(track_id, slot_index) {
            match &mut slot.backend {
                InputFxBackend::Vst2(vst_sess) => {
                    let params = vst_sess.instance.get_parameter_object();
                    params.set_parameter(index, value.clamp(0.0, 1.0));
                }
                InputFxBackend::Vst3 { plugin, .. } => {
                    let param_id = plugin
                        .get_parameters()
                        .ok()
                        .and_then(|list| list.get(index as usize).map(|p| p.id))
                        .unwrap_or(index.max(0) as u32);
                    let _ = plugin.set_parameter(param_id, value.clamp(0.0, 1.0) as f64);
                }
            }
        }
    }

    pub fn open_editor(&mut self, track_id: &str, slot_index: usize, hwnd: *mut std::ffi::c_void) -> Result<(i32, i32), String> {
        let slot = self
            .get_slot_mut(track_id, slot_index)
            .ok_or_else(|| "Nenhum efeito VST carregado neste slot.".to_string())?;
        match &mut slot.backend {
            InputFxBackend::Vst2(vst_sess) => {
                let mut ed = vst_sess
                    .instance
                    .get_editor()
                    .ok_or_else(|| "Este plugin VST2 não possui interface gráfica.".to_string())?;
                let (w, h) = ed.size();
                if !ed.open(hwnd) {
                    return Err("Falha ao abrir interface gráfica do plugin VST2.".to_string());
                }
                Ok((w.max(320), h.max(240)))
            }
            InputFxBackend::Vst3 { plugin, .. } => {
                if !plugin.has_editor() {
                    return Err("Este plugin VST3 não possui interface gráfica.".to_string());
                }
                let (w, h) = plugin.get_editor_size().unwrap_or((800, 600));
                let handle = unsafe { vst3_host::plugin::WindowHandle::from_raw(hwnd) };
                plugin
                    .open_editor(handle)
                    .map_err(|e| format!("Falha ao abrir interface gráfica VST3: {}", e))?;
                Ok((w.max(320), h.max(240)))
            }
        }
    }

    pub fn close_editor(&mut self, track_id: &str, slot_index: usize) {
        if let Some(slot) = self.get_slot_mut(track_id, slot_index) {
            match &mut slot.backend {
                InputFxBackend::Vst2(vst_sess) => {
                    if let Some(mut ed) = vst_sess.instance.get_editor() {
                        ed.close();
                    }
                }
                InputFxBackend::Vst3 { plugin, .. } => {
                    let _ = plugin.close_editor();
                }
            }
        }
    }

    pub fn idle_editor(&mut self, track_id: &str, slot_index: usize) {
        if let Some(slot) = self.get_slot_mut(track_id, slot_index) {
            match &mut slot.backend {
                InputFxBackend::Vst2(vst_sess) => {
                    if let Some(mut ed) = vst_sess.instance.get_editor() {
                        ed.idle();
                    }
                }
                InputFxBackend::Vst3 { plugin, .. } => {
                    plugin.service_run_loop();
                }
            }
        }
    }

    pub fn process_stereo_all(&mut self, buf_l: &mut [f32], buf_r: &mut [f32]) {
        let has_active_filter = !self.active_monitoring_tracks.is_empty();
        for (track_id, chain) in self.chains.iter_mut() {
            if has_active_filter && !self.active_monitoring_tracks.contains(track_id) {
                continue;
            }
            for slot in chain.iter_mut() {
                if slot.enabled {
                    slot.process_stereo(buf_l, buf_r);
                }
            }
        }
    }

    pub fn process_wav_file(&mut self, track_id: &str, wav_path: &str) -> Result<String, String> {
        use std::io::Write;
        let has_enabled = self
            .chains
            .get(track_id)
            .map(|chain| chain.iter().any(|s| s.enabled))
            .unwrap_or(false);
        if !has_enabled {
            return Ok(wav_path.to_string());
        }

        let bytes = std::fs::read(wav_path).map_err(|e| format!("Erro ao ler WAV: {}", e))?;
        if bytes.len() < 44 || &bytes[0..4] != b"RIFF" || &bytes[8..12] != b"WAVE" {
            return Ok(wav_path.to_string());
        }

        let channels = u16::from_le_bytes([bytes[22], bytes[23]]) as usize;
        let sr = u32::from_le_bytes([bytes[24], bytes[25], bytes[26], bytes[27]]);
        let bits = u16::from_le_bytes([bytes[34], bytes[35]]);
        let audio_fmt = u16::from_le_bytes([bytes[20], bytes[21]]);

        // Localiza chunk "data"
        let mut pos = 12usize;
        let mut data_start = 44usize;
        let mut data_len = bytes.len().saturating_sub(44);
        while pos + 8 <= bytes.len() {
            let chunk_id = &bytes[pos..pos + 4];
            let chunk_sz = u32::from_le_bytes([bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]]) as usize;
            if chunk_id == b"data" {
                data_start = pos + 8;
                data_len = chunk_sz.min(bytes.len().saturating_sub(data_start));
                break;
            }
            pos += 8 + chunk_sz + (chunk_sz % 2);
        }

        let data = &bytes[data_start..data_start + data_len];
        let mut left = Vec::new();
        let mut right = Vec::new();

        if audio_fmt == 3 && bits == 32 && channels >= 1 {
            let frame_bytes = channels * 4;
            let frames = data.len() / frame_bytes;
            left.reserve(frames);
            right.reserve(frames);
            for i in 0..frames {
                let off = i * frame_bytes;
                let s0 = f32::from_le_bytes([data[off], data[off + 1], data[off + 2], data[off + 3]]);
                let s1 = if channels >= 2 {
                    f32::from_le_bytes([data[off + 4], data[off + 5], data[off + 6], data[off + 7]])
                } else {
                    s0
                };
                left.push(s0);
                right.push(s1);
            }
        } else if audio_fmt == 1 && bits == 16 && channels >= 1 {
            let frame_bytes = channels * 2;
            let frames = data.len() / frame_bytes;
            left.reserve(frames);
            right.reserve(frames);
            for i in 0..frames {
                let off = i * frame_bytes;
                let s0 = i16::from_le_bytes([data[off], data[off + 1]]) as f32 / 32768.0;
                let s1 = if channels >= 2 {
                    i16::from_le_bytes([data[off + 2], data[off + 3]]) as f32 / 32768.0
                } else {
                    s0
                };
                left.push(s0);
                right.push(s1);
            }
        } else {
            return Ok(wav_path.to_string());
        }

        let chain = match self.chains.get_mut(track_id) {
            Some(c) => c,
            None => return Ok(wav_path.to_string()),
        };
        let total = left.len();
        let blk = 256usize;
        let mut offset = 0usize;
        while offset < total {
            let end = (offset + blk).min(total);
            for slot in chain.iter_mut() {
                if slot.enabled {
                    slot.process_stereo(&mut left[offset..end], &mut right[offset..end]);
                }
            }
            offset = end;
        }

        let out_path = format!("{}.fx.wav", wav_path);
        let num_channels: u16 = 2;
        let bits_per_sample: u16 = 32;
        let byte_rate: u32 = sr * (num_channels as u32) * (bits_per_sample as u32 / 8);
        let block_align: u16 = num_channels * (bits_per_sample / 8);
        let out_data_size: u32 = (total as u32) * (block_align as u32);
        let riff_size: u32 = 36 + out_data_size;

        let mut file = File::create(&out_path).map_err(|e| format!("Erro ao criar WAV processado: {}", e))?;
        let mut hdr = Vec::with_capacity(44);
        hdr.extend_from_slice(b"RIFF");
        hdr.extend_from_slice(&riff_size.to_le_bytes());
        hdr.extend_from_slice(b"WAVEfmt ");
        hdr.extend_from_slice(&16u32.to_le_bytes());
        hdr.extend_from_slice(&3u16.to_le_bytes());
        hdr.extend_from_slice(&num_channels.to_le_bytes());
        hdr.extend_from_slice(&sr.to_le_bytes());
        hdr.extend_from_slice(&byte_rate.to_le_bytes());
        hdr.extend_from_slice(&block_align.to_le_bytes());
        hdr.extend_from_slice(&bits_per_sample.to_le_bytes());
        hdr.extend_from_slice(b"data");
        hdr.extend_from_slice(&out_data_size.to_le_bytes());
        file.write_all(&hdr).map_err(|e| e.to_string())?;

        let mut pcm = Vec::with_capacity(out_data_size as usize);
        for i in 0..total {
            pcm.extend_from_slice(&left[i].to_le_bytes());
            pcm.extend_from_slice(&right[i].to_le_bytes());
        }
        file.write_all(&pcm).map_err(|e| e.to_string())?;
        Ok(out_path)
    }

    pub fn get_state_base64(&mut self, track_id: &str, slot_index: usize) -> Result<String, String> {
        let slot = self
            .get_slot_mut(track_id, slot_index)
            .ok_or_else(|| "Nenhum efeito VST carregado neste slot.".to_string())?;
        match &mut slot.backend {
            InputFxBackend::Vst2(vst_sess) => {
                let bytes = extract_vst_chunk(&mut vst_sess.instance)
                    .ok_or_else(|| "Plugin VST2 não retornou dados de estado.".to_string())?;
                Ok(base64_encode(&bytes))
            }
            InputFxBackend::Vst3 { plugin, .. } => {
                let bytes = plugin
                    .save_state()
                    .map_err(|e| format!("Falha ao salvar estado VST3: {}", e))?;
                Ok(base64_encode(&bytes))
            }
        }
    }

    pub fn set_state_base64(&mut self, track_id: &str, slot_index: usize, state_b64: &str) -> Result<(), String> {
        if state_b64.trim().is_empty() {
            return Ok(());
        }
        let bytes = base64_decode(state_b64)?;
        let slot = self
            .get_slot_mut(track_id, slot_index)
            .ok_or_else(|| "Nenhum efeito VST carregado neste slot.".to_string())?;
        match &mut slot.backend {
            InputFxBackend::Vst2(vst_sess) => apply_vst_chunk(&mut vst_sess.instance, &bytes),
            InputFxBackend::Vst3 { plugin, .. } => plugin
                .load_state(&bytes)
                .map_err(|e| format!("Falha ao restaurar estado VST3: {}", e)),
        }
    }

    pub fn retain_tracks(&mut self, active_track_ids: &[String]) {
        self.chains.retain(|id, _| active_track_ids.iter().any(|a| a == id));
        self.active_monitoring_tracks.retain(|id| active_track_ids.iter().any(|a| a == id));
    }
}

static GLOBAL_INPUT_FX_MANAGER: std::sync::OnceLock<Mutex<InputFxManager>> = std::sync::OnceLock::new();

pub fn get_global_input_fx_manager() -> &'static Mutex<InputFxManager> {
    GLOBAL_INPUT_FX_MANAGER.get_or_init(|| Mutex::new(InputFxManager::new()))
}
