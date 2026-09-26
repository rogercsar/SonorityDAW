use serde::{Deserialize, Serialize};
use serde_json::json;
use crate::vst_host::VstParameterData;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UiControlSchema {
    pub id: String,
    pub index: i32,
    pub name: String,
    pub label: String,
    pub r#type: String, // "knob" | "slider" | "toggle" | "select"
    pub min: f32,
    pub max: f32,
    pub step: f32,
    pub default_value: f32,
    pub current_value: f32,
    pub unit: String,
    pub is_log_scale: bool,
    pub group: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UiSectionSchema {
    pub id: String,
    pub title: String,
    pub description: Option<String>,
    pub controls: Vec<UiControlSchema>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FullUiSchema {
    pub plugin_name: String,
    pub vendor: String,
    pub unique_id: i32,
    pub category: String,
    pub format: String,
    pub sections: Vec<UiSectionSchema>,
    pub controls: Vec<UiControlSchema>,
}

/// Gera o ui_schema estruturado a partir da lista de parâmetros do VST
pub fn generate_schema_from_parameters(
    plugin_name: &str,
    vendor: &str,
    unique_id: i32,
    category: &str,
    format: &str,
    parameters: &[VstParameterData],
) -> serde_json::Value {
    let mut sections_map: std::collections::BTreeMap<String, Vec<UiControlSchema>> = std::collections::BTreeMap::new();
    let mut flat_controls = Vec::new();

    for p in parameters {
        let group_name = p.category.clone().unwrap_or_else(|| "Controles Principais".to_string());
        
        let control_type = if p.name.to_lowercase().contains("bypass") || p.name.to_lowercase().contains("mute") || p.name.to_lowercase().contains("enable") {
            "toggle".to_string()
        } else if p.name.to_lowercase().contains("master") || p.name.to_lowercase().contains("volume") || p.name.to_lowercase().contains("fader") {
            "slider".to_string()
        } else {
            "knob".to_string()
        };

        let is_log = p.name.to_lowercase().contains("freq") || p.name.to_lowercase().contains("cutoff");

        let schema_ctrl = UiControlSchema {
            id: format!("param_{}", p.index),
            index: p.index,
            name: p.name.clone(),
            label: p.label.clone(),
            r#type: control_type,
            min: p.min,
            max: p.max,
            step: p.step,
            default_value: p.default_value,
            current_value: p.default_value,
            unit: p.label.clone(),
            is_log_scale: is_log,
            group: group_name.clone(),
        };

        flat_controls.push(schema_ctrl.clone());
        sections_map.entry(group_name).or_default().push(schema_ctrl);
    }

    let sections: Vec<UiSectionSchema> = sections_map
        .into_iter()
        .map(|(title, controls)| {
            let id = title.to_lowercase().replace(' ', "_").replace('/', "_");
            UiSectionSchema {
                id,
                title,
                description: None,
                controls,
            }
        })
        .collect();

    json!({
        "plugin_name": plugin_name,
        "vendor": vendor,
        "unique_id": unique_id,
        "category": category,
        "format": format,
        "sections": sections,
        "controls": flat_controls
    })
}

/// Gera um ui_schema padrão e intuitivo para SoundFonts (.sf2 / .sfz)
pub fn generate_soundfont_ui_schema(file_name: &str) -> serde_json::Value {
    json!({
        "plugin_name": file_name,
        "vendor": "SoundFont Engine",
        "unique_id": 999123,
        "category": "instrument",
        "format": "soundfont",
        "sections": [
            {
                "id": "filter",
                "title": "Filtro & Ressonância",
                "controls": [
                    { "id": "cutoff", "index": 0, "name": "Cutoff", "label": "Hz", "type": "knob", "min": 20.0, "max": 20000.0, "step": 10.0, "default_value": 8000.0, "current_value": 8000.0, "unit": "Hz", "is_log_scale": true, "group": "Filtro" },
                    { "id": "resonance", "index": 1, "name": "Ressonância", "label": "Q", "type": "knob", "min": 0.1, "max": 18.0, "step": 0.1, "default_value": 1.0, "current_value": 1.0, "unit": "Q", "is_log_scale": false, "group": "Filtro" }
                ]
            },
            {
                "id": "adsr",
                "title": "Envelope de Amplitude (ADSR)",
                "controls": [
                    { "id": "attack", "index": 2, "name": "Attack", "label": "s", "type": "knob", "min": 0.001, "max": 3.0, "step": 0.01, "default_value": 0.02, "current_value": 0.02, "unit": "s", "is_log_scale": false, "group": "Envelope" },
                    { "id": "decay", "index": 3, "name": "Decay", "label": "s", "type": "knob", "min": 0.01, "max": 4.0, "step": 0.01, "default_value": 0.5, "current_value": 0.5, "unit": "s", "is_log_scale": false, "group": "Envelope" },
                    { "id": "sustain", "index": 4, "name": "Sustain", "label": "%", "type": "knob", "min": 0.0, "max": 1.0, "step": 0.01, "default_value": 0.8, "current_value": 0.8, "unit": "%", "is_log_scale": false, "group": "Envelope" },
                    { "id": "release", "index": 5, "name": "Release", "label": "s", "type": "knob", "min": 0.01, "max": 5.0, "step": 0.01, "default_value": 0.4, "current_value": 0.4, "unit": "s", "is_log_scale": false, "group": "Envelope" }
                ]
            },
            {
                "id": "output",
                "title": "Saída & Espacialização",
                "controls": [
                    { "id": "volume", "index": 6, "name": "Ganho Master", "label": "dB", "type": "slider", "min": -48.0, "max": 6.0, "step": 0.5, "default_value": 0.0, "current_value": 0.0, "unit": "dB", "is_log_scale": false, "group": "Saída" },
                    { "id": "reverb", "index": 7, "name": "Reverb Send", "label": "%", "type": "knob", "min": 0.0, "max": 100.0, "step": 1.0, "default_value": 25.0, "current_value": 25.0, "unit": "%", "is_log_scale": false, "group": "Efeitos" }
                ]
            }
        ]
    })
}
