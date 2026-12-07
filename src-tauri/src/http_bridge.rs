use crate::native_audio::{self, NativeAudioSettings, get_native_audio_engine};
use crate::native_midi;
use crate::scanner;
use crate::vst_host::{AudioEngineConfig, get_global_session_manager};
use std::io::Read;
use std::thread;

fn add_cors_headers<R: Read>(response: tiny_http::Response<R>) -> tiny_http::Response<R> {
    let cors_origin = tiny_http::Header::from_bytes(&b"Access-Control-Allow-Origin"[..], &b"*"[..]).unwrap();
    let cors_headers = tiny_http::Header::from_bytes(&b"Access-Control-Allow-Headers"[..], &b"Content-Type, Authorization, apikey"[..]).unwrap();
    let cors_methods = tiny_http::Header::from_bytes(&b"Access-Control-Allow-Methods"[..], &b"GET, POST, OPTIONS"[..]).unwrap();
    let cors_pna = tiny_http::Header::from_bytes(&b"Access-Control-Allow-Private-Network"[..], &b"true"[..]).unwrap();
    response
        .with_header(cors_origin)
        .with_header(cors_headers)
        .with_header(cors_methods)
        .with_header(cors_pna)
}

/// Servidor HTTP de Background leve (127.0.0.1:4848) para conectar com a DAW Web no navegador (ex: Netlify)
pub fn start_local_daemon_bridge() {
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

            let content_type = tiny_http::Header::from_bytes(&b"Content-Type"[..], &b"application/json"[..]).unwrap();

            if method == "OPTIONS" {
                let response = add_cors_headers(tiny_http::Response::empty(200));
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
                let response = add_cors_headers(tiny_http::Response::from_string(json.to_string()))
                    .with_header(content_type);
                let _ = request.respond(response);
            } else if url.starts_with("/api/native/devices") {
                let devices = native_audio::NativeAudioEngine::get_available_devices();
                let json = serde_json::json!({ "devices": devices });
                let response = add_cors_headers(tiny_http::Response::from_string(json.to_string()))
                    .with_header(content_type);
                let _ = request.respond(response);
            } else if url.starts_with("/api/midi/devices") {
                let devices = native_midi::list_midi_inputs();
                let json = serde_json::json!({ "devices": devices });
                let response = add_cors_headers(tiny_http::Response::from_string(json.to_string()))
                    .with_header(content_type);
                let _ = request.respond(response);
            } else if url.starts_with("/api/native/status") {
                let status = get_native_audio_engine().lock().unwrap().get_status();
                let response = add_cors_headers(tiny_http::Response::from_string(
                    serde_json::to_string(&status).unwrap_or_default(),
                ))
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
                let response = add_cors_headers(tiny_http::Response::from_string(res.to_string()))
                    .with_header(content_type);
                let _ = request.respond(response);
            } else if url.starts_with("/api/native/stop") {
                let mut engine = get_native_audio_engine().lock().unwrap();
                engine.stop();
                let response = add_cors_headers(tiny_http::Response::from_string(r#"{"status":"stopped"}"#))
                    .with_header(content_type);
                let _ = request.respond(response);
            } else if url.starts_with("/api/native/monitoring") {
                let mut body_str = String::new();
                let _ = request.as_reader().read_to_string(&mut body_str);
                let parsed: serde_json::Value = serde_json::from_str(&body_str).unwrap_or_default();
                let enabled = parsed["enabled"].as_bool().unwrap_or(false);

                let engine = get_native_audio_engine().lock().unwrap();
                engine.set_direct_monitoring(enabled);
                let response = add_cors_headers(tiny_http::Response::from_string(r#"{"status":"ok"}"#))
                    .with_header(content_type);
                let _ = request.respond(response);
            } else if url.starts_with("/api/paths") {
                let paths = scanner::get_default_vst_directories();
                let json = serde_json::json!({ "paths": paths });
                let response = add_cors_headers(tiny_http::Response::from_string(json.to_string()))
                    .with_header(content_type);
                let _ = request.respond(response);
            } else if url.starts_with("/api/scan") {
                let mut search_paths = Vec::new();
                let query = url.split('?').nth(1).unwrap_or("");
                for pair in query.split('&') {
                    let mut parts = pair.splitn(2, '=');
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
                let response = add_cors_headers(tiny_http::Response::from_string(json.to_string()))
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
                    sample_rate: sr_arg.unwrap_or(crate::vst_host::DEFAULT_SAMPLE_RATE),
                    block_size: bs_arg.unwrap_or(crate::vst_host::FIXED_BLOCK_SIZE),
                };

                let preset_bytes = if let Some(ref b64) = chunk_arg {
                    crate::vst_host::base64_decode(b64).ok()
                } else {
                    None
                };

                let response_body = match crate::vst_host::inspect_vst_dll_internal(&path_arg, preset_bytes.as_deref(), Some(config)) {
                    Ok(insp) => serde_json::to_string(&insp).unwrap_or_default(),
                    Err(e) => serde_json::json!({ "error": e }).to_string(),
                };

                let response = add_cors_headers(tiny_http::Response::from_string(response_body))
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

                let response = add_cors_headers(tiny_http::Response::from_string(res_json.to_string()))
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

                let response = add_cors_headers(tiny_http::Response::from_string(res_json.to_string()))
                    .with_header(content_type);
                let _ = request.respond(response);
            } else {
                let response = add_cors_headers(tiny_http::Response::from_string(r#"{"status":"not_found"}"#))
                    .with_status_code(404)
                    .with_header(content_type);
                let _ = request.respond(response);
            }
        }
    });
}

fn urlencoding_decode(input: &str) -> String {
    let mut buf: Vec<u8> = Vec::with_capacity(input.len());
    let mut bytes = input.bytes();
    while let Some(b) = bytes.next() {
        if b == b'%' {
            let h1 = bytes.next().unwrap_or(b'0') as char;
            let h2 = bytes.next().unwrap_or(b'0') as char;
            if let Ok(val) = u8::from_str_radix(&format!("{}{}", h1, h2), 16) {
                buf.push(val);
            }
        } else if b == b'+' {
            buf.push(b' ');
        } else {
            buf.push(b);
        }
    }
    String::from_utf8_lossy(&buf).into_owned()
}
