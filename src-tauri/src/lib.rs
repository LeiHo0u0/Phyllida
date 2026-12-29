use tauri::Manager;

mod native_color_picker;

#[tauri::command]
async fn pick_screen_color() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(native_color_picker::pick)
        .await
        .map_err(|error| format!("Color picker task failed: {error}"))?
}

#[tauri::command]
async fn open_external_url(url: String) -> Result<(), String> {
    const ALLOWED: &str = "https://github.com/LeiHo0u0";
    if url != ALLOWED {
        return Err("URL not allowed".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &url])
            .spawn()
            .map_err(|e| format!("Failed to open URL: {e}"))?;
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = url;
        Err("Unsupported platform".to_string())
    }
}

fn startup_open_path() -> Option<String> {
    for arg in std::env::args_os().skip(1) {
        let arg = arg.to_string_lossy().to_string();
        let trimmed = arg.trim_matches('"').trim();
        if trimmed.is_empty() {
            continue;
        }
        let lower = trimmed.to_ascii_lowercase();
        if lower.starts_with("--") {
            continue;
        }
        if lower.ends_with(".pdf") {
            return Some(trimmed.to_string());
        }
        let path = std::path::Path::new(trimmed);
        if path.is_file() {
            if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
                if ext.eq_ignore_ascii_case("pdf") {
                    return Some(trimmed.to_string());
                }
            }
        }
    }
    None
}

fn encode_query_component(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for b in input.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char)
            }
            b' ' => out.push_str("%20"),
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![pick_screen_color, open_external_url])
        .setup(|app| {
            if let Some(path) = startup_open_path() {
                if let Some(window) = app.get_webview_window("main") {
                    let encoded = encode_query_component(&path);
                    let script = format!("window.location.replace('index.html?open={}');", encoded);
                    let _ = window.eval(&script);
                }
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running app");
}
