// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod vst_host;
mod scanner;
mod ui_schema;
mod supabase_sync;
mod native_audio;
mod native_midi;
mod ws_bridge;

use scanner::ScannedPluginItem;
use supabase_sync::{SupabaseSyncPayload, SyncResult};
use vst_host::{AudioEngineConfig, VstInspectionOutput, VstProcessOutput, get_global_session_manager};
use native_audio::{NativeDeviceInfo, NativeAudioSettings, NativeEngineStatus, get_native_audio_engine};
use std::thread;
use std::io::Read;

// 1. Comando Tauri de Inspeção de DLL com Configuração Rígida de Áudio e Captura de Presets/Chunks
#[tauri::command]
fn inspect_vst_dll(
    dll_path: String,
    preset_chunk_base64: Option<String>,
    sample_rate: Option<f32>,
    block_size: Option<usize>,
) -> Result<serde_json::Value, String> {
    let config = AudioEngineConfig {
        sample_rate: sample_rate.unwrap_or(vst_host::DEFAULT_SAMPLE_RATE),
        block_size: block_size.unwrap_or(vst_host::FIXED_BLOCK_SIZE),
    };

    let preset_bytes = if let Some(ref b64) = preset_chunk_base64 {
        vst_host::base64_decode(b64).ok()
    } else {
        None
    };

    let result = vst_host::inspect_vst_dll_internal(&dll_path, preset_bytes.as_deref(), Some(config))?;
    serde_json::to_value(&result).map_err(|e| format!("Erro ao serializar resultado do VST: {}", e))
}

// 2. Comandos Tauri de Gerenciamento de Sessão VST Ativa (Áudio 32-bit e Chunks)
#[tauri::command]
fn vst_load_session(
    session_id: String,
    dll_path: String,
    sample_rate: Option<f32>,
    block_size: Option<usize>,
    preset_chunk_base64: Option<String>,
) -> Result<VstInspectionOutput, String> {
    let config = AudioEngineConfig {
        sample_rate: sample_rate.unwrap_or(vst_host::DEFAULT_SAMPLE_RATE),
        block_size: block_size.unwrap_or(vst_host::FIXED_BLOCK_SIZE),
    };

    let mut manager = get_global_session_manager().lock().map_err(|e| e.to_string())?;
    manager.load_session(&session_id, &dll_path, config, preset_chunk_base64.as_deref())
}

#[tauri::command]
fn vst_get_chunk(session_id: String) -> Result<String, String> {
    let mut manager = get_global_session_manager().lock().map_err(|e| e.to_string())?;
    manager.get_chunk(&session_id)
}

#[tauri::command]
fn vst_set_chunk(session_id: String, chunk_base64: String) -> Result<(), String> {
    let mut manager = get_global_session_manager().lock().map_err(|e| e.to_string())?;
    manager.set_chunk(&session_id, &chunk_base64)
}

#[tauri::command]
fn vst_set_parameter(session_id: String, index: i32, value: f32) -> Result<(), String> {
    let mut manager = get_global_session_manager().lock().map_err(|e| e.to_string())?;
    manager.set_parameter(&session_id, index, value)
}

#[tauri::command]
fn vst_process_block(
    session_id: String,
    input_left: Vec<f32>,
    input_right: Vec<f32>,
) -> Result<VstProcessOutput, String> {
    let mut manager = get_global_session_manager().lock().map_err(|e| e.to_string())?;
    manager.process_block(&session_id, &input_left, &input_right)
}

#[tauri::command]
fn vst_close_session(session_id: String) -> Result<(), String> {
    let mut manager = get_global_session_manager().lock().map_err(|e| e.to_string())?;
    manager.close_session(&session_id)
}

// 3. Comandos do Motor de Áudio Nativo de Baixa Latência (CPAL: ASIO / WASAPI / CoreAudio)
#[tauri::command]
fn get_native_audio_devices() -> Vec<NativeDeviceInfo> {
    native_audio::NativeAudioEngine::get_available_devices()
}

#[tauri::command]
fn start_native_audio_engine(settings: NativeAudioSettings) -> Result<NativeEngineStatus, String> {
    let mut engine = get_native_audio_engine().lock().map_err(|e| e.to_string())?;
    engine.start(settings)
}

#[tauri::command]
fn stop_native_audio_engine() {
    if let Ok(mut engine) = get_native_audio_engine().lock() {
        engine.stop();
    }
}

#[tauri::command]
fn get_native_audio_status() -> NativeEngineStatus {
    get_native_audio_engine().lock().unwrap().get_status()
}

#[tauri::command]
fn trigger_native_midi_note_on(note: u8, velocity: u8) {
    if let Ok(engine) = get_native_audio_engine().lock() {
        engine.trigger_midi_note_on(note, velocity);
    }
}

#[tauri::command]
fn trigger_native_midi_note_off(note: u8) {
    if let Ok(engine) = get_native_audio_engine().lock() {
        engine.trigger_midi_note_off(note);
    }
}

#[tauri::command]
fn set_native_direct_monitoring(enabled: bool) {
    if let Ok(engine) = get_native_audio_engine().lock() {
        engine.set_direct_monitoring(enabled);
    }
}

#[tauri::command]
fn start_native_recording() {
    if let Ok(engine) = get_native_audio_engine().lock() {
        engine.start_recording();
    }
}

#[tauri::command]
fn stop_native_recording() -> Vec<f32> {
    if let Ok(engine) = get_native_audio_engine().lock() {
        engine.stop_recording()
    } else {
        Vec::new()
    }
}

// 4. Comandos de Varredura de Diretórios
#[tauri::command]
fn scan_local_directories(custom_paths: Vec<String>) -> Result<Vec<ScannedPluginItem>, String> {
    scanner::scan_directories(custom_paths)
}

#[tauri::command]
fn get_default_vst_paths() -> Vec<String> {
    scanner::get_default_vst_directories()
}

// 5. Comando para gerar ui_schema para SoundFonts
#[tauri::command]
fn generate_soundfont_schema(file_name: String) -> serde_json::Value {
    ui_schema::generate_soundfont_ui_schema(&file_name)
}

// 6. Comando para sincronizar metadados e arquivos diretamente com o Supabase
#[tauri::command]
async fn sync_instrument_to_supabase(payload: SupabaseSyncPayload) -> Result<SyncResult, String> {
    supabase_sync::sync_to_supabase(payload).await
}

// 7. Comandos Tauri de Hardware MIDI Nativo (CoreMIDI no macOS / WinMM no Windows)
#[tauri::command]
fn get_native_midi_devices() -> Vec<native_midi::NativeMidiPortInfo> {
    native_midi::list_midi_inputs()
}

#[tauri::command]
fn refresh_native_midi_devices(app: tauri::AppHandle) -> Vec<native_midi::NativeMidiPortInfo> {
    native_midi::init_native_midi_monitoring(app);
    native_midi::list_midi_inputs()
}

/// Servidor HTTP de Background leve (127.0.0.1:4848) para conectar com a DAW Web no navegador
fn start_local_daemon_bridge() {
    thread::spawn(|| {
        let server = match tiny_http::Server::http("127.0.0.1:4848") {
            Ok(s) => s,
            Err(e) => {
                eprintln!("[Companion Bridge] Não foi possível iniciar na porta 4848: {}", e);
                return;
            }
        };

        println!("[Companion Bridge] Servidor local ativo em http://127.0.0.1:4848");

        for mut request in server.incoming_requests() {
            let url = request.url().to_string();
            let method = request.method().to_string();

            let cors_header = tiny_http::Header::from_bytes(&b"Access-Control-Allow-Origin"[..], &b"*"[..]).unwrap();
            let cors_headers = tiny_http::Header::from_bytes(&b"Access-Control-Allow-Headers"[..], &b"Content-Type, Authorization, apikey"[..]).unwrap();
            let cors_methods = tiny_http::Header::from_bytes(&b"Access-Control-Allow-Methods"[..], &b"GET, POST, OPTIONS"[..]).unwrap();
            let content_type = tiny_http::Header::from_bytes(&b"Content-Type"[..], &b"application/json"[..]).unwrap();

            if method == "OPTIONS" {
                let response = tiny_http::Response::empty(200)
                    .with_header(cors_header)
                    .with_header(cors_headers)
                    .with_header(cors_methods);
                let _ = request.respond(response);
                continue;
            }

            if url.starts_with("/api/ping") {
                let status = get_native_audio_engine().lock().unwrap().get_status();
                let json = serde_json::json!({
                    "status": "connected",
                    "app": "RecDAW Companion Daemon",
                    "version": "0.2.0",
                    "native_audio": {
                        "is_running": status.is_running,
                        "active_host": status.active_host,
                        "active_output_device": status.active_output_device,
                        "latency_ms": status.latency_ms,
                        "sample_rate": status.sample_rate,
                        "buffer_size": status.buffer_size
                    },
                    "websocket_url": "ws://127.0.0.1:4849"
                });
                let response = tiny_http::Response::from_string(json.to_string())
                    .with_header(cors_header)
                    .with_header(content_type);
                let _ = request.respond(response);
            } else if url.starts_with("/api/native/devices") {
                let devices = native_audio::NativeAudioEngine::get_available_devices();
                let json = serde_json::json!({ "devices": devices });
                let response = tiny_http::Response::from_string(json.to_string())
                    .with_header(cors_header)
                    .with_header(content_type);
                let _ = request.respond(response);
            } else if url.starts_with("/api/midi/devices") {
                let devices = native_midi::list_midi_inputs();
                let json = serde_json::json!({ "devices": devices });
                let response = tiny_http::Response::from_string(json.to_string())
                    .with_header(cors_header)
                    .with_header(content_type);
                let _ = request.respond(response);
            } else if url.starts_with("/api/native/status") {
                let status = get_native_audio_engine().lock().unwrap().get_status();
                let response = tiny_http::Response::from_string(serde_json::to_string(&status).unwrap_or_default())
                    .with_header(cors_header)
                    .with_header(content_type);
                let _ = request.respond(response);
            } else if url.starts_with("/api/native/start") {
                let mut body_str = String::new();
                let _ = request.as_reader().read_to_string(&mut body_str);
                let settings: NativeAudioSettings = serde_json::from_str(&body_str).unwrap_or_default();

                let mut engine = get_native_audio_engine().lock().unwrap();
                let res = match engine.start(settings) {
                    Ok(st) => serde_json::to_value(&st).unwrap(),
                    Err(e) => serde_json::json!({ "error": e }),
                };
                let response = tiny_http::Response::from_string(res.to_string())
                    .with_header(cors_header)
                    .with_header(content_type);
                let _ = request.respond(response);
            } else if url.starts_with("/api/native/stop") {
                let mut engine = get_native_audio_engine().lock().unwrap();
                engine.stop();
                let response = tiny_http::Response::from_string(r#"{"status":"stopped"}"#)
                    .with_header(cors_header)
                    .with_header(content_type);
                let _ = request.respond(response);
            } else if url.starts_with("/api/native/monitoring") {
                let mut body_str = String::new();
                let _ = request.as_reader().read_to_string(&mut body_str);
                let parsed: serde_json::Value = serde_json::from_str(&body_str).unwrap_or_default();
                let enabled = parsed["enabled"].as_bool().unwrap_or(false);

                let engine = get_native_audio_engine().lock().unwrap();
                engine.set_direct_monitoring(enabled);
                let response = tiny_http::Response::from_string(r#"{"status":"ok"}"#)
                    .with_header(cors_header)
                    .with_header(content_type);
                let _ = request.respond(response);
            } else if url.starts_with("/api/paths") {
                let paths = scanner::get_default_vst_directories();
                let json = serde_json::json!({ "paths": paths });
                let response = tiny_http::Response::from_string(json.to_string())
                    .with_header(cors_header)
                    .with_header(content_type);
                let _ = request.respond(response);
            } else if url.starts_with("/api/scan") {
                let mut search_paths = Vec::new();
                let query = url.split('?').nth(1).unwrap_or("");
                for pair in query.split('&') {
                    let mut parts = pair.split('=');
                    if let (Some(k), Some(v)) = (parts.next(), parts.next()) {
                        if k == "path" || k == "paths" {
                            let decoded = urlencoding_decode(v);
                            for p in decoded.split(';') {
                                if !p.trim().is_empty() {
                                    search_paths.push(p.trim().to_string());
                                }
                            }
                        }
                    }
                }

                let scanned = scanner::scan_directories(search_paths).unwrap_or_default();
                let json = serde_json::json!({ "items": scanned });
                let response = tiny_http::Response::from_string(json.to_string())
                    .with_header(cors_header)
                    .with_header(content_type);
                let _ = request.respond(response);
            } else if url.starts_with("/api/inspect") {
                let mut body_str = String::new();
                let _ = request.as_reader().read_to_string(&mut body_str);

                let (path_arg, chunk_arg, sr_arg, bs_arg) = if !body_str.is_empty() {
                    let parsed: serde_json::Value = serde_json::from_str(&body_str).unwrap_or_default();
                    (
                        parsed["path"].as_str().unwrap_or("").to_string(),
                        parsed["preset_chunk_base64"].as_str().map(|s| s.to_string()),
                        parsed["sample_rate"].as_f64().map(|v| v as f32),
                        parsed["block_size"].as_u64().map(|v| v as usize),
                    )
                } else {
                    let query = url.split('?').nth(1).unwrap_or("");
                    let mut p_arg = String::new();
                    for pair in query.split('&') {
                        let mut parts = pair.split('=');
                        if let (Some(k), Some(v)) = (parts.next(), parts.next()) {
                            if k == "path" {
                                p_arg = urlencoding_decode(v);
                            }
                        }
                    }
                    (p_arg, None, None, None)
                };

                let config = AudioEngineConfig {
                    sample_rate: sr_arg.unwrap_or(vst_host::DEFAULT_SAMPLE_RATE),
                    block_size: bs_arg.unwrap_or(vst_host::FIXED_BLOCK_SIZE),
                };

                let preset_bytes = if let Some(ref b64) = chunk_arg {
                    vst_host::base64_decode(b64).ok()
                } else {
                    None
                };

                let response_body = match vst_host::inspect_vst_dll_internal(&path_arg, preset_bytes.as_deref(), Some(config)) {
                    Ok(insp) => serde_json::to_string(&insp).unwrap_or_default(),
                    Err(e) => serde_json::json!({ "error": e }).to_string(),
                };

                let response = tiny_http::Response::from_string(response_body)
                    .with_header(cors_header)
                    .with_header(content_type);
                let _ = request.respond(response);
            } else if url.starts_with("/api/vst/chunk") {
                let mut body_str = String::new();
                let _ = request.as_reader().read_to_string(&mut body_str);
                let parsed: serde_json::Value = serde_json::from_str(&body_str).unwrap_or_default();
                let session_id = parsed["session_id"].as_str().unwrap_or("");

                let res_json = if method == "POST" {
                    if let Some(chunk_b64) = parsed["chunk_base64"].as_str() {
                        let mut mgr = get_global_session_manager().lock().unwrap();
                        match mgr.set_chunk(session_id, chunk_b64) {
                            Ok(_) => serde_json::json!({ "status": "ok", "message": "Chunk aplicado" }),
                            Err(e) => serde_json::json!({ "error": e }),
                        }
                    } else {
                        serde_json::json!({ "error": "chunk_base64 obrigatório" })
                    }
                } else {
                    let mut mgr = get_global_session_manager().lock().unwrap();
                    match mgr.get_chunk(session_id) {
                        Ok(b64) => serde_json::json!({ "chunk_base64": b64 }),
                        Err(e) => serde_json::json!({ "error": e }),
                    }
                };

                let response = tiny_http::Response::from_string(res_json.to_string())
                    .with_header(cors_header)
                    .with_header(content_type);
                let _ = request.respond(response);
            } else if url.starts_with("/api/vst/process") {
                let mut body_str = String::new();
                let _ = request.as_reader().read_to_string(&mut body_str);
                let parsed: serde_json::Value = serde_json::from_str(&body_str).unwrap_or_default();
                let session_id = parsed["session_id"].as_str().unwrap_or("");

                let in_l: Vec<f32> = parsed["input_left"]
                    .as_array()
                    .map(|arr| arr.iter().filter_map(|v| v.as_f64().map(|f| f as f32)).collect())
                    .unwrap_or_default();
                let in_r: Vec<f32> = parsed["input_right"]
                    .as_array()
                    .map(|arr| arr.iter().filter_map(|v| v.as_f64().map(|f| f as f32)).collect())
                    .unwrap_or_default();

                let mut mgr = get_global_session_manager().lock().unwrap();
                let res_json = match mgr.process_block(session_id, &in_l, &in_r) {
                    Ok(out) => serde_json::to_value(&out).unwrap(),
                    Err(e) => serde_json::json!({ "error": e }),
                };

                let response = tiny_http::Response::from_string(res_json.to_string())
                    .with_header(cors_header)
                    .with_header(content_type);
                let _ = request.respond(response);
            } else {
                let response = tiny_http::Response::from_string(r#"{"status":"not_found"}"#)
                    .with_status_code(404)
                    .with_header(cors_header)
                    .with_header(content_type);
                let _ = request.respond(response);
            }
        }
    });
}

fn urlencoding_decode(input: &str) -> String {
    let mut out = String::new();
    let mut bytes = input.bytes();
    while let Some(b) = bytes.next() {
        if b == b'%' {
            let h1 = bytes.next().unwrap_or(b'0') as char;
            let h2 = bytes.next().unwrap_or(b'0') as char;
            if let Ok(val) = u8::from_str_radix(&format!("{}{}", h1, h2), 16) {
                out.push(val as char);
            }
        } else if b == b'+' {
            out.push(' ');
        } else {
            out.push(b as char);
        }
    }
    out
}

#[tokio::main]
async fn main() {
    // 1. Inicia o bridge HTTP local (127.0.0.1:4848)
    start_local_daemon_bridge();

    // 2. Inicia o servidor WebSocket local de ultra-baixa latência (127.0.0.1:4849)
    tokio::spawn(async {
        ws_bridge::start_ws_bridge_server().await;
    });

    // 3. Execução do app Desktop Tauri
    tauri::Builder::default()
        .setup(|app| {
            native_midi::init_native_midi_monitoring(app.handle());

            // Inicialização automática do motor nativo de ultra-baixa latência (128 samples / 48kHz)
            std::thread::spawn(|| {
                if let Ok(mut engine) = native_audio::get_native_audio_engine().lock() {
                    let res = engine.start(native_audio::NativeAudioSettings {
                        output_device_name: None,
                        input_device_name: None,
                        host_api: None,
                        sample_rate: 48000,
                        buffer_size: 128,
                        direct_monitoring: false,
                        input_gain: 1.0,
                        master_volume: 1.0,
                    });
                    match res {
                        Ok(st) => println!("[NativeAudioEngine] Motor nativo iniciado com sucesso no boot: {} (Buffer: {}, Latência: {:.2}ms)", st.active_output_device, st.buffer_size, st.latency_ms),
                        Err(e) => eprintln!("[NativeAudioEngine] Aviso ao iniciar motor nativo no boot: {}", e),
                    }
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            inspect_vst_dll,
            vst_load_session,
            vst_get_chunk,
            vst_set_chunk,
            vst_set_parameter,
            vst_process_block,
            vst_close_session,
            get_native_audio_devices,
            start_native_audio_engine,
            stop_native_audio_engine,
            get_native_audio_status,
            trigger_native_midi_note_on,
            trigger_native_midi_note_off,
            set_native_direct_monitoring,
            start_native_recording,
            stop_native_recording,
            scan_local_directories,
            get_default_vst_paths,
            generate_soundfont_schema,
            sync_instrument_to_supabase,
            get_native_midi_devices,
            refresh_native_midi_devices
        ])
        .run(tauri::generate_context!())
        .expect("Erro ao executar aplicativo Tauri RecDAW Companion");
}
