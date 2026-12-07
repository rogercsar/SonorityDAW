use sonority_daw::{http_bridge, ws_bridge};

#[tokio::main]
async fn main() {
    println!("====================================================");
    println!("  Sonority.DAW Companion Bridge v0.2.0");
    println!("  HTTP Bridge:      http://127.0.0.1:4848");
    println!("  WebSocket Audio:  ws://127.0.0.1:4849");
    println!("  Pronto para conectar com a plataforma web (Netlify).");
    println!("  Pressione Ctrl+C para encerrar.");
    println!("====================================================");

    http_bridge::start_local_daemon_bridge();

    tokio::spawn(async {
        ws_bridge::start_ws_bridge_server().await;
    });

    let _ = tokio::signal::ctrl_c().await;
    println!("[Companion Bridge] Encerrando...");
}
