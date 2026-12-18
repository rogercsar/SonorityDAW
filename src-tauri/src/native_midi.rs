/**
 * native_midi.rs
 * Subsistema MIDI Nativo Multiplataforma para Sonority.DAW.
 *
 * Suporta:
 * - macOS: Conexão direta de ultra-baixa latência com o subsistema nativo CoreMIDI da Apple.
 * - Windows: Conexão direta com Windows MIDI / WinMM.
 * - Linux: Conexão com ALSA MIDI.
 * - Despacho de mensagens Note On, Note Off, Pitch Bend e Control Change para o frontend Tauri.
 */

use std::sync::{Arc, Mutex};
use serde::{Deserialize, Serialize};
use midir::{MidiInput, MidiInputConnection, Ignore};
use tauri::{AppHandle, Manager};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NativeMidiPortInfo {
    pub id: String,
    pub name: String,
    pub port_index: usize,
    pub is_connected: bool,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NativeMidiMessagePayload {
    pub event_type: String, // "noteon" | "noteoff" | "pitchbend" | "controlchange"
    pub device_id: String,
    pub device_name: String,
    pub channel: u8,
    pub note: Option<u8>,
    pub velocity: Option<u8>,
    pub value: Option<f32>,
    pub controller: Option<u8>,
    pub raw_bytes: Vec<u8>,
}

pub struct NativeMidiManager {
    connections: Vec<MidiInputConnection<()>>,
    connected_names: std::collections::HashSet<String>,
    port_errors: std::collections::HashMap<String, String>,
}

impl NativeMidiManager {
    pub fn new() -> Self {
        Self {
            connections: Vec::new(),
            connected_names: std::collections::HashSet::new(),
            port_errors: std::collections::HashMap::new(),
        }
    }
}

lazy_static_compat::lazy_singleton!(GLOBAL_MIDI_MANAGER, Mutex<NativeMidiManager>, Mutex::new(NativeMidiManager::new()));

mod lazy_static_compat {
    #[macro_export]
    macro_rules! lazy_singleton {
        ($name:ident, $t:ty, $init:expr) => {
            pub fn $name() -> &'static $t {
                static INSTANCE: std::sync::OnceLock<$t> = std::sync::OnceLock::new();
                INSTANCE.get_or_init(|| $init)
            }
        };
    }
    pub use lazy_singleton;
}

/// Lista todas as portas MIDI de entrada disponíveis no sistema operacional (CoreMIDI / WinMM)
pub fn list_midi_inputs() -> Vec<NativeMidiPortInfo> {
    let mut result = Vec::new();
    let midi_in = match MidiInput::new("SonorityDAW Scanner") {
        Ok(m) => m,
        Err(e) => {
            eprintln!("[Native MIDI] Erro ao instanciar MidiInput: {}", e);
            return result;
        }
    };

    let (connected_names, port_errors) = match GLOBAL_MIDI_MANAGER().lock() {
        Ok(mgr) => (mgr.connected_names.clone(), mgr.port_errors.clone()),
        Err(_) => (std::collections::HashSet::new(), std::collections::HashMap::new()),
    };

    let ports = midi_in.ports();
    for (i, port) in ports.iter().enumerate() {
        if let Ok(name) = midi_in.port_name(port) {
            let err = port_errors.get(&name).cloned();
            let is_conn = connected_names.contains(&name);
            result.push(NativeMidiPortInfo {
                id: format!("native-midi-{}", i),
                name,
                port_index: i,
                is_connected: is_conn,
                error: err,
            });
        }
    }

    result
}

static HOTPLUG_MONITOR_ACTIVE: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Conecta automaticamente a todas as portas MIDI do sistema e envia mensagens para o frontend Tauri
pub fn init_native_midi_monitoring(app_handle: AppHandle) {
    let mut manager = GLOBAL_MIDI_MANAGER().lock().unwrap();
    let dummy_in = match MidiInput::new("SonorityDAW Listener") {
        Ok(m) => m,
        Err(e) => {
            eprintln!("[Native MIDI] Falha ao inicializar listener: {}", e);
            return;
        }
    };

    let ports = dummy_in.ports();
    let mut initial_names = String::new();
    for p in &ports {
        if let Ok(n) = dummy_in.port_name(p) {
            initial_names.push_str(&n);
            initial_names.push(';');
        }
    }
    let initial_count = ports.len();

    // Se já temos conexões ativas e as portas não mudaram, não derruba as conexões existentes
    if !manager.connections.is_empty() && manager.connected_names.len() + manager.port_errors.len() == initial_count {
        let mut all_present = true;
        for p in &ports {
            if let Ok(n) = dummy_in.port_name(p) {
                if !manager.connected_names.contains(&n) && !manager.port_errors.contains_key(&n) {
                    all_present = false;
                    break;
                }
            }
        }
        if all_present {
            return;
        }
    }

    let had_previous = !manager.connections.is_empty();
    // Limpa conexões antigas e aguarda driver WinMM liberar handles
    manager.connections.clear();
    manager.connected_names.clear();
    manager.port_errors.clear();
    if had_previous {
        std::thread::sleep(std::time::Duration::from_millis(80));
    }
    println!("[Native MIDI] Inicializando monitoramento nativo para {} portas encontradas.", initial_count);

    // Inicia monitor em segundo plano para hotplugging de portas MIDI (detecta novos teclados plugados via USB)
    if !HOTPLUG_MONITOR_ACTIVE.swap(true, std::sync::atomic::Ordering::SeqCst) {
        let watcher_handle = app_handle.clone();
        let mut last_count = initial_count;
        let mut last_names = initial_names;
        std::thread::spawn(move || {
            loop {
                std::thread::sleep(std::time::Duration::from_millis(1500));
                if let Ok(scanner) = MidiInput::new("SonorityDAW Hotplug Watcher") {
                    let cur_ports = scanner.ports();
                    let cur_count = cur_ports.len();
                    let mut cur_names = String::new();
                    for p in &cur_ports {
                        if let Ok(name) = scanner.port_name(p) {
                            cur_names.push_str(&name);
                            cur_names.push(';');
                        }
                    }

                    if cur_count != last_count || cur_names != last_names {
                        println!(
                            "[Native MIDI] Hotplug detectado: alteração nas portas MIDI (de {} para {}). Reconectando...",
                            last_count, cur_count
                        );
                        last_count = cur_count;
                        last_names = cur_names;

                        init_native_midi_monitoring(watcher_handle.clone());
                        let _ = watcher_handle.emit_all("native-midi-devices-changed", ());
                    }
                }
            }
        });
    }

    for (idx, port) in ports.into_iter().enumerate() {
        let mut midi_in = match MidiInput::new(&format!("SonorityDAW-In-{}", idx)) {
            Ok(m) => m,
            Err(_) => continue,
        };
        midi_in.ignore(Ignore::Time | Ignore::ActiveSense);

        let port_name = midi_in.port_name(&port).unwrap_or_else(|_| format!("Porta MIDI {}", idx));
        let dev_id = format!("native-midi-{}", idx);
        let app = app_handle.clone();
        let dev_name = port_name.clone();

        let conn_res = midi_in.connect(
            &port,
            &format!("sonority-port-{}", idx),
            move |_timestamp, message, _| {
                if message.is_empty() {
                    return;
                }

                let status = message[0];
                let msg_type = status & 0xF0;
                let channel = (status & 0x0F) + 1;

                match msg_type {
                    // Note Off (0x80) ou Note On com velocity 0
                    0x80 => {
                        let note = message.get(1).copied().unwrap_or(0);

                        let payload = NativeMidiMessagePayload {
                            event_type: "noteoff".to_string(),
                            device_id: dev_id.clone(),
                            device_name: dev_name.clone(),
                            channel,
                            note: Some(note),
                            velocity: Some(0),
                            value: None,
                            controller: None,
                            raw_bytes: message.to_vec(),
                        };
                        let _ = app.emit_all("native-midi-event", payload);
                    }
                    // Note On (0x90)
                    0x90 => {
                        let note = message.get(1).copied().unwrap_or(0);
                        let velocity = message.get(2).copied().unwrap_or(0);
                        let event_type = if velocity == 0 { "noteoff" } else { "noteon" };

                        let payload = NativeMidiMessagePayload {
                            event_type: event_type.to_string(),
                            device_id: dev_id.clone(),
                            device_name: dev_name.clone(),
                            channel,
                            note: Some(note),
                            velocity: Some(velocity),
                            value: None,
                            controller: None,
                            raw_bytes: message.to_vec(),
                        };
                        let _ = app.emit_all("native-midi-event", payload);
                    }
                    // Control Change (0xB0)
                    0xB0 => {
                        let controller = message.get(1).copied().unwrap_or(0);
                        let raw_val = message.get(2).copied().unwrap_or(0);
                        let payload = NativeMidiMessagePayload {
                            event_type: "controlchange".to_string(),
                            device_id: dev_id.clone(),
                            device_name: dev_name.clone(),
                            channel,
                            note: None,
                            velocity: None,
                            value: Some(raw_val as f32),
                            controller: Some(controller),
                            raw_bytes: message.to_vec(),
                        };
                        let _ = app.emit_all("native-midi-event", payload);
                    }
                    // Pitch Bend (0xE0)
                    0xE0 => {
                        let lsb = message.get(1).copied().unwrap_or(0) as u16;
                        let msb = message.get(2).copied().unwrap_or(0) as u16;
                        let bend_14bit = (msb << 7) | lsb; // 0 a 16383, 8192 centro
                        let normalized = ((bend_14bit as f32 - 8192.0) / 8192.0).clamp(-1.0, 1.0);

                        let payload = NativeMidiMessagePayload {
                            event_type: "pitchbend".to_string(),
                            device_id: dev_id.clone(),
                            device_name: dev_name.clone(),
                            channel,
                            note: None,
                            velocity: None,
                            value: Some(normalized),
                            controller: None,
                            raw_bytes: message.to_vec(),
                        };
                        let _ = app.emit_all("native-midi-event", payload);
                    }
                    _ => {}
                }
            },
            (),
        );

        match conn_res {
            Ok(conn) => {
                println!("[Native MIDI] Conectado com sucesso à porta nativa: {}", port_name);
                manager.connected_names.insert(port_name.clone());
                manager.connections.push(conn);
            }
            Err(e) => {
                let err_str = format!("{}", e);
                eprintln!("[Native MIDI] Erro ao conectar na porta {}: {}", port_name, err_str);
                manager.port_errors.insert(port_name.clone(), err_str);
            }
        }
    }
}
