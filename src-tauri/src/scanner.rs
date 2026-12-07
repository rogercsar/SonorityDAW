use std::path::{Path, PathBuf};
use serde::{Deserialize, Serialize};
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScannedPluginItem {
    pub id: String,
    pub file_name: String,
    pub file_path: String,
    pub format: String, // "vst2" | "vst3" | "soundfont" | "sample_pack"
    pub category: String, // "instrument" | "effect" | "other"
    pub file_size_bytes: u64,
    pub last_modified: Option<String>,
    pub is_inspected: bool,
    pub is_synced: bool,
}

/// Retorna a lista de diretórios padrão de plugins de áudio no sistema
pub fn get_default_vst_directories() -> Vec<String> {
    let mut paths = Vec::new();

    #[cfg(target_os = "windows")]
    {
        let common_dirs = [
            r"C:\Program Files\Vstplugins",
            r"C:\Program Files\Common Files\VST3",
            r"C:\Program Files\Steinberg\Vstplugins",
            r"C:\Program Files\Common Files\Steinberg\VST2",
            r"C:\Program Files (x86)\Vstplugins",
            r"C:\Program Files (x86)\Common Files\VST3",
            r"C:\Program Files (x86)\Steinberg\Vstplugins",
            r"C:\Vstplugins",
        ];

        for dir in common_dirs {
            if Path::new(dir).exists() {
                paths.push(dir.to_string());
            }
        }

        if let Ok(appdata) = std::env::var("LOCALAPPDATA") {
            let local_vst3 = format!(r"{}\Programs\Common\VST3", appdata);
            if Path::new(&local_vst3).exists() {
                paths.push(local_vst3);
            }
        }
    }

    #[cfg(target_os = "macos")]
    {
        let mac_dirs = [
            "/Library/Audio/Plug-Ins/VST",
            "/Library/Audio/Plug-Ins/VST3",
            "/Library/Audio/Sounds/Banks",
        ];
        for dir in mac_dirs {
            if Path::new(dir).exists() {
                paths.push(dir.to_string());
            }
        }
    }

    #[cfg(target_os = "linux")]
    {
        let linux_dirs = [
            "/usr/lib/vst",
            "/usr/local/lib/vst",
            "/usr/lib/vst3",
            "~/.vst",
            "~/.vst3",
        ];
        for dir in linux_dirs {
            if Path::new(dir).exists() {
                paths.push(dir.to_string());
            }
        }
    }

    paths
}

/// Escaneia pastas em busca de VSTs (.dll, .vst3), SoundFonts (.sf2, .sfz) e Amostras (.wav)
pub fn scan_directories(custom_paths: Vec<String>) -> Result<Vec<ScannedPluginItem>, String> {
    let mut search_paths = custom_paths;
    if search_paths.is_empty() {
        search_paths = get_default_vst_directories();
    }

    let mut results = Vec::new();
    let mut seen_paths = std::collections::HashSet::new();

    for base_dir in search_paths {
        let root = Path::new(&base_dir);
        if !root.exists() || !root.is_dir() {
            continue;
        }

        for entry in WalkDir::new(root)
            .max_depth(5)
            .follow_links(true)
            .into_iter()
            .filter_map(|e| e.ok())
        {
            let path = entry.path();
            if path.is_file() {
                if let Some(ext_os) = path.extension() {
                    let ext = ext_os.to_string_lossy().to_lowercase();
                    let file_name = path
                        .file_name()
                        .map(|n| n.to_string_lossy().to_string())
                        .unwrap_or_default();

                    let full_path_str = path.to_string_lossy().to_string();
                    if seen_paths.contains(&full_path_str) {
                        continue;
                    }

                    let (format, category) = match ext.as_str() {
                        "dll" => {
                            let lower = file_name.to_lowercase();
                            let cat = if lower.contains("synth")
                                || lower.contains("instrument")
                                || lower.contains("piano")
                                || lower.contains("drum")
                                || lower.contains("vital")
                                || lower.contains("serum")
                                || lower.contains("kontakt")
                            {
                                "instrument"
                            } else {
                                "effect"
                            };
                            ("vst2", cat)
                        }
                        "vst3" => {
                            let lower = file_name.to_lowercase();
                            let cat = if lower.contains("synth")
                                || lower.contains("instrument")
                                || lower.contains("piano")
                                || lower.contains("drum")
                                || lower.contains("vital")
                                || lower.contains("serum")
                                || lower.contains("kontakt")
                            {
                                "instrument"
                            } else {
                                "effect"
                            };
                            ("vst3", cat)
                        }
                        "sf2" | "sfz" => ("soundfont", "instrument"),
                        "wav" => {
                            // Detecta pacotes de sample ou multitrack se o arquivo for significativo (> 500KB)
                            if entry.metadata().map(|m| m.len()).unwrap_or(0) > 500 * 1024 {
                                ("sample_pack", "instrument")
                            } else {
                                continue;
                            }
                        }
                        _ => continue,
                    };

                    let meta = entry.metadata().ok();
                    let size = meta.as_ref().map(|m| m.len()).unwrap_or(0);
                    let modified = meta
                        .and_then(|m| m.modified().ok())
                        .map(|t| chrono::DateTime::<chrono::Utc>::from(t).to_rfc3339());

                    seen_paths.insert(full_path_str.clone());

                    results.push(ScannedPluginItem {
                        id: format!("plugin_{}", results.len() + 1),
                        file_name,
                        file_path: full_path_str,
                        format: format.to_string(),
                        category: category.to_string(),
                        file_size_bytes: size,
                        last_modified: modified,
                        is_inspected: false,
                        is_synced: false,
                    });
                }
            }
        }
    }

    Ok(results)
}
