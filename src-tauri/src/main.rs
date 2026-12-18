// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::Manager;
use sonority_daw::{
    http_bridge, native_audio, native_midi, scanner, supabase_sync, ui_schema, vst_host, ws_bridge,
};
use scanner::ScannedPluginItem;
use supabase_sync::{SupabaseSyncPayload, SyncResult};
use vst_host::{AudioEngineConfig, VstInspectionOutput, VstProcessOutput, get_global_session_manager};
use native_audio::{NativeDeviceInfo, NativeAudioSettings, NativeEngineStatus, get_native_audio_engine};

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
fn set_native_input_channel(input_channel: Option<i32>) {
    if let Ok(engine) = get_native_audio_engine().lock() {
        engine.set_input_channel(input_channel);
    }
}

#[tauri::command]
fn start_native_recording(input_channel: Option<i32>) {
    if let Ok(engine) = get_native_audio_engine().lock() {
        engine.start_recording(input_channel);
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

#[tauri::command]
fn stop_native_recording_multichannel() -> Vec<Vec<f32>> {
    if let Ok(engine) = get_native_audio_engine().lock() {
        engine.stop_recording_multichannel()
    } else {
        Vec::new()
    }
}

#[tauri::command]
fn stop_native_recording_wavs() -> (Vec<String>, u32) {
    if let Ok(engine) = get_native_audio_engine().lock() {
        engine.stop_recording_wavs()
    } else {
        (Vec::new(), 48000)
    }
}

#[tauri::command]
fn load_track_instrument(track_id: String, file_path: String, format: String, sample_rate: f32) -> Result<String, String> {
    if let Ok(mut mgr) = vst_host::get_global_instrument_manager().lock() {
        mgr.load_track_instrument(&track_id, &file_path, &format, sample_rate)
    } else {
        Err("Motor de instrumentos ocupado.".to_string())
    }
}

#[tauri::command]
fn unload_track_instrument(track_id: String) {
    if let Ok(mut mgr) = vst_host::get_global_instrument_manager().lock() {
        mgr.unload_track_instrument(&track_id);
    }
}

#[tauri::command]
fn send_track_midi(track_id: String, status: u8, data1: u8, data2: u8) {
    if let Ok(mut mgr) = vst_host::get_global_instrument_manager().lock() {
        mgr.send_midi(&track_id, status, data1, data2);
    }
}

#[tauri::command]
fn set_track_instrument_param(track_id: String, index: i32, value: f32) {
    if let Ok(mut mgr) = vst_host::get_global_instrument_manager().lock() {
        mgr.set_parameter(&track_id, index, value);
    }
}

#[tauri::command]
fn set_track_instrument_mix(track_id: String, volume: f32, pan: f32, muted: bool, enabled: bool) {
    if let Ok(mut mgr) = vst_host::get_global_instrument_manager().lock() {
        mgr.set_track_mix(&track_id, volume, pan, muted, enabled);
    }
}

#[tauri::command]
fn get_track_instrument_peaks() -> std::collections::HashMap<String, f32> {
    if let Ok(mut mgr) = vst_host::get_global_instrument_manager().lock() {
        return mgr.get_peaks();
    }
    std::collections::HashMap::new()
}

#[tauri::command]
fn start_instrument_recording(track_ids: Vec<String>) {
    if let Ok(mut mgr) = vst_host::get_global_instrument_manager().lock() {
        mgr.start_recording(&track_ids);
    }
}

#[tauri::command]
fn stop_instrument_recording_wavs(track_ids: Vec<String>) -> std::collections::HashMap<String, String> {
    if let Ok(mut mgr) = vst_host::get_global_instrument_manager().lock() {
        return mgr.stop_recording_wavs(&track_ids);
    }
    std::collections::HashMap::new()
}

#[tauri::command]
async fn open_track_instrument_editor(
    app: tauri::AppHandle,
    track_id: String,
    plugin_name: Option<String>,
) -> Result<(), String> {
    let (tx, rx) = tokio::sync::oneshot::channel::<Result<(), String>>();
    let app_clone = app.clone();
    let tid = track_id.clone();
    let title_name = plugin_name.unwrap_or_else(|| "Instrumento VST".to_string());

    app.run_on_main_thread(move || {
        let safe_id: String = tid
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() { c } else { '_' })
            .collect();
        let label = format!("vst-editor-{}", safe_id);

        if let Some(existing) = app_clone.get_window(&label) {
            let _ = existing.show();
            let _ = existing.set_focus();
            let _ = tx.send(Ok(()));
            return;
        }

        let blank_url = match "about:blank".parse() {
            Ok(u) => tauri::WindowUrl::External(u),
            Err(e) => {
                let _ = tx.send(Err(format!("URL inválida: {}", e)));
                return;
            }
        };

        let win = match tauri::WindowBuilder::new(&app_clone, &label, blank_url)
            .title(format!("{} — Interface VST", title_name))
            .inner_size(800.0, 600.0)
            .resizable(true)
            .build()
        {
            Ok(w) => w,
            Err(e) => {
                let _ = tx.send(Err(format!("Falha ao criar janela VST: {}", e)));
                return;
            }
        };

        #[cfg(target_os = "windows")]
        {
            let hwnd = match win.hwnd() {
                Ok(h) => h.0 as *mut std::ffi::c_void,
                Err(e) => {
                    let _ = win.close();
                    let _ = tx.send(Err(format!("HWND indisponível: {}", e)));
                    return;
                }
            };

            let open_res = {
                match vst_host::get_global_instrument_manager().lock() {
                    Ok(mut mgr) => mgr.open_editor(&tid, hwnd),
                    Err(_) => Err("Motor de instrumentos ocupado.".to_string()),
                }
            };

            match open_res {
                Ok((w, h)) => {
                    let _ = win.set_size(tauri::LogicalSize::new(w as f64, h as f64));
                    let tid_close = tid.clone();
                    win.on_window_event(move |ev| {
                        if let tauri::WindowEvent::CloseRequested { .. } = ev {
                            if let Ok(mut mgr) = vst_host::get_global_instrument_manager().lock() {
                                mgr.close_editor(&tid_close);
                            }
                        }
                    });

                    // Loop leve de idle para plugins VST2/VST3 enquanto a janela estiver aberta
                    let app_idle = app_clone.clone();
                    let label_idle = label.clone();
                    let tid_idle = tid.clone();
                    std::thread::spawn(move || loop {
                        std::thread::sleep(std::time::Duration::from_millis(50));
                        if app_idle.get_window(&label_idle).is_none() {
                            break;
                        }
                        let tid_run = tid_idle.clone();
                        let _ = app_idle.run_on_main_thread(move || {
                            if let Ok(mut mgr) = vst_host::get_global_instrument_manager().try_lock() {
                                mgr.idle_editor(&tid_run);
                            }
                        });
                    });

                    let _ = tx.send(Ok(()));
                }
                Err(err) => {
                    let _ = win.close();
                    let _ = tx.send(Err(err));
                }
            }
        }

        #[cfg(not(target_os = "windows"))]
        {
            let _ = win.close();
            let _ = tx.send(Err("Janela nativa VST disponível apenas no Windows.".to_string()));
        }
    })
    .map_err(|e| format!("Falha ao agendar thread UI: {}", e))?;

    rx.await.unwrap_or_else(|_| Err("Janela cancelada.".to_string()))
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

#[tokio::main]
async fn main() {
    // 1. Inicia o bridge HTTP local (127.0.0.1:4848)
    http_bridge::start_local_daemon_bridge();

    // 2. Inicia o servidor WebSocket local de ultra-baixa latência (127.0.0.1:4849)
    tokio::spawn(async {
        ws_bridge::start_ws_bridge_server().await;
    });

    // Modo Companion puro (--companion / --headless): apenas a ponte hardware <-> web (Netlify)
    if std::env::args().any(|arg| arg == "--companion" || arg == "--headless") {
        println!("[Companion Bridge] Modo headless ativo (127.0.0.1:4848 / ws://127.0.0.1:4849).");
        let _ = tokio::signal::ctrl_c().await;
        return;
    }

    // 3. Execução do app Desktop Tauri
    tauri::Builder::default()
        .setup(|app| {
            native_midi::init_native_midi_monitoring(app.handle());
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
            set_native_input_channel,
            start_native_recording,
            stop_native_recording,
            stop_native_recording_multichannel,
            stop_native_recording_wavs,
            load_track_instrument,
            unload_track_instrument,
            send_track_midi,
            set_track_instrument_param,
            set_track_instrument_mix,
            get_track_instrument_peaks,
            start_instrument_recording,
            stop_instrument_recording_wavs,
            open_track_instrument_editor,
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
