export async function openInNewViewerWindow(path) {
  const tauri = window.__TAURI__;
  const WebviewWindowCtor = tauri?.webviewWindow?.WebviewWindow || tauri?.webview?.WebviewWindow;
  if (typeof WebviewWindowCtor !== "function") return false;
  const label = `file-viewer-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const url = `index.html?open=${encodeURIComponent(path)}`;
  try {
    const win = new WebviewWindowCtor(label, {
      title: "Offline PDF Reader",
      url,
      focus: true,
      visible: true,
      width: 1200,
      height: 800,
    });
    if (typeof win.once === "function") {
      win.once("tauri://error", (e) => console.error("Failed to open PDF in new window", e));
    }
    return true;
  } catch (err) {
    console.error("Failed to open PDF in new window", err);
    return false;
  }
}
