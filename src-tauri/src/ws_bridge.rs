/**
 * ws_bridge.rs
 * Servidor WebSocket local ultrarrápido (127.0.0.1:4849) para comunicação
 * bidirecional de baixíssima latência entre a DAW Web (React) e o Companion App (Rust).
 *
 * Transmite:
 * - Mensagens de controle MIDI (NoteOn, NoteOff, Pitch Bend) com latência sub-milissegundo
 * - Comandos de configuração de driver (ASIO, WASAPI, CoreAudio, Buffer 128/256)
 * - Transmissão em tempo real de VU meters e retorno de áudio gravado nativamente
 */

use std::sync::Arc;
use tokio::net::{TcpListener, TcpStream};
use tokio_tungstenite::accept_async;
use tokio_tungstenite::tungstenite::Message;
use futures_util::{StreamExt, SinkExt};
use serde::{Deserialize, Serialize};

use crate::native_audio::{get_native_audio_engine, NativeAudioSettings};

#[derive(Debug, Deserialize)]
#[serde(tag = "type")]
pub enum WebDawMessage {
    #[serde(rename = "midi_note_on")]
    NoteOn { note: u8, velocity: u8, track_id: Option<String> },

    #[serde(rename = "midi_note_off")]
    NoteOff { note: u8, track_id: Option<String> },

    #[serde(rename = "pitch_bend")]
    PitchBend { value: f32, track_id: Option<String> },

    #[serde(rename = "panic")]
    Panic,

    #[serde(rename = "set_direct_monitoring")]
    SetDirectMonitoring { enabled: bool },

    #[serde(rename = "configure_driver")]
    ConfigureDriver {
        host_api: Option<String>,
        output_device_name: Option<String>,
        input_device_name: Option<String>,
        sample_rate: Option<u32>,
        buffer_size: Option<u32>,
        direct_monitoring: Option<bool>,
    },

    #[serde(rename = "get_status")]
    GetStatus,

    #[serde(rename = "set_input_channel")]
    SetInputChannel {
        #[serde(default)]
        input_channel: Option<i32>,
        #[serde(default)]
        channel: Option<i32>,
    },

    #[serde(rename = "start_recording")]
    StartRecording {
        #[serde(default)]
        input_channel: Option<i32>,
        #[serde(default)]
        channel: Option<i32>,
    },

    #[serde(rename = "stop_recording")]
    StopRecording,
}

#[derive(Debug, Serialize)]
#[serde(tag = "type")]
pub enum NativeDaemonMessage {
    #[serde(rename = "status")]
    Status {
        is_running: bool,
        active_host: String,
        active_output_device: String,
        active_input_device: String,
        sample_rate: u32,
        buffer_size: u32,
        latency_ms: f32,
        output_peak_db: f32,
        input_peak_db: f32,
        channel_peaks: Vec<f32>,
        direct_monitoring: bool,
    },

    #[serde(rename = "meter")]
    Meter {
        output_peak_db: f32,
        input_peak_db: f32,
        channel_peaks: Vec<f32>,
    },

    #[serde(rename = "recording_finished")]
    RecordingFinished {
        samples_count: usize,
        audio_data: Vec<f32>,
        #[serde(skip_serializing_if = "Option::is_none")]
        channels: Option<Vec<Vec<f32>>>,
    },

    #[serde(rename = "error")]
    Error { message: String },
}

pub async fn start_ws_bridge_server() {
    let addr = "127.0.0.1:4849";
    let listener = match TcpListener::bind(addr).await {
        Ok(l) => {
            println!("[WebSocket Bridge] Servidor ativo em ws://{}", addr);
            l
        }
        Err(e) => {
            eprintln!("[WebSocket Bridge] Falha ao iniciar WebSocket em {}: {}", addr, e);
            return;
        }
    };

    while let Ok((stream, peer_addr)) = listener.accept().await {
        println!("[WebSocket Bridge] DAW conectada: {}", peer_addr);
        tokio::spawn(handle_connection(stream));
    }
}

async fn handle_connection(stream: TcpStream) {
    let ws_stream = match accept_async(stream).await {
        Ok(ws) => ws,
        Err(e) => {
            eprintln!("[WebSocket Bridge] Erro no handshake: {}", e);
            return;
        }
    };

    let (mut write, mut read) = ws_stream.split();

    // 1. Envia status inicial imediatamente
    let init_json = {
        let engine = get_native_audio_engine().lock().unwrap();
        let status = engine.get_status();
        let msg = NativeDaemonMessage::Status {
            is_running: status.is_running,
            active_host: status.active_host,
            active_output_device: status.active_output_device,
            active_input_device: status.active_input_device,
            sample_rate: status.sample_rate,
            buffer_size: status.buffer_size,
            latency_ms: status.latency_ms,
            output_peak_db: status.output_peak_db,
            input_peak_db: status.input_peak_db,
            channel_peaks: status.channel_peaks,
            direct_monitoring: status.direct_monitoring,
        };
        serde_json::to_string(&msg).ok()
    };
    if let Some(json) = init_json {
        let _ = write.send(Message::Text(json)).await;
    }

    // 2. Loop concorrente: recebe comandos da DAW e envia telemetria Meter (~30fps)
    let mut meter_interval = tokio::time::interval(std::time::Duration::from_millis(33));
    meter_interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);

    loop {
        tokio::select! {
            _ = meter_interval.tick() => {
                let meter_json = {
                    if let Ok(engine) = get_native_audio_engine().try_lock() {
                        let status = engine.get_status();
                        if status.is_running {
                            let resp = NativeDaemonMessage::Meter {
                                output_peak_db: status.output_peak_db,
                                input_peak_db: status.input_peak_db,
                                channel_peaks: status.channel_peaks,
                            };
                            serde_json::to_string(&resp).ok()
                        } else {
                            None
                        }
                    } else {
                        None
                    }
                };
                if let Some(json) = meter_json {
                    if write.send(Message::Text(json)).await.is_err() {
                        break;
                    }
                }
            }
            maybe_msg = read.next() => {
                let Some(msg) = maybe_msg else { break; };
                match msg {
                    Ok(Message::Text(text)) => {
                        if let Ok(cmd) = serde_json::from_str::<WebDawMessage>(&text) {
                            let maybe_reply_json = {
                                let mut engine = get_native_audio_engine().lock().unwrap();
                                match cmd {
                                    WebDawMessage::NoteOn { note, velocity, .. } => {
                                        engine.trigger_midi_note_on(note, velocity);
                                        None
                                    }
                                    WebDawMessage::NoteOff { note, .. } => {
                                        engine.trigger_midi_note_off(note);
                                        None
                                    }
                                    WebDawMessage::PitchBend { .. } => None,
                                    WebDawMessage::Panic => {
                                        engine.panic();
                                        None
                                    }
                                    WebDawMessage::SetDirectMonitoring { enabled } => {
                                        engine.set_direct_monitoring(enabled);
                                        None
                                    }
                                    WebDawMessage::ConfigureDriver {
                                        host_api,
                                        output_device_name,
                                        input_device_name,
                                        sample_rate,
                                        buffer_size,
                                        direct_monitoring,
                                    } => {
                                        let settings = NativeAudioSettings {
                                            host_api,
                                            output_device_name,
                                            input_device_name,
                                            sample_rate: sample_rate.unwrap_or(48000),
                                            buffer_size: buffer_size.unwrap_or(128),
                                            direct_monitoring: direct_monitoring.unwrap_or(false),
                                            input_gain: 1.0,
                                            master_volume: 1.0,
                                        };
                                        let _ = engine.start(settings);
                                        None
                                    }
                                    WebDawMessage::GetStatus => {
                                        let status = engine.get_status();
                                        let resp = NativeDaemonMessage::Status {
                                            is_running: status.is_running,
                                            active_host: status.active_host,
                                            active_output_device: status.active_output_device,
                                            active_input_device: status.active_input_device,
                                            sample_rate: status.sample_rate,
                                            buffer_size: status.buffer_size,
                                            latency_ms: status.latency_ms,
                                            output_peak_db: status.output_peak_db,
                                            input_peak_db: status.input_peak_db,
                                            channel_peaks: status.channel_peaks,
                                            direct_monitoring: status.direct_monitoring,
                                        };
                                        serde_json::to_string(&resp).ok()
                                    }
                                    WebDawMessage::SetInputChannel { input_channel, channel } => {
                                        engine.set_input_channel(input_channel.or(channel));
                                        None
                                    }
                                    WebDawMessage::StartRecording { input_channel, channel } => {
                                        engine.start_recording(input_channel.or(channel));
                                        None
                                    }
                                    WebDawMessage::StopRecording => {
                                        let channels_data = engine.stop_recording_multichannel();
                                        let recorded_samples = channels_data.first().cloned().unwrap_or_default();
                                        let resp = NativeDaemonMessage::RecordingFinished {
                                            samples_count: recorded_samples.len(),
                                            audio_data: recorded_samples,
                                            channels: Some(channels_data),
                                        };
                                        serde_json::to_string(&resp).ok()
                                    }
                                }
                            };

                            if let Some(json) = maybe_reply_json {
                                if write.send(Message::Text(json)).await.is_err() {
                                    break;
                                }
                            }
                        }
                    }
                    Ok(Message::Close(_)) => break,
                    Err(_) => break,
                    _ => {}
                }
            }
        }
    }

    println!("[WebSocket Bridge] Conexão encerrada.");
}
