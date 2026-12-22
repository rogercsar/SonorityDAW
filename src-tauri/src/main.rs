// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use sonority_daw::{
    http_bridge, native_audio, native_midi, scanner, supabase_sync, ui_schema, vst_host,
    vst_window, ws_bridge,
};
use scanner::ScannedPluginItem;
use supabase_sync::{SupabaseSyncPayload, SyncResult};
use vst_host::{AudioEngineConfig, VstInspectionOutput, VstProcessOutput, get_global_session_manager};
use native_audio::{NativeDeviceInfo, NativeAudioSettings, NativeEngineStatus, get_native_audio_engine};

// 1. Comando Tauri de Inspeção de DLL isolado em sub-processo (se uma DLL der crash, a DAW não fecha)
#[tauri::command]
async fn inspect_vst_dll(
    dll_path: String,
    preset_chunk_base64: Option<String>,
    sample_rate: Option<f32>,
    block_size: Option<usize>,
) -> Result<serde_json::Value, String> {
    let _ = (preset_chunk_base64, sample_rate, block_size);
    tokio::task::spawn_blocking(move || {
        let exe = std::env::current_exe().map_err(|e| format!("Falha ao localizar executável: {}", e))?;
        let mut cmd = std::process::Command::new(exe);
        cmd.args(["--inspect-vst", &dll_path]);
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x08000000;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }
        let output = cmd
            .output()
            .map_err(|e| format!("Falha ao iniciar worker de inspeção VST: {}", e))?;
        if output.status.success() {
            let stdout = String::from_utf8_lossy(&output.stdout);
            if let Some(json_line) = stdout.lines().rev().find(|l| l.trim_start().starts_with('{')) {
                return serde_json::from_str::<serde_json::Value>(json_line)
                    .map_err(|e| format!("Resposta inválida do worker VST: {}", e));
            }
            Err("Worker VST não retornou metadados.".to_string())
        } else {
            let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
            if stderr.is_empty() {
                Err("Plugin incompatível ou instável durante a inspeção (isolado com segurança).".to_string())
            } else {
                Err(stderr)
            }
        }
    })
    .await
    .map_err(|e| format!("Erro na thread de inspeção VST: {}", e))?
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
async fn start_native_audio_engine(settings: NativeAudioSettings) -> Result<NativeEngineStatus, String> {
    tokio::task::spawn_blocking(move || {
        let mut engine = get_native_audio_engine().lock().map_err(|e| e.to_string())?;
        engine.start(settings)
    })
    .await
    .map_err(|e| format!("Erro na thread de áudio: {}", e))?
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
async fn load_track_instrument(track_id: String, file_path: String, format: String, sample_rate: f32) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        // 1. Verifica sob lock rápido se o mesmo instrumento já está carregado nesta faixa
        if let Ok(mgr) = vst_host::get_global_instrument_manager().lock() {
            if let Some(existing) = mgr.slots.get(&track_id) {
                if existing.file_path.eq_ignore_ascii_case(&file_path) {
                    return Ok(existing.name.clone());
                }
            }
        }
        // 2. Carrega e inicializa a DLL/VST3/SF2 FORA do mutex global (evita travar áudio e IPC)
        let (name, new_slot) = vst_host::InstrumentManager::build_instrument_slot(&file_path, &format, sample_rate)?;
        // 3. Troca rápida sob lock e descarta o plugin antigo fora do lock
        let old_slot = if let Ok(mut mgr) = vst_host::get_global_instrument_manager().lock() {
            mgr.slots.insert(track_id, new_slot)
        } else {
            return Err("Motor de instrumentos ocupado.".to_string());
        };
        drop(old_slot);
        Ok(name)
    })
    .await
    .map_err(|e| format!("Erro na thread de instrumento: {}", e))?
}

#[tauri::command]
async fn unload_track_instrument(track_id: String) {
    let _ = tokio::task::spawn_blocking(move || {
        let old_slot = vst_host::get_global_instrument_manager()
            .lock()
            .ok()
            .and_then(|mut mgr| mgr.slots.remove(&track_id));
        drop(old_slot);
    })
    .await;
}

#[tauri::command]
fn send_track_midi(track_id: String, status: u8, data1: u8, data2: u8) {
    if let Ok(mut mgr) = vst_host::get_global_instrument_manager().try_lock() {
        mgr.send_midi(&track_id, status, data1, data2);
    }
}

#[tauri::command]
fn set_track_instrument_param(track_id: String, index: i32, value: f32) {
    if let Ok(mut mgr) = vst_host::get_global_instrument_manager().try_lock() {
        mgr.set_parameter(&track_id, index, value);
    }
}

#[tauri::command]
fn set_track_instrument_mix(track_id: String, volume: f32, pan: f32, muted: bool, enabled: bool) {
    if let Ok(mut mgr) = vst_host::get_global_instrument_manager().try_lock() {
        mgr.set_track_mix(&track_id, volume, pan, muted, enabled);
    }
}

#[tauri::command]
fn get_track_instrument_peaks() -> std::collections::HashMap<String, f32> {
    if let Ok(mut mgr) = vst_host::get_global_instrument_manager().try_lock() {
        return mgr.get_peaks();
    }
    std::collections::HashMap::new()
}

#[derive(serde::Serialize)]
struct TrackInstrumentDebugInfo {
    backend: String,
    render_calls: u64,
    midi_rx_count: u64,
    last_peak: f32,
    last_error: Option<String>,
}

#[tauri::command]
fn get_track_instrument_debug(track_id: String) -> Option<TrackInstrumentDebugInfo> {
    if let Ok(mgr) = vst_host::get_global_instrument_manager().try_lock() {
        return mgr.get_debug_info(&track_id).map(|(backend, render_calls, midi_rx_count, last_peak, last_error)| {
            TrackInstrumentDebugInfo {
                backend,
                render_calls,
                midi_rx_count,
                last_peak,
                last_error,
            }
        });
    }
    None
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
fn open_track_instrument_editor(
    track_id: String,
    plugin_name: Option<String>,
) -> Result<(), String> {
    let title_name = plugin_name.unwrap_or_else(|| "Instrumento VST".to_string());
    vst_window::open_native_vst_editor_window(track_id, title_name, false, 0)
}

#[tauri::command]
async fn load_track_vst_fx(
    track_id: String,
    file_path: String,
    format: String,
    sample_rate: Option<f32>,
    slot_index: Option<usize>,
) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        let sr = sample_rate.unwrap_or(48000.0);
        let idx = slot_index.unwrap_or(0);
        // 1. Verifica sob lock rápido se o mesmo plugin já está carregado nesse slot
        if let Ok(mgr) = vst_host::get_global_input_fx_manager().lock() {
            if let Some(existing) = mgr.chains.get(&track_id).and_then(|c| c.get(idx)) {
                if existing.file_path.eq_ignore_ascii_case(&file_path) {
                    return Ok(existing.name.clone());
                }
            }
        }
        // 2. Carrega e inicializa o plugin FORA do mutex global
        let (name, new_slot) = vst_host::InputFxManager::build_fx_slot(&file_path, &format, sr)?;
        // 3. Troca rápida sob lock e descarta o plugin antigo fora do lock
        let old_slot = {
            let mut mgr = vst_host::get_global_input_fx_manager()
                .lock()
                .map_err(|_| "Erro de lock no InputFxManager".to_string())?;
            mgr.set_slot_and_take_old(&track_id, idx, new_slot)
        };
        drop(old_slot);
        Ok(name)
    })
    .await
    .map_err(|e| format!("Erro na thread de FX: {}", e))?
}

#[tauri::command]
fn unload_track_vst_fx(track_id: String, slot_index: Option<usize>) -> Result<(), String> {
    let removed = {
        let mut mgr = vst_host::get_global_input_fx_manager()
            .lock()
            .map_err(|_| "Erro de lock no InputFxManager".to_string())?;
        mgr.unload_fx_and_take(&track_id, slot_index)
    };
    drop(removed);
    Ok(())
}

#[tauri::command]
fn set_track_vst_fx_enabled(track_id: String, enabled: bool, slot_index: Option<usize>) {
    let idx = slot_index.unwrap_or(0);
    if let Ok(mut mgr) = vst_host::get_global_input_fx_manager().lock() {
        mgr.set_enabled(&track_id, idx, enabled);
    }
}

#[tauri::command]
fn set_track_vst_fx_param(track_id: String, index: i32, value: f32, slot_index: Option<usize>) {
    let idx = slot_index.unwrap_or(0);
    if let Ok(mut mgr) = vst_host::get_global_input_fx_manager().try_lock() {
        mgr.set_parameter(&track_id, idx, index, value);
    }
}

#[tauri::command]
fn open_track_vst_fx_editor(
    track_id: String,
    plugin_name: Option<String>,
    slot_index: Option<usize>,
) -> Result<(), String> {
    let title_name = plugin_name.unwrap_or_else(|| "Efeito VST".to_string());
    let idx = slot_index.unwrap_or(0);
    vst_window::open_native_vst_editor_window(track_id, title_name, true, idx)
}

#[tauri::command]
async fn process_wav_with_track_vst_fx(track_id: String, wav_path: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        let mut mgr = vst_host::get_global_input_fx_manager()
            .lock()
            .map_err(|_| "Erro de lock no InputFxManager".to_string())?;
        mgr.process_wav_file(&track_id, &wav_path)
    })
    .await
    .map_err(|e| format!("Erro na thread de renderização FX: {}", e))?
}

#[tauri::command]
fn set_active_monitoring_tracks(track_ids: Vec<String>) {
    if let Ok(mut mgr) = vst_host::get_global_input_fx_manager().try_lock() {
        mgr.set_active_monitoring_tracks(track_ids);
    }
}

#[tauri::command]
fn get_native_input_pitch() -> native_audio::NativeTunerResult {
    native_audio::detect_input_pitch()
}

#[tauri::command]
async fn get_track_instrument_state(track_id: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        let mut mgr = vst_host::get_global_instrument_manager()
            .lock()
            .map_err(|_| "Erro de lock no InstrumentManager".to_string())?;
        mgr.get_state_base64(&track_id)
    })
    .await
    .map_err(|e| format!("Erro na thread de instrumento: {}", e))?
}

#[tauri::command]
async fn set_track_instrument_state(track_id: String, state_b64: String) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        let mut mgr = vst_host::get_global_instrument_manager()
            .lock()
            .map_err(|_| "Erro de lock no InstrumentManager".to_string())?;
        mgr.set_state_base64(&track_id, &state_b64)
    })
    .await
    .map_err(|e| format!("Erro na thread de instrumento: {}", e))?
}

#[tauri::command]
async fn get_track_vst_fx_state(track_id: String, slot_index: Option<usize>) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        let idx = slot_index.unwrap_or(0);
        let mut mgr = vst_host::get_global_input_fx_manager()
            .lock()
            .map_err(|_| "Erro de lock no InputFxManager".to_string())?;
        mgr.get_state_base64(&track_id, idx)
    })
    .await
    .map_err(|e| format!("Erro na thread de FX: {}", e))?
}

#[tauri::command]
async fn set_track_vst_fx_state(track_id: String, state_b64: String, slot_index: Option<usize>) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        let idx = slot_index.unwrap_or(0);
        let mut mgr = vst_host::get_global_input_fx_manager()
            .lock()
            .map_err(|_| "Erro de lock no InputFxManager".to_string())?;
        mgr.set_state_base64(&track_id, idx, &state_b64)
    })
    .await
    .map_err(|e| format!("Erro na thread de FX: {}", e))?
}

#[tauri::command]
fn sync_active_vst_tracks(active_track_ids: Vec<String>) {
    if let Ok(mut inst_mgr) = vst_host::get_global_instrument_manager().lock() {
        inst_mgr.retain_tracks(&active_track_ids);
    }
    if let Ok(mut fx_mgr) = vst_host::get_global_input_fx_manager().lock() {
        fx_mgr.retain_tracks(&active_track_ids);
    }
}

#[tauri::command]
fn save_desktop_plugin_library(
    app: tauri::AppHandle,
    key: String,
    json_data: String,
) -> Result<(), String> {
    let safe_key: String = key
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '_' || c == '-' { c } else { '_' })
        .collect();
    let dir = app
        .path_resolver()
        .app_data_dir()
        .ok_or_else(|| "Diretório app_data_dir indisponível".to_string())?
        .join("vst_library");
    std::fs::create_dir_all(&dir).map_err(|e| format!("Erro ao criar diretório: {}", e))?;
    let path = dir.join(format!("{}.json", safe_key));
    std::fs::write(path, json_data).map_err(|e| format!("Erro ao salvar biblioteca VST: {}", e))
}

#[tauri::command]
fn load_desktop_plugin_library(app: tauri::AppHandle, key: String) -> Result<String, String> {
    let safe_key: String = key
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '_' || c == '-' { c } else { '_' })
        .collect();
    let dir = app
        .path_resolver()
        .app_data_dir()
        .ok_or_else(|| "Diretório app_data_dir indisponível".to_string())?
        .join("vst_library");
    let path = dir.join(format!("{}.json", safe_key));
    if !path.exists() {
        return Ok(String::new());
    }
    std::fs::read_to_string(path).map_err(|e| format!("Erro ao ler biblioteca VST: {}", e))
}

fn resolve_sonority_config_path(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    // 1. Tenta salvar ao lado do .exe (modo portátil / pasta com permissão de escrita)
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            let local_cfg = exe_dir.join("sonority-config.json");
            let probe = exe_dir.join(".sonority_write_test");
            if std::fs::write(&probe, b"ok").is_ok() {
                let _ = std::fs::remove_file(&probe);
                return Ok(local_cfg);
            }
        }
    }

    // 2. Fallback seguro para instalações em Program Files (AppData gravável sem Admin)
    let dir = app
        .path_resolver()
        .app_data_dir()
        .ok_or_else(|| "Diretório app_data_dir indisponível".to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| format!("Erro ao criar diretório de config: {}", e))?;
    Ok(dir.join("sonority-config.json"))
}

#[tauri::command]
fn get_desktop_config_path(app: tauri::AppHandle) -> Result<String, String> {
    let path = resolve_sonority_config_path(&app)?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
fn load_desktop_config(app: tauri::AppHandle) -> Result<String, String> {
    let path = resolve_sonority_config_path(&app)?;
    if !path.exists() {
        return Ok(String::new());
    }
    std::fs::read_to_string(path).map_err(|e| format!("Erro ao ler sonority-config.json: {}", e))
}

#[tauri::command]
fn save_desktop_config(app: tauri::AppHandle, json_data: String) -> Result<String, String> {
    let path = resolve_sonority_config_path(&app)?;
    std::fs::write(&path, json_data)
        .map_err(|e| format!("Erro ao salvar sonority-config.json: {}", e))?;
    Ok(path.to_string_lossy().to_string())
}

// 4. Comandos de Varredura de Diretórios
#[tauri::command]
async fn scan_local_directories(custom_paths: Vec<String>) -> Result<Vec<ScannedPluginItem>, String> {
    tokio::task::spawn_blocking(move || scanner::scan_directories(custom_paths))
        .await
        .map_err(|e| format!("Erro na thread de varredura: {}", e))?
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
async fn get_native_midi_devices() -> Vec<native_midi::NativeMidiPortInfo> {
    tokio::task::spawn_blocking(|| native_midi::list_midi_inputs())
        .await
        .unwrap_or_default()
}

#[tauri::command]
async fn refresh_native_midi_devices(app: tauri::AppHandle) -> Vec<native_midi::NativeMidiPortInfo> {
    tokio::task::spawn_blocking(move || {
        native_midi::init_native_midi_monitoring(app);
        native_midi::list_midi_inputs()
    })
    .await
    .unwrap_or_default()
}

#[tauri::command]
fn release_native_midi_ports() {
    native_midi::release_midi_connections();
}

#[tauri::command]
fn get_launch_snt_file() -> Option<String> {
    for raw in std::env::args().skip(1) {
        let cleaned = raw.trim().trim_matches('"').to_string();
        if cleaned.to_lowercase().ends_with(".snt") && std::path::Path::new(&cleaned).exists() {
            return Some(cleaned);
        }
    }
    None
}

#[tauri::command]
async fn save_snt_file(file_path: String, json_data: String) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        std::fs::write(&file_path, json_data).map_err(|e| format!("Erro ao salvar arquivo .snt: {}", e))
    })
    .await
    .map_err(|e| format!("Erro na thread de gravação .snt: {}", e))?
}

#[tauri::command]
async fn load_snt_file(file_path: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        std::fs::read_to_string(&file_path).map_err(|e| format!("Erro ao ler arquivo .snt: {}", e))
    })
    .await
    .map_err(|e| format!("Erro na thread de leitura .snt: {}", e))?
}

fn register_snt_file_association() {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        if let Ok(exe_path) = std::env::current_exe() {
            let exe_str = exe_path.to_string_lossy().to_string();
            let open_cmd = format!("\"{}\" \"%1\"", exe_str);
            let icon_val = format!("\"{}\",0", exe_str);

            let default_entries: &[(&str, &str)] = &[
                (r"HKCU\Software\Classes\.snt", "SonorityDAW.Project"),
                (r"HKCU\Software\Classes\SonorityDAW.Project", "Projeto Sonority DAW (.snt)"),
                (r"HKCU\Software\Classes\SonorityDAW.Project\DefaultIcon", &icon_val),
                (r"HKCU\Software\Classes\SonorityDAW.Project\shell\open\command", &open_cmd),
            ];
            for (key, data) in default_entries {
                let _ = std::process::Command::new("reg")
                    .args(["add", key, "/ve", "/d", data, "/f"])
                    .creation_flags(CREATE_NO_WINDOW)
                    .status();
            }

            let _ = std::process::Command::new("reg")
                .args([
                    "add",
                    r"HKCU\Software\Classes\.snt\OpenWithProgids",
                    "/v",
                    "SonorityDAW.Project",
                    "/t",
                    "REG_NONE",
                    "/f",
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .status();
        }
    }
}

#[cfg(target_os = "windows")]
fn cleanup_orphaned_webview2_on_windows() {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;
    let ps_script = r#"
$dawCount = @(Get-Process -Name 'Sonority.DAW','sonority-daw' -ErrorAction SilentlyContinue).Count
if ($dawCount -le 1) {
  Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -like '*com.sonority.daw*' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}
"#;
    let _ = std::process::Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", ps_script])
        .creation_flags(CREATE_NO_WINDOW)
        .status();
}

#[tokio::main]
async fn main() {
    // 0. Modo Worker Isolado (--inspect-vst <path>): inspeciona 1 plugin em processo separado para proteger a DAW
    let cli_args: Vec<String> = std::env::args().collect();
    if let Some(pos) = cli_args.iter().position(|a| a == "--inspect-vst") {
        if let Some(dll_path) = cli_args.get(pos + 1) {
            vst_host::ensure_com_sta();
            match vst_host::inspect_vst_dll_internal(dll_path, None, None) {
                Ok(out) => {
                    if let Ok(json) = serde_json::to_string(&out) {
                        println!("{}", json);
                    }
                    std::process::exit(0);
                }
                Err(e) => {
                    eprintln!("{}", e);
                    std::process::exit(1);
                }
            }
        }
        std::process::exit(1);
    }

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
    #[cfg(target_os = "windows")]
    cleanup_orphaned_webview2_on_windows();

    tauri::Builder::default()
        .setup(|app| {
            let handle = app.handle();
            std::thread::spawn(move || {
                register_snt_file_association();
                native_midi::init_native_midi_monitoring(handle);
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
            get_track_instrument_debug,
            start_instrument_recording,
            stop_instrument_recording_wavs,
            open_track_instrument_editor,
            load_track_vst_fx,
            unload_track_vst_fx,
            set_track_vst_fx_enabled,
            set_track_vst_fx_param,
            open_track_vst_fx_editor,
            process_wav_with_track_vst_fx,
            set_active_monitoring_tracks,
            get_native_input_pitch,
            get_track_instrument_state,
            set_track_instrument_state,
            get_track_vst_fx_state,
            set_track_vst_fx_state,
            sync_active_vst_tracks,
            save_desktop_plugin_library,
            load_desktop_plugin_library,
            get_desktop_config_path,
            load_desktop_config,
            save_desktop_config,
            scan_local_directories,
            get_default_vst_paths,
            generate_soundfont_schema,
            sync_instrument_to_supabase,
            get_native_midi_devices,
            refresh_native_midi_devices,
            release_native_midi_ports,
            get_launch_snt_file,
            save_snt_file,
            load_snt_file,
        ])
        .build(tauri::generate_context!())
        .expect("Erro ao construir aplicativo Tauri Sonority.DAW")
        .run(|_app_handle, event| {
            if let tauri::RunEvent::Exit = event {
                // Watchdog de segurança caso ASIO/WebView2 demore para encerrar
                std::thread::spawn(|| {
                    std::thread::sleep(std::time::Duration::from_millis(1200));
                    std::process::exit(0);
                });
                if let Ok(mut eng) = native_audio::get_native_audio_engine().try_lock() {
                    eng.stop();
                }
                native_midi::release_midi_connections();
            }
        });
}
