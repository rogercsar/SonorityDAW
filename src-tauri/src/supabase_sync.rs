use std::fs::File;
use std::io::Read;
use std::path::Path;
use serde::{Deserialize, Serialize};
use serde_json::json;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SupabaseSyncPayload {
    pub supabase_url: String,
    pub supabase_key: String,
    pub auth_token: String,
    pub user_id: String,
    pub name: String,
    pub format: String,
    pub category: String,
    pub vendor: String,
    pub version: String,
    pub unique_id: String,
    pub file_path: String,
    pub ui_schema: serde_json::Value,
    pub parameters: serde_json::Value,
    pub upload_file: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SyncResult {
    pub success: bool,
    pub instrument_id: Option<String>,
    pub storage_url: Option<String>,
    pub message: String,
}

/// Sincroniza o instrumento inspecionado com o Supabase (Storage + Database)
pub async fn sync_to_supabase(payload: SupabaseSyncPayload) -> Result<SyncResult, String> {
    let client = reqwest::Client::new();
    let local_file = Path::new(&payload.file_path);
    let file_name = local_file
        .file_name()
        .map(|f| f.to_string_lossy().to_string())
        .unwrap_or_else(|| "plugin.dll".to_string());

    let file_size = local_file.metadata().map(|m| m.len()).unwrap_or(0);
    let mut storage_path_opt = None;
    let mut storage_url_opt = None;

    // 1. Upload opcional do arquivo para o bucket 'user-instruments' do Supabase Storage
    if payload.upload_file && local_file.exists() && file_size < 100 * 1024 * 1024 {
        let storage_key = format!("{}/{}_{}", payload.user_id, uuid::Uuid::new_v4(), file_name);
        let upload_url = format!(
            "{}/storage/v1/object/user-instruments/{}",
            payload.supabase_url.trim_end_matches('/'),
            storage_key
        );

        if let Ok(mut f) = File::open(local_file) {
            let mut file_bytes = Vec::new();
            if f.read_to_end(&mut file_bytes).is_ok() {
                let res = client
                    .post(&upload_url)
                    .header("apikey", &payload.supabase_key)
                    .header("Authorization", format!("Bearer {}", payload.auth_token))
                    .header("Content-Type", "application/octet-stream")
                    .body(file_bytes)
                    .send()
                    .await;

                if let Ok(resp) = res {
                    if resp.status().is_success() {
                        let public_url = format!(
                            "{}/storage/v1/object/public/user-instruments/{}",
                            payload.supabase_url.trim_end_matches('/'),
                            storage_key
                        );
                        storage_path_opt = Some(storage_key);
                        storage_url_opt = Some(public_url);
                    }
                }
            }
        }
    }

    // 2. Inserção na tabela `user_instruments` via Supabase REST API
    let rest_url = format!("{}/rest/v1/user_instruments", payload.supabase_url.trim_end_matches('/'));
    let record_id = uuid::Uuid::new_v4().to_string();

    let db_payload = json!({
        "id": record_id,
        "user_id": payload.user_id,
        "name": payload.name,
        "format": payload.format,
        "category": payload.category,
        "vendor": payload.vendor,
        "version": payload.version,
        "unique_id": payload.unique_id,
        "file_name": file_name,
        "file_path": payload.file_path,
        "file_size_bytes": file_size,
        "storage_path": storage_path_opt,
        "storage_url": storage_url_opt,
        "ui_schema": payload.ui_schema,
        "parameters": payload.parameters,
        "is_active": true
    });

    let res = client
        .post(&rest_url)
        .header("apikey", &payload.supabase_key)
        .header("Authorization", format!("Bearer {}", payload.auth_token))
        .header("Content-Type", "application/json")
        .header("Prefer", "return=representation")
        .json(&db_payload)
        .send()
        .await
        .map_err(|e| format!("Erro de rede ao sincronizar com Supabase: {}", e))?;

    let status = res.status();
    if !status.is_success() {
        let err_text = res.text().await.unwrap_or_default();
        return Err(format!("Erro retornado pelo Supabase ({}): {}", status, err_text));
    }

    Ok(SyncResult {
        success: true,
        instrument_id: Some(record_id),
        storage_url: storage_url_opt,
        message: "Instrumento e ui_schema sincronizados com sucesso!".to_string(),
    })
}
