// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod vst_host;
mod scanner;
mod ui_schema;
mod supabase_sync;

use scanner::ScannedPluginItem;
use supabase_sync::{SupabaseSyncPayload, SyncResult};
use std::thread;

// 1. Comando Tauri de Inspeção de DLL solicitado pelo usuário:
// "Crie um comando Tauri que receba o caminho de um arquivo .dll local.
// O app deve carregar a DLL em ambiente seguro de background, extrair as informações de cabeçalho
// (info.name, info.unique_id) e listar os parâmetros configuráveis do plugin."
#[tauri::command]
pub fn inspect_vst_dll(dll_path: String) -> Result<serde_json::Value, String> {
    let result = vst_host::inspect_vst_dll_internal(&dll_path)?;
    serde_json::to_value(&result).map_err(|e| format!("Erro ao serializar resultado do VST: {}", e))
}

// 2. Comando Tauri de Varredura de Diretórios
#[tauri::command]
pub fn scan_local_directories(custom_paths: Vec<String>) -> Result<Vec<ScannedPluginItem>, String> {
    scanner::scan_directories(custom_paths)
}

// 3. Comando Tauri para obter caminhos padrão de áudio no sistema
#[tauri::command]
pub fn get_default_vst_paths() -> Vec<String> {
    scanner::get_default_vst_directories()
}

// 4. Comando para gerar ui_schema para SoundFonts
#[tauri::command]
pub fn generate_soundfont_schema(file_name: String) -> serde_json::Value {
    ui_schema::generate_soundfont_ui_schema(&file_name)
}

// 5. Comando para sincronizar metadados e arquivos diretamente com o Supabase
#[tauri::command]
pub async fn sync_instrument_to_supabase(payload: SupabaseSyncPayload) -> Result<SyncResult, String> {
    supabase_sync::sync_to_supabase(payload).await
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

        for request in server.incoming_requests() {
            let url = request.url().to_string();
            let method = request.method().to_string();

            // Adiciona cabeçalhos CORS para permitir comunicação direta da DAW web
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
                let json = serde_json::json!({
                    "status": "connected",
                    "app": "RecDAW Companion Daemon",
                    "version": "0.1.0"
                });
                let response = tiny_http::Response::from_string(json.to_string())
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
                // Extrai query param ?path=...
                let query = url.split('?').nth(1).unwrap_or("");
                let mut path_arg = String::new();
                for pair in query.split('&') {
                    let mut parts = pair.split('=');
                    if let (Some(k), Some(v)) = (parts.next(), parts.next()) {
                        if k == "path" {
                            path_arg = urlencoding_decode(v);
                        }
                    }
                }

                let response_body = match vst_host::inspect_vst_dll_internal(&path_arg) {
                    Ok(insp) => serde_json::to_string(&insp).unwrap_or_default(),
                    Err(e) => serde_json::json!({ "error": e }).to_string(),
                };

                let response = tiny_http::Response::from_string(response_body)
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

fn main() {
    // Inicia o bridge local para compatibilidade com navegadores web
    start_local_daemon_bridge();

    // Inicia a aplicação Tauri para uso no desktop
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            inspect_vst_dll,
            scan_local_directories,
            get_default_vst_paths,
            generate_soundfont_schema,
            sync_instrument_to_supabase
        ])
        .run(tauri::generate_context!())
        .expect("Erro ao executar aplicativo Tauri RecDAW Companion");
}
