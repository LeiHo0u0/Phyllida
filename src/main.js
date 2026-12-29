import { installHighlightNotes } from "./highlight-notes.js";
import { installStrokeScale } from "./stroke-scale.js";
import { pickEditorAt } from "./editor-hit-test.js";
import { installSidebarLayoutToggle } from "./sidebar-layout.js";
import { createAppSettings } from "./settings-window.js";
import { installColorMode } from "./color-mode.js";
import { installButtonGlass } from "./button-glass.js";
import { installPowerSaving, installAnimationPreference } from "./power-saving.js";
import { installLanguageSettings } from "./language-settings.js";
import { installFontSize } from "./font-size.js";
import { t, getLanguage, onLanguageChange } from "./i18n.js";
import "./static-text.js";
import { trackSettingsPopup } from "./settings-popup-tracker.js";
import { installToolHints } from "./tool-hints.js";
import { installImageContextMenu } from "./image-context-menu.js";
import { installAnnotationOrder } from "./annotation-order.js";
import { saveDocumentWithLayerOrder,} from "./annotation-order-save.js";
import { prepareHighlightMove } from "./highlight-move.js";
import { addRecentFile } from "./home-storage.js";
import { installMultiWindow } from "./multi-monitor.js";
import { openInNewViewerWindow } from "./open-window.js";


if (!window.__TAURI__) {
  document.body.insertAdjacentHTML("afterbegin",
    `<div style="position:fixed;z-index:99999;top:0;left:0;right:0;background:#c53030;color:#fff;padding:8px;font:14px sans-serif">${t("tauriMissing")}</div>`);
  throw new Error("withGlobalTauri disabled");
}

const isGlyph = (s) => /^[\uE000-\uF8FF]/.test(s);
function setIcon(el, icon) {
  if (icon.startsWith("<svg")) {
    el.innerHTML = icon;
    el.classList.remove("ico");
    return;
  }
  el.textContent = icon;
  el.classList.toggle("ico", isGlyph(icon));
}

const { open, save, ask } = window.__TAURI__.dialog;
const { readFile, writeFile } = window.__TAURI__.fs;
const win = window.__TAURI__.window.getCurrentWindow();

const $ = (id) => document.getElementById(id);
const frame = $("viewer"), orbit = $("orbit"), fab = $("fab"), hint = $("hint");
const modeHint = document.createElement("div");
modeHint.id = "modehint";
modeHint.style.cssText = "position:fixed;left:50%;top:16px;transform:translateX(-50%);z-index:10001;background:rgba(0,0,0,.82);color:#fff;font:13px sans-serif;padding:6px 10px;border-radius:6px;pointer-events:none;max-width:min(60vw,320px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:none;";
document.body.appendChild(modeHint);

const layoutBtn = $("layoutedit"), layoutMenu = $("layoutmenu");
let layoutOpen = false, busy = false;
let keepLayoutUi = false;
setIcon(layoutBtn, "\uE7C3");

function setLayoutMenu(on) {
  if (!on && keepLayoutUi) return;

  const wasOpen = layoutOpen;
  const nextOpen = !!on && (sbWidth > 0 || keepLayoutUi);

  layoutOpen = nextOpen;

  layoutBtn.classList.toggle("open", layoutOpen);
  layoutMenu.classList.toggle("show", layoutOpen);

  if (nextOpen && (editing || currentMode !== "NONE")) {
    exitEdit();
  } else {
    arrangeDocks();
  }

  if (wasOpen !== layoutOpen) applyQuickFlip();
  if (wasOpen && !layoutOpen) triggerAutoSaveOnToolsClosed();
}

function alignLayoutEditToPageInfo() {
  const w = sidebarWidth();
  const center = 16 + w + pageinfo.offsetWidth / 2;
  const left = Math.max(0, Math.round(center - 28));
  layoutBtn.style.left = left + "px";
  layoutMenu.style.left = left + "px";
  arrangeDocks();
}

function setLayoutBtn(on) {
  // 重載期間側欄可能短暫報告為關閉，唔好跟住隱藏。
  if (!on && keepLayoutUi) return;

  layoutBtn.classList.toggle("show", !!on);

  if (!on) {
    setLayoutMenu(false);
  }
  alignLayoutEditToPageInfo();
}

const colorInput = $("colorpick"), panel = $("panel"), pageinfo = $("pageinfo"), edittools = $("edittools");
const app = () => frame.contentWindow.PDFViewerApplication;
const pv = () => app().pdfViewer;

const buttonGlassController = installButtonGlass({
  getFrame: () => frame,
});

const colorModeController = installColorMode({
  getFrame: () => frame,
});

const powerSavingController = installPowerSaving({
  getFrame: () => frame,
});
const animationController = installAnimationPreference({
  getFrame: () => frame,
});

const languageSettingsController = installLanguageSettings();

const fontSizeController = installFontSize({
  getFrame: () => frame,
});


let currentPath = null, currentMode = "NONE", isFs = false, isDefaultDoc = true;
let broadcastMultiWindowUiState = () => {};
let scheduleMultiWindowUiState = () => {};
let highlightNotes = null;

let strokeMoveEnabled = false;
let strokeMoveSession = null;
let strokeScale = null;

let eraserEnabled = false;
let eraserSize = 24;

let eraserSession = null;
let eraserDocument = null;
let eraserCursor = null;
let drawCursor = null;
let eraserStrokeCommitBusy = false;

function isDrawCursorActive() {
  return currentMode === "INK" && editing && !strokeMoveEnabled && !eraserEnabled;
}

function updateDrawCursor(x, y) {
  if (!drawCursor) return;
  const thickness = Math.max(1, Number(toolSettings.INK?.size) || 1);
  const scale = Math.max(0.1, Number(pv()?.currentScale) || 1);
  const cssUnits = Number(frame?.contentWindow?.pdfjsLib?.PixelsPerInch?.PDF_TO_CSS_UNITS) || (96 / 72);
  const size = Math.max(1, thickness * scale * cssUnits);
  drawCursor.hidden = false;
  drawCursor.style.left = x + "px";
  drawCursor.style.top = y + "px";
  drawCursor.style.width = size + "px";
  drawCursor.style.height = size + "px";
}

function syncDrawCursorMode(doc = eraserDocument) {
  const idoc = doc || eraserDocument;
  if (!idoc?.documentElement) return;
  const active = isDrawCursorActive();
  idoc.documentElement.classList.toggle("custom-draw-on", active);
  if (!active && drawCursor) drawCursor.hidden = true;
}
let toolPropertyUI = null;
let lastSettingsToolKey = null;
const settingsPopupStates = new WeakMap();

let canUndo = null, canRedo = null;   // null means unknown (treated as enabled)
let dirty = false;
let layoutDirty = false;
let savedEditState = null;
let remoteDocumentReloadInFlight = false;
let remoteSaveConflict = false;
let spreadMode = 0;

const toolSettings = {
  INK: {
    size: 2,
    color: "#000000",
    opacity: 1,
    opacityParam: "INK_OPACITY",
    min: 1,
    max: 30,
    step: 1,
    label: "粗幼",
    sizeParam: "INK_THICKNESS",
    colorParam: "INK_COLOR",
  },

  HIGHLIGHT: {
    size: 12,
    color: "#ffff00",
    min: 8,
    max: 50,
    step: 1,
    label: "粗幼",
    sizeParam: "HIGHLIGHT_THICKNESS",
    colorParam: "HIGHLIGHT_COLOR",
  },

  FREETEXT: {
    size: 16,
    color: "#111111",
    opacity: 1,
    opacityParam: "FREETEXT_OPACITY",
    min: 5,
    max: 100,
    step: 1,
    label: "字體",
    sizeParam: "FREETEXT_SIZE",
    colorParam: "FREETEXT_COLOR",
  },

  ERASER: {
    size: eraserSize,
    min: 6,
    max: 100,
    step: 1,
    label: "擦膠",
    sizeParam: null,
    colorParam: null,
  },
};

function selectedToolKey() {
  if (!editing) return null;
  if (eraserEnabled) return "ERASER";

  return Object.hasOwn(toolSettings, currentMode)
    ? currentMode
    : null;
}

function selectedToolSettings() {
  const key = selectedToolKey();
  return key ? toolSettings[key] : null;
}

const SVG = (inner) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">${inner}</svg>`;

const SPREAD = [
  { icon: SVG('<rect x="7" y="3.5" width="10" height="17" rx="1.5"/>'), label: "不跨頁" },
  { icon: SVG('<rect x="2.5" y="4.5" width="9" height="15" rx="1.5"/><rect x="12.5" y="4.5" width="9" height="15" rx="1.5"/>'), label: "單數跨頁" },
  { icon: SVG('<rect x="1.5" y="6" width="4.5" height="12" rx="1" stroke-dasharray="2 1.6" opacity=".6"/><rect x="8" y="4.5" width="7" height="15" rx="1.5"/><rect x="16" y="4.5" width="7" height="15" rx="1.5"/>'), label: "雙數跨頁" },
];
let menuOpen = false, openCat = null, editing = false, thick = 4, hintTimer;
let stickyHintText = "";
let zooming = false;

let mouseX = -1, mouseY = -1;
document.addEventListener("pointermove", (e) => { mouseX = e.clientX; mouseY = e.clientY; }, true);

const hit = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

function hintObstacles(ex) {
  return [...document.querySelectorAll("button, .node, #panel.show, #zoomval")]
    .filter((el) => el !== ex && !(ex && ex.contains(el)))
    .filter((el) => {
      const cs = getComputedStyle(el), r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && cs.display !== "none"
        && cs.visibility !== "hidden" && parseFloat(cs.opacity) > 0.05;
    })
    .filter((el) => !el.closest("#findbar:not(.show)"))
    .map((el) => el.getBoundingClientRect());
}

function overlapArea(r, o) {
  const w = Math.min(r.right, o.right) - Math.max(r.left, o.left);
  const h = Math.min(r.bottom, o.bottom) - Math.max(r.top, o.top);
  return w > 0 && h > 0 ? w * h : 0;
}

function placeHint(anchor) {
  const W = innerWidth, H = innerHeight, G = 10, M = 8;
  const hw = hint.offsetWidth, hh = hint.offsetHeight;
  const a = anchor.getBoundingClientRect();
  const cx = a.left + a.width / 2, cy = a.top + a.height / 2;
  const obs = [...hintObstacles(anchor), a];

  const sides = cx > W / 2 ? ["L", "R"] : ["R", "L"];
  const cands = [];
  for (const gap of [G, G + 24]) {
    for (const s of sides) {
      cands.push(s === "R"
        ? { x: a.right + gap, y: cy - hh / 2 }
        : { x: a.left - gap - hw, y: cy - hh / 2 });
    }
    cands.push({ x: cx - hw / 2, y: a.top - gap - hh });
    cands.push({ x: cx - hw / 2, y: a.bottom + gap });
  }

  let best = null, bestScore = Infinity;
  for (const c of cands) {
    const x = Math.min(W - hw - M, Math.max(M, c.x));
    const y = Math.min(H - hh - M, Math.max(M, c.y));
    const r = { left: x, top: y, right: x + hw, bottom: y + hh };
    const score = obs.reduce((s, o) => s + overlapArea(r, o), 0)
      + (Math.abs(x - c.x) + Math.abs(y - c.y)) * 0.5;
    if (score < bestScore) { best = { x, y }; bestScore = score; if (score === 0) break; }
  }
  hint.style.left = Math.round(best.x) + "px";
  hint.style.top = Math.round(best.y) + "px";
}

function showHint(text, ms = 1600, anchor = null, placement = "auto") {
  hint.textContent = text;
  hint.classList.add("show");
  let el = anchor;
  if (placement !== "center" && !el && mouseX >= 0) {
    el = document.elementFromPoint(mouseX, mouseY)?.closest("button, .node") || null;
  }
  if (placement !== "center" && el && el !== hint) {
    placeHint(el);
  } else {
    hint.style.left = Math.max(8, (innerWidth - hint.offsetWidth) / 2) + "px";
    hint.style.top = "16px";
  }
  clearTimeout(hintTimer);
  if (ms === Infinity) {
    hintTimer = null;
    return;
  }
  hintTimer = setTimeout(() => {
    hintTimer = null;
    if (stickyHintText) showHint(stickyHintText, Infinity, null, "center");
    else hint.classList.remove("show");
  }, ms);
}

function hideHint() {
  clearTimeout(hintTimer);
  if (stickyHintText) showHint(stickyHintText, Infinity);
  else hint.classList.remove("show");
}

const safe = (fn) => async (...a) => {
  try { await fn(...a); }
  catch (err) { showHint(t("genericError", { error: String(err?.message || err) }), 4000); console.error(err); }
};

const VIEWER_FILE_STATE_KEY = "pdfViewerFileState.v1";
const VIEWER_LAYOUT_PREF_KEY = "pdfViewerLayoutPref.v1";
function getMultiWindowEnabled() {
  try { return localStorage.getItem("pdfMultiWindowEnabled.v1") === "true"; } catch { return false; }
}
function loadViewerLayoutPref() {
  try {
    const raw = localStorage.getItem(VIEWER_LAYOUT_PREF_KEY);
    const p = raw ? JSON.parse(raw) : null;
    return p && typeof p === "object" ? p : null;
  } catch { return null; }
}
function saveViewerLayoutPref() {
  try {
    const viewer = pv();
    const pref = {
      fitMode: Number.isFinite(fitMode) ? fitMode : -1,
      currentScale: Number(viewer?.currentScale) || 1,
      currentScaleValue: typeof viewer?.currentScaleValue === "string" ? viewer.currentScaleValue : "",
      spreadMode: Number(viewer?.spreadMode) || 0,
      scrollMode: Number.isFinite(scrollMode) ? scrollMode : 0,
      cursorTool: Number(cursorTool) === 1 ? 1 : 0,
      zooming: !!zooming,
    };
    localStorage.setItem(VIEWER_LAYOUT_PREF_KEY, JSON.stringify(pref));
  } catch {}
}
function loadViewerFileState(path) {
  if (!path) return null;
  try {
    const raw = localStorage.getItem(VIEWER_FILE_STATE_KEY);
    const map = raw ? JSON.parse(raw) : null;
    const state = map && typeof map === "object" ? map[path] : null;
    return state && typeof state === "object" ? state : null;
  } catch { return null; }
}
function saveViewerFileState(path) {
  if (!path) return;
  try {
    const viewer = pv();
    const state = {
      fitMode: Number.isFinite(fitMode) ? fitMode : -1,
      currentScale: Number(viewer?.currentScale) || 1,
      currentScaleValue: typeof viewer?.currentScaleValue === "string" ? viewer.currentScaleValue : "",
      spreadMode: Number(viewer?.spreadMode) || 0,
      scrollMode: Number.isFinite(scrollMode) ? scrollMode : 0,
      rotation: Number(viewer?.pagesRotation) || 0,
      cursorTool: Number(cursorTool) === 1 ? 1 : 0,
      zooming: !!zooming,
    };
    const raw = localStorage.getItem(VIEWER_FILE_STATE_KEY);
    const map = raw ? JSON.parse(raw) : {};
    const safeMap = map && typeof map === "object" && !Array.isArray(map) ? map : {};
    safeMap[path] = state;
    localStorage.setItem(VIEWER_FILE_STATE_KEY, JSON.stringify(safeMap));
  } catch {}
}
let saveViewerFileStateTimer = null;
function scheduleSaveViewerFileState(delay = 150) {
  saveViewerLayoutPref();
  if (!currentPath) return;
  if (saveViewerFileStateTimer) clearTimeout(saveViewerFileStateTimer);
  saveViewerFileStateTimer = setTimeout(() => {
    saveViewerFileStateTimer = null;
    saveViewerFileState(currentPath);
  }, delay);
}
function flushViewerFileStateSave() {
  if (!currentPath) return;
  if (saveViewerFileStateTimer) {
    clearTimeout(saveViewerFileStateTimer);
    saveViewerFileStateTimer = null;
  }
  saveViewerLayoutPref();
  saveViewerFileState(currentPath);
}
window.addEventListener("pagehide", flushViewerFileStateSave);

async function openPdfFromPath(path) {
  if (!path) return;
  flushViewerFileStateSave();
  if (highlightNotes?.close() === false) return;
  stopEraser();
  const bytes = await readFile(path);
  await app().initializedPromise;

  const a = app();
  const bus = a.eventBus;

  let pagesInitDone = false;
  const applyPagesInit = () => {
    const saved = loadViewerFileState(path);
    const mwPref = localStorage.getItem("pdfMultiWindowEnabled.v1") === "true";

    fitSelf = true;
    try {
      const viewer = pv();
      if (saved && viewer) {
        const targetFitMode = Number.isFinite(saved.fitMode) ? saved.fitMode : -1;
        const targetScale = Number(saved.currentScale);
        const targetScaleValue = typeof saved.currentScaleValue === "string" ? saved.currentScaleValue : "";
        if (targetFitMode === 0) { viewer.currentScaleValue = "page-width"; fitMode = 0; }
        else if (targetFitMode === 1) { viewer.currentScaleValue = "page-height"; fitMode = 1; }
        else if (targetFitMode === 2) { viewer.currentScaleValue = "page-fit"; fitMode = 2; }
        else if (targetFitMode === 3) { viewer.currentScale = 1; fitMode = 3; }
        else if (["auto", "page-actual", "page-width", "page-fit", "page-height"].includes(targetScaleValue)) { viewer.currentScaleValue = targetScaleValue; fitMode = -1; }
        else if (Number.isFinite(targetScale)) { viewer.currentScale = Math.min(5, Math.max(0.25, targetScale)); fitMode = -1; }

        const sm = Number(saved.scrollMode);
        if ([0, 1, 2, 3].includes(sm)) {
          bus.dispatch("switchscrollmode", { source: a, mode: sm });
          scrollMode = sm;
        } else {
          bus.dispatch("switchscrollmode", { source: a, mode: 0 });
          scrollMode = 0;
        }

        const sp = Number(saved.spreadMode);
        if ([0, 1, 2].includes(sp)) viewer.spreadMode = sp;
        const rot = Number(saved.rotation);
        if (Number.isFinite(rot)) viewer.pagesRotation = ((rot % 360) + 360) % 360;

        const nextCursor = Number(saved.cursorTool) === 1 ? 1 : 0;
        if (nextCursor !== cursorTool) {
          try { bus.dispatch("switchcursortool", { source: a, tool: nextCursor }); } catch {}
          cursorTool = nextCursor;
        }
      } else {
        const pref = loadViewerLayoutPref();
        if (viewer && pref) {
          const targetFitMode = Number.isFinite(pref.fitMode) ? pref.fitMode : -1;
          const targetScale = Number(pref.currentScale);
          const targetScaleValue = typeof pref.currentScaleValue === "string" ? pref.currentScaleValue : "";
          if (targetFitMode === 0) { viewer.currentScaleValue = "page-width"; fitMode = 0; }
          else if (targetFitMode === 1) { viewer.currentScaleValue = "page-height"; fitMode = 1; }
          else if (targetFitMode === 2) { viewer.currentScaleValue = "page-fit"; fitMode = 2; }
          else if (targetFitMode === 3) { viewer.currentScale = 1; fitMode = 3; }
          else if (["auto", "page-actual", "page-width", "page-fit", "page-height"].includes(targetScaleValue)) { viewer.currentScaleValue = targetScaleValue; fitMode = -1; }
          else if (Number.isFinite(targetScale)) { viewer.currentScale = Math.min(5, Math.max(0.25, targetScale)); fitMode = -1; }
          else { viewer.currentScaleValue = "page-width"; fitMode = 0; }

          const sm = Number(pref.scrollMode);
          const nextSm = [0, 1, 2, 3].includes(sm) ? sm : 0;
          bus.dispatch("switchscrollmode", { source: a, mode: nextSm });
          scrollMode = nextSm;

          const sp = Number(pref.spreadMode);
          if ([0, 1, 2].includes(sp)) viewer.spreadMode = sp;

          const nextCursor = Number(pref.cursorTool) === 1 ? 1 : 0;
          if (nextCursor !== cursorTool) {
            try { bus.dispatch("switchcursortool", { source: a, tool: nextCursor }); } catch {}
            cursorTool = nextCursor;
          }
        } else {
          if (viewer) { viewer.currentScaleValue = "page-width"; fitMode = 0; }
          bus.dispatch("switchscrollmode", { source: a, mode: 0 });
          scrollMode = 0;
        }
      }

      const viewToolsState = saved && typeof saved.zooming === "boolean"
        ? saved
        : loadViewerLayoutPref();
      if (viewToolsState && typeof viewToolsState.zooming === "boolean") {
        zooming = viewToolsState.zooming;
        if (zooming) dockPriority = "zoom";
      }

      if (mwPref && pv()) {
        pv().spreadMode = 0;
        // keep per-file/default multiwindow scroll behavior if no saved state
        if (!saved) {
          bus.dispatch("switchscrollmode", { source: a, mode: 3 });
          scrollMode = 3;
        }
      }
      {
        let qfOn = quickFlipEnabled;
        try { qfOn = qfOn || localStorage.getItem("pdfQuickFlip.v1") === "true"; } catch {}
        if (mwPref && qfOn) {
          bus.dispatch("switchscrollmode", { source: a, mode: 3 });
          scrollMode = 3;
        }
      }
    } finally {
      fitSelf = false;
    }

    renderTools();
    applyQuickFlip();
  };

  const onPagesInit = () => {
    bus.off("pagesinit", onPagesInit);
    pagesInitDone = true;
  };

  bus.on("pagesinit", onPagesInit);

  try {
    await a.open({ data: bytes });
  } catch (error) {
    bus.off("pagesinit", onPagesInit);
    throw error;
  }

  // Wait for pagesinit and PDF.js's own initial view before applying saved view state.
  const deadline = performance.now() + 10000;
  try {
    while (!pagesInitDone && performance.now() <= deadline) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    if (!pagesInitDone) throw new Error(t("openTimeout"));

    while (app().isInitialViewSet === false) {
      if (performance.now() > deadline) {
        throw new Error(t("openTimeout"));
      }
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  } finally {
    if (!pagesInitDone) bus.off("pagesinit", onPagesInit);
  }

  applyPagesInit();

  await ensureSidebarClosed();
  resetLayoutHistory();
  try {
    const mwPrefNow = localStorage.getItem("pdfMultiWindowEnabled.v1") === "true";
    let qfNow = quickFlipEnabled;
    try { qfNow = qfNow || localStorage.getItem("pdfQuickFlip.v1") === "true"; } catch {}
    if (mwPrefNow && qfNow) {
      app().eventBus.dispatch("switchscrollmode", { source: app(), mode: 3 });
      scrollMode = 3;
    }
  } catch {}

  currentPath = path;
  isDefaultDoc = false;
  dirty = false;
  layoutDirty = false;
  remoteSaveConflict = false;
  canUndo = null;
  canRedo = null;
  addRecentFile(path);
  try {
    const baseName = String(path).split(/[\\/]/).pop() || "Phyllida";
    const suffix = win?.label === "secondary-viewer" ? ` (${t("secondaryWindowSuffix")})` : "";
    await win?.setTitle?.(`${baseName} - Phyllida${suffix}`);
  } catch {}
  if (!new URLSearchParams(location.search).get("secondary")) {
    try {
      const mm = globalThis.__pdfMultiWindowInstalled;
      let mwPref = false;
      try { mwPref = localStorage.getItem("pdfMultiWindowEnabled.v1") === "true"; } catch {}
      console.info("[multiwindow] openPdfFromPath", { mwPref, hasMm: !!mm, isActive: !!mm?.isActive?.(), hasToggle: typeof (globalThis.__pdfToggleMultiWindow || mm?.toggleMultiWindow) === "function", path });
      if (mwPref) {
        try {
          const viewer = pv();
          if (viewer && viewer.spreadMode !== 0) viewer.spreadMode = 0;
          const saved = loadViewerFileState(path);
          if (viewer && !saved) {
          app().eventBus.dispatch("switchscrollmode", { source: app(), mode: 3 });
          scrollMode = 3;
        }
          let qfOn = quickFlipEnabled;
          try { qfOn = qfOn || localStorage.getItem("pdfQuickFlip.v1") === "true"; } catch {}
          if (qfOn) {
            app().eventBus.dispatch("switchscrollmode", { source: app(), mode: 3 });
            scrollMode = 3;
          }
        } catch (err) {
          console.error("[multiwindow] failed to reset spread mode", err);
        }
        if (mm?.isActive?.()) {
          const synced = await mm.openFileInSecondary?.(path);
          console.info("[multiwindow] synced to secondary", { synced });
          if (!synced) {
            console.warn("[multiwindow] secondary sync failed, recreating secondary");
            try { await mm?.closeSecondaryWindow?.(); } catch {}
            const toggle = globalThis.__pdfToggleMultiWindow || mm?.toggleMultiWindow;
            if (typeof toggle === "function") await toggle({ setStatus: (k, v) => console.info("[multiwindow] recreate status", k, v) });
          }
        } else {
          const toggle = globalThis.__pdfToggleMultiWindow || mm?.toggleMultiWindow;
          if (typeof toggle === "function") {
            await toggle({
              setStatus: (key, values) => {
                console.info("[multiwindow] auto-open status", key, values);
              },
            });
          } else {
            console.warn("[multiwindow] toggle unavailable; cannot auto-open");
          }
        }
      } else if (mm?.isActive?.()) {
        await mm.closeSecondaryWindow?.();
      }
    } catch (err) {
      console.error("Multi-window auto-open failed", err);
    }
  }
  setTimeout(() => { try { renderTools(); refreshZoomLabel(); } catch {} }, 300);
  showHint(path, 2500);
}

async function openPdf() {
  const path = await open({ filters: [{ name: "PDF", extensions: ["pdf"] }] });
  if (!path) return;
  const mw = globalThis.__pdfMultiWindowInstalled;
  if (mw?.isSecondary && mw?.isActive?.()) {
    const requested = await mw.requestOpenFileOnMain?.(path);
    if (requested) return;
  }
  await openPdfFromPath(path);
}

async function openPdfInNewWindow() {
  const path = await open({ filters: [{ name: "PDF", extensions: ["pdf"] }] });
  if (!path) return;
  addRecentFile(path);
  const opened = await openInNewViewerWindow(path);
  if (!opened) {
    showHint(t("genericError", { error: "Failed to open new window" }), 3000);
  }
}

let savingPdf = false;

async function savePdf(asNew) {
  if (isDefaultDoc) {
    showHint(t("defaultDocActionDisabled"), 2500);
    return false;
  }
  if (savingPdf || busy || keepLayoutUi) {
    showHint(t("operationBusy"), 2500);
    return false;
  }

  savingPdf = true;
  let savedOk = false;

  try {
    const a = app();
    const documentBefore = a?.pdfDocument;

    if (!documentBefore) {
      throw new Error(t("pdfNotOpen"));
    }

    let target = currentPath;

    if (asNew || !target) {
      target = await save({
        filters: [
          { name: "PDF", extensions: ["pdf"] },
        ],
      });

      if (!target) return false;
    }

    if (a.pdfDocument !== documentBefore) {
      throw new Error(
        "ORDER_SAVE_CHANGED: The document changed before saving."
      );
    }

    highlightNotes?.flush();
    strokeScale?.flush();

    const data = await saveDocumentWithLayerOrder({
      app: a,
      ordering: frame.contentDocument?.__pdfAnnotationOrder,
      pdfLib: window.PDFLib,
    });

    if (a.pdfDocument !== documentBefore) {
      throw new Error(
        "ORDER_SAVE_CHANGED: The document changed during saving."
      );
    }

    await writeFile(target, data);

    currentPath = target;
    dirty = false;
    layoutDirty = false;
    savedEditState = { canUndo: canUndo === true, canRedo: canRedo === true };
    remoteSaveConflict = false;
    try {
      await globalThis.__pdfMultiWindowInstalled?.notifyDocumentSaved?.(target);
    } catch (err) {
      console.warn("[multiwindow] notifyDocumentSaved failed", err);
    }
    showHint(t("pdfSaved", { path: target }), 2500, null, "center");
    savedOk = true;
  } finally {
    savingPdf = false;
  }
  return savedOk;
}

function printPdf() {
  if (isDefaultDoc) {
    showHint(t("defaultDocActionDisabled"), 2500);
    return;
  }
  const a = app();
  if (!a.pdfDocument) throw new Error(t("pdfNotOpen"));
  if (typeof a.triggerPrinting === "function") a.triggerPrinting();
  else frame.contentWindow.print();
}

async function setFs(on) {
  await win.setFullscreen(on);
  isFs = on;
  layout();
  broadcastMultiWindowUiState();
}

function setEditMode(name) {
  strokeScale?.flush();
  cancelStrokeMove();
  strokeMoveEnabled = false;
  if (eraserEnabled) stopEraser();

  // 工具切換後關閉設定面板。
  closeToolPropertyPanel();
  closeBrushPalette();

  const lib = frame.contentWindow.pdfjsLib;

  app().eventBus.dispatch("switchannotationeditormode", {
    source: app(),
    mode: lib.AnnotationEditorType[name],
  });

  currentMode = name;

  stickyHintText = "";
  modeHint.style.display = "none";
  hideHint();
  applySelectedToolSettings();
  syncDrawCursorMode();
  layout();
  scheduleMultiWindowUiState(0);
}

function toggleMode(n) { setEditMode(currentMode === n ? "NONE" : n); }

function addImage() {
  const a = app();
  const lib = frame.contentWindow.pdfjsLib;

  if (!a?.pdfDocument) {
    throw new Error(t("pdfNotOpen"));
  }

  if (
    lib?.AnnotationEditorType?.STAMP === undefined ||
    lib?.AnnotationEditorParamsType?.CREATE === undefined
  ) {
    throw new Error(
      t("imageApiUnavailable")
    );
  }

  if (busy || keepLayoutUi) {
    showHint(t("operationBusy"), 2500);
    return;
  }

  // 已經喺 STAMP 模式時，直接新增另一張圖片。
  if (currentMode === "STAMP") {
    createImage();
    return;
  }

  // 等圖片模式切換完成，先觸發新增。
  const bus = a.eventBus;

  const onModeChanged = (event) => {
    if (event.mode !== lib.AnnotationEditorType.STAMP) return;

    bus.off("annotationeditormodechanged", onModeChanged);
    clearTimeout(timeout);

    createImage();
  };

  const timeout = setTimeout(() => {
    bus.off("annotationeditormodechanged", onModeChanged);

    showHint(
      t("imageModeTimeout"),
      5000
    );
  }, 5000);

  bus.on("annotationeditormodechanged", onModeChanged);

  try {
    setEditMode("STAMP");
  } catch (err) {
    clearTimeout(timeout);
    bus.off("annotationeditormodechanged", onModeChanged);
    throw err;
  }

  function createImage() {
    try {
      a.eventBus.dispatch("switchannotationeditorparams", {
        source: a,
        type: lib.AnnotationEditorParamsType.CREATE,
      });
    } catch (err) {
      console.error("Failed to add image", err);
      showHint(
        t("imageInsertFailed", { error: String(err?.message || err) }),
        5000
      );
    }
  }
}

function setInk(typeName, value) {
  const lib = frame.contentWindow.pdfjsLib;
  app().eventBus.dispatch("switchannotationeditorparams", {
    source: app(), type: lib.AnnotationEditorParamsType[typeName], value,
  });
}
colorInput.oninput = safe((e) => {
  applyBrushColor(e.target.value);
});

const brushPalette = $("brushpalette");
const paletteSwatches = $("paletteswatches");
const paletteHex = $("palettehex");
const palettePicker = $("palettepicker");
const paletteRecents = $("paletterecents");
const paletteRecentEmpty = $("paletterecentempty");
const paletteEyeDropper = $("paletteeyedropper");

const RECENT_COLOR_KEY = "brushRecentColors.v1";
const RECENT_COLOR_LIMIT = 8;

let recentBrushColors = [];
let recentColorTimer;

try {
  const saved = JSON.parse(
    localStorage.getItem(RECENT_COLOR_KEY) || "[]"
  );

  if (Array.isArray(saved)) {
    recentBrushColors = [
      ...new Set(
        saved
          .filter((c) =>
            typeof c === "string" &&
            /^#[0-9a-fA-F]{6}$/.test(c)
          )
          .map((c) => c.toLowerCase())
      ),
    ].slice(0, RECENT_COLOR_LIMIT);
  }
} catch (err) {
  console.warn("Failed to read recent colors", err);
}

function renderRecentColors() {
  paletteRecents.replaceChildren();
  paletteRecentEmpty.hidden = recentBrushColors.length > 0;

  recentBrushColors.forEach((color) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "palette-swatch";
    b.dataset.color = color;
    b.style.backgroundColor = color;
    b.setAttribute("aria-label", t("paletteRecentColor", { color }));

    const selected = color === colorInput.value.toLowerCase();
    b.classList.toggle("selected", selected);
    b.setAttribute("aria-pressed", String(selected));

    b.onclick = safe(() => applyBrushColor(color));

    paletteRecents.appendChild(b);
  });
}

function rememberBrushColor(color) {
  recentBrushColors = [
    color,
    ...recentBrushColors.filter((c) => c !== color),
  ].slice(0, RECENT_COLOR_LIMIT);

  try {
    localStorage.setItem(
      RECENT_COLOR_KEY,
      JSON.stringify(recentBrushColors)
    );
  } catch (err) {
    console.warn("Failed to save recent colors", err);
  }

  renderRecentColors();
}

function queueRecentColor(color) {
  clearTimeout(recentColorTimer);

  // 避免拖動自由選色器時，將每一個中間色都記錄。
  recentColorTimer = setTimeout(() => {
    rememberBrushColor(color);
  }, 500);
}

let paletteAnchor = null;

const BRUSH_COLORS = [
  ["colorWhite",   "#ffffff"],
  ["colorLightGray", "#cccccc"],
  ["colorGray",   "#808080"],
  ["colorBlack",   "#000000"],

  ["colorBrown",   "#b87333"],
  ["colorRed",   "#ff0000"],
  ["colorOrange",   "#ff8800"],
  ["colorYellow",   "#ffdd00"],

  ["colorLightGreen", "#88ee22"],
  ["colorGreen",   "#00bb44"],
  ["colorCyan",   "#00bbcc"],
  ["colorLightBlue", "#44bbff"],

  ["colorBlue",   "#2255ff"],
  ["colorPurple",   "#9933ff"],
  ["colorMagenta", "#ee00dd"],
  ["colorPink", "#ff77aa"],
];

function refreshPalette() {
  const current = colorInput.value.toLowerCase();

  paletteHex.value = current;
  palettePicker.value = current;

  [paletteSwatches, paletteRecents].forEach((container) => {
    container.querySelectorAll("button[data-color]").forEach((b) => {
      const selected = b.dataset.color === current;
      b.classList.toggle("selected", selected);
      b.setAttribute("aria-pressed", String(selected));
    });
  });
}

function applyBrushColor(value) {
  const key = selectedToolKey();
  const settings = selectedToolSettings();

  if (!key || !settings?.colorParam) return;

  const color = value.trim().toLowerCase();

  if (!/^#[0-9a-f]{6}$/.test(color)) {
    throw new Error(t("colorInvalidHex"));
  }

  applyToolColor(key, color);

  // 只記住目前工具嘅顏色。
  settings.color = color;
  colorInput.value = color;

  refreshPalette();
  queueRecentColor(color);
  scheduleMultiWindowUiState(0);
}

palettePicker.addEventListener("input", safe(() => {
  applyBrushColor(palettePicker.value);
}));

paletteHex.addEventListener("input", safe(() => {
  const value = paletteHex.value.trim();

  if (/^#[0-9a-fA-F]{6}$/.test(value)) {
    applyBrushColor(value);
  }
}));

function positionBrushPalette() {
  if (brushPalette.hidden || !paletteAnchor) return;

  if (
    !paletteAnchor.isConnected ||
    !editing ||
    paletteAnchor.getClientRects().length === 0
  ) {
    closeBrushPalette();
    return;
  }

  const a = paletteAnchor.getBoundingClientRect();
  const w = brushPalette.offsetWidth;
  const h = brushPalette.offsetHeight;
  const margin = 8;
  const gap = 12;

  const rightSpace = innerWidth - a.right - margin;
  const leftSpace = a.left - margin;

  let x;

  if (rightSpace >= w + gap) {
    x = a.right + gap;
  } else if (leftSpace >= w + gap) {
    x = a.left - w - gap;
  } else {
    x = rightSpace >= leftSpace
      ? a.right + gap
      : a.left - w - gap;
  }

  let y = a.top + a.height / 2 - h / 2;

  x = Math.max(margin, Math.min(innerWidth - w - margin, x));
  y = Math.max(margin, Math.min(innerHeight - h - margin, y));

  brushPalette.style.left = Math.round(x) + "px";
  brushPalette.style.top = Math.round(y) + "px";
}

function closeBrushPalette() {
  if (brushPalette.hidden || brushPalette.dataset.closing === "true") return;
  const anchor = paletteAnchor;
  if (anchor) {
    anchor.setAttribute("aria-expanded", "false");
    anchor.classList.remove("active");
  }
  paletteAnchor = null;
  animateSettingsPopup(brushPalette, anchor, false);
}

function toggleBrushPalette() {
  if (!selectedToolSettings()?.colorParam) return;
  if (!brushPalette.hidden && brushPalette.dataset.closing !== "true") {
    closeBrushPalette();
    return;
  }
  closeToolPropertyPanel();
  const button = TOOLS.find((t) => t.colorPicker)?.el;
  if (!button || button.disabled) return;
  paletteAnchor = button;
  button.setAttribute("aria-expanded", "true");
  button.classList.add("active");
  hideHint();
  refreshPalette();
  animateSettingsPopup(brushPalette, button, true, positionBrushPalette);
}

BRUSH_COLORS.forEach(([nameKey, color]) => {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "palette-swatch";
  b.dataset.color = color;
  b.style.backgroundColor = color;
  b.dataset.colorNameKey = nameKey;
  b.setAttribute("aria-label", t(nameKey) + " " + color);

  b.onclick = safe(() => {
    applyBrushColor(color);
  });

  paletteSwatches.appendChild(b);
});

function refreshPresetColorLabels() {
  for (const button of paletteSwatches.querySelectorAll("button[data-color-name-key]")) {
    const label = t(button.dataset.colorNameKey) + " " + button.dataset.color;
    if (button.getAttribute("aria-label") !== label) {
      button.setAttribute("aria-label", label);
    }
  }
}

$("paletteform").addEventListener("submit", safe((e) => {
  e.preventDefault();

  if (!$("paletteform").reportValidity()) return;
  applyBrushColor(paletteHex.value);
}));

$("paletteclose").onclick = closeBrushPalette;

paletteEyeDropper.onclick = async event => {
  event.preventDefault();
  event.stopPropagation();

  if (paletteEyeDropper.dataset.picking === "true") {
    return;
  }

  const invoke = window.__TAURI__?.core?.invoke;

  if (typeof invoke !== "function") {
    showHint(t("screenPickerNeedsApp"), 5000);
    return;
  }

  const toolBefore = selectedToolKey();
  const settings = selectedToolSettings();

  if (!toolBefore || !settings?.colorParam) {
    showHint(t("screenPickerNeedsTool"), 4000);
    return;
  }

  paletteEyeDropper.dataset.picking = "true";

  const previousVisibility = brushPalette.style.visibility;
  const cleanups = [];

  const block = event => {
    if (event.cancelable) {
      event.preventDefault();
    }

    event.stopImmediatePropagation();
  };

  const types = [
    "pointerdown",
    "pointerup",
    "pointermove",
    "mousedown",
    "mouseup",
    "click",
    "dblclick",
    "contextmenu",
    "keydown",
    "keyup",
    "wheel",
  ];

  const protect = target => {
    for (const type of types) {
      target.addEventListener(type, block, {
        capture: true,
        passive: false,
      });

      cleanups.push(() => {
        target.removeEventListener(type, block, true);
      });
    }
  };

  try {
    protect(window);

    if (frame.contentWindow) {
      protect(frame.contentWindow);
    }

    brushPalette.style.visibility = "hidden";

    showHint(
      t("screenPickerInstructions"),
      65000
    );

    const hex = await invoke("pick_screen_color");

    if (
      typeof hex !== "string" ||
      !/^#[0-9a-f]{6}$/i.test(hex)
    ) {
      throw new Error(t("screenPickerInvalidResult"));
    }

    if (selectedToolKey() !== toolBefore) {
      showHint(
        t("screenPickerToolChanged", { color: hex }),
        5000
      );

      return;
    }

    applyBrushColor(hex);

    clearTimeout(recentColorTimer);
    rememberBrushColor(hex.toLowerCase());

    showHint(
      t("screenPickerSelected", { color: hex }),
      3000
    );
  } catch (error) {
    const message = typeof error === "string"
      ? error
      : String(error?.message || error);

    if (message.includes("CANCELLED")) {
      showHint(t("screenPickerCancelled"), 2000);
    } else if (message.includes("TIMEOUT")) {
      showHint(t("screenPickerTimeout"), 3500);
    } else if (message.startsWith("BUSY:")) {
      showHint(t("screenPickerBusy"), 4000);
    } else if (
      message === "This screen picker requires Windows."
    ) {
      showHint(t("screenPickerUnsupported"), 5000);
    } else {
      console.error("Screen color picker failed", error);
      showHint(message, 6000);
    }
  } finally {
    await new Promise(resolve => {
      setTimeout(resolve, 150);
    });

    for (const cleanup of cleanups.reverse()) {
      cleanup();
    }

    brushPalette.style.visibility = previousVisibility;

    delete paletteEyeDropper.dataset.picking;
    paletteEyeDropper.disabled = false;

    if (!brushPalette.hidden) {
      positionBrushPalette();
    }
  }
};


renderRecentColors();

brushPalette.addEventListener("click", (e) => {
  e.stopPropagation();
});

brushPalette.addEventListener("keydown", (e) => {
  e.stopPropagation();

  if (e.key === "Escape") {
    const button = paletteAnchor;
    closeBrushPalette();
    button?.focus();
  }
});

document.addEventListener("pointerdown", (e) => {
  if (brushPalette.hidden) return;
  if (brushPalette.contains(e.target)) return;
  if (paletteAnchor?.contains(e.target)) return;

  closeBrushPalette();
}, true);

function setScale(s) { pv().currentScale = Math.min(5, Math.max(0.25, s)); }

function applySpreadEdgeAlignment() {
  const idoc = frame?.contentDocument;
  const viewer = pv();
  if (!idoc || !viewer) return;
  for (const spread of idoc.querySelectorAll(".spread")) {
    spread.classList.remove("pdf-spread-first-single", "pdf-spread-last-single");
    spread.style.removeProperty("display");
    spread.style.removeProperty("justify-content");
  }
  for (const page of idoc.querySelectorAll(".page")) {
    page.style.removeProperty("margin-inline-start");
    page.style.removeProperty("margin-inline-end");
    page.style.removeProperty("transform");
  }
  const mode = Number(viewer.spreadMode) || 0;
  const pagesCount = Number(viewer.pagesCount) || 0;
  if (mode === 0 || pagesCount <= 0) return;
  const spreads = idoc.querySelectorAll(".spread");
  const gap = "var(--spreadHorizontalWrapped-margin-LR, 8px)";
  for (const spread of spreads) {
    const pages = spread.querySelectorAll(".page");
    if (pages.length !== 1) continue;
    const page = pages[0];
    const pageNum = Number(page?.dataset?.pageNumber) || 0;
    let isRight = pageNum % 2 === 1;
    if (mode === 1 && pageNum === pagesCount) isRight = false;
    if (mode === 2 && pageNum === pagesCount) isRight = true;
    spread.classList.add(isRight ? "pdf-spread-first-single" : "pdf-spread-last-single");
    spread.style.setProperty("display", "flex", "important");
    spread.style.setProperty("justify-content", "center", "important");
    page.style.setProperty("margin-inline-start", gap, "important");
    page.style.setProperty("margin-inline-end", gap, "important");
    page.style.setProperty("transform", isRight
      ? `translateX(calc(50% + ${gap}))`
      : `translateX(calc(-1 * (50% + ${gap})))`, "important");
  }
}


function syncFitHeightAlign() {
  const idoc = frame?.contentDocument;
  const viewer = pv();
  if (!idoc || !viewer) return;
  const container = idoc.getElementById("viewerContainer");
  if (!container) return;
  const pageNum = Number(viewer.currentPageNumber) || 1;
  const apply = () => {
    const pageEl = idoc.querySelector(`.page[data-page-number="${pageNum}"]`);
    if (!pageEl) return;
    const cRect = container.getBoundingClientRect();
    const pRect = pageEl.getBoundingClientRect();
    const widthConstrained = pRect.width > cRect.width + 1;
    if (fitMode !== 1 && !widthConstrained) return;
    const deltaY = (pRect.top + pRect.height / 2) - (cRect.top + cRect.height / 2);
    if (Math.abs(deltaY) > 1) container.scrollTop += deltaY;
    const deltaX = (pRect.left + pRect.width / 2) - (cRect.left + cRect.width / 2);
    if (Math.abs(deltaX) > 1) container.scrollLeft += deltaX;
  };
  requestAnimationFrame(apply);
  setTimeout(apply, 60);
  setTimeout(apply, 180);
}

function syncMultiWindowLastPageAlign() {
  const idoc = frame?.contentDocument;
  const viewer = pv();
  if (!idoc || !viewer) return;
  const container = idoc.getElementById("viewerContainer");
  if (!container) return;
  const mwActive = !!(globalThis.__pdfMultiWindowInstalled?.isActive?.() || (getMultiWindowEnabled() && new URLSearchParams(location.search).get("secondary")));
  const pagesCount = Number(viewer.pagesCount) || 0;
  const pageNum = Number(viewer.currentPageNumber) || 1;
  const lastAlone = pagesCount > 1 && pagesCount % 2 === 1;
  const shouldAlign = mwActive && lastAlone && pageNum === pagesCount;
  container.classList.toggle("pdf-last-page-top-align", !!shouldAlign);
  if (shouldAlign) {
    // Keep top of page aligned to top of window; bottom may be empty.
    requestAnimationFrame(() => {
      const pageEl = idoc.querySelector(`.page[data-page-number="${pageNum}"]`);
      if (!pageEl) return;
      const cRect = container.getBoundingClientRect();
      const pRect = pageEl.getBoundingClientRect();
      const delta = pRect.top - cRect.top;
      if (Math.abs(delta) > 1) container.scrollTop += delta;
    });
  }
}

function cycleSpread() {
  suppressUiBroadcastUntil = 0;
  spreadMode = (spreadMode + 1) % 3;
  pv().spreadMode = spreadMode;
  showHint(t("spreadModeHint", { mode: SPREAD[spreadMode].label }), 2000);
  layout();
  scheduleSaveViewerFileState();
  scheduleMultiWindowUiState(0);
}


let cursorTool = 0, scrollMode = 0;

const SCROLLS = [
  { mode: 3, label: "單頁捲動",
    icon: SVG('<rect x="7" y="3.5" width="10" height="17" rx="1.5"/><path d="M10 9h4M10 12h4"/>') },
  { mode: 0, label: "垂直捲動",
    icon: SVG('<rect x="6" y="3" width="12" height="18" rx="1.5"/><path d="M12 8v8M9 13l3 3 3-3"/>') },
  { mode: 1, label: "水平捲動",
    icon: SVG('<rect x="3" y="6" width="18" height="12" rx="1.5"/><path d="M8 12h8M13 9l3 3-3 3"/>') },
  { mode: 2, label: "多頁捲動",
    icon: SVG('<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>') },
];
const curScroll = () => SCROLLS.find((s) => s.mode === scrollMode) || SCROLLS[1];

const CURSORS = [
  { tool: 0, label: "文字選擇工具",
    icon: SVG('<path d="M9 4h6M9 20h6M12 4v16"/>') },
  { tool: 1, label: "頁面移動工具",
    icon: SVG('<path d="M9 11V5a1.5 1.5 0 0 1 3 0v5M12 10V4a1.5 1.5 0 0 1 3 0v6M15 10V6a1.5 1.5 0 0 1 3 0v8c0 4-2 6-6 6s-5-2-6-4l-2-4a1.5 1.5 0 0 1 2.5-1.5L9 14"/>') },
];
const curCursor = () => CURSORS.find((c) => c.tool === cursorTool) || CURSORS[0];

function cycleScroll() {
  const i = SCROLLS.findIndex((s) => s.mode === scrollMode);
  const n = SCROLLS[(i + 1) % SCROLLS.length];
  suppressUiBroadcastUntil = 0;
  app().eventBus.dispatch("switchscrollmode", { source: app(), mode: n.mode });
  scrollMode = n.mode;
  showHint(t("scrollModeHint", { mode: n.label }), 2000);
  scheduleMultiWindowUiState(0);
}

function toggleCursor() {
  const nextTool = cursorTool === 0 ? 1 : 0;
  suppressUiBroadcastUntil = 0;
  app().eventBus.dispatch("switchcursortool", {
    source: app(),
    tool: nextTool,
  });

  cursorTool = nextTool;

  showHint(
    t("cursorModeHint", {
      mode: curCursor().label,
    }),
    2000
  );
  suppressUiBroadcastUntil = 0;
  scheduleSaveViewerFileState();
  scheduleMultiWindowUiState(0);
}

function rotate(cw) {
  suppressUiBroadcastUntil = 0;
  app().eventBus.dispatch(cw ? "rotatecw" : "rotateccw", { source: app() });
  scheduleMultiWindowUiState(50);
}

const findbar = $("findbar");
const findinput = $("findinput");
const findcount = $("findcount");

let findOpen = false, findTimer;

function doFind(type, prev = false) {
  app().eventBus.dispatch("find", {
    source: app(), type, query: findinput.value,
    caseSensitive: false, entireWord: false, highlightAll: true,
    findPrevious: prev, matchDiacritics: true,
  });
}

function setFind(on) {
  findOpen = !!on;
  findbar.classList.toggle("show", findOpen);
  if (findOpen) {
    findinput.focus(); findinput.select();
    if (findinput.value) doFind("");
  } else {
    findinput.blur();
    try { app().eventBus.dispatch("findbarclose", { source: app() }); } catch { /* viewer not ready */ }
  }
  renderTools();
}

function showFindCount(m) {
  findcount.textContent = m && m.total ? `${m.current} / ${m.total}` : "";
}

findinput.addEventListener("input", () => {
  clearTimeout(findTimer);
  findTimer = setTimeout(() => (findinput.value ? doFind("") : showFindCount(null)), 200);
});
findinput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); doFind("again", e.shiftKey); }
  if (e.key === "Escape") { e.stopPropagation(); setFind(false); }
});
$("findnext").onclick = () => doFind("again", false);
$("findprev").onclick = () => doFind("again", true);
$("findclose").onclick = () => setFind(false);
setIcon($("findnext"), "\uE70D");
setIcon($("findprev"), "\uE70E");
setIcon($("findclose"), "\uE711");
findbar.addEventListener("click", (e) => e.stopPropagation());

function editAction(name) {
  app().eventBus.dispatch("editingaction", { source: app(), name });
}

function enterEdit() {
  if (busy || keepLayoutUi) {
    showHint(t("operationBusy"), 2500);
    return;
  }

  // 同 LTOOLS 互斥。
  setLayoutMenu(false);

  dockPriority = "edit";
  editing = true;

  setEditMode("INK");
  scheduleMultiWindowUiState(0);
}

function exitEdit() {
  closeBrushPalette();

  // 先更新 UI 狀態，再由 setEditMode() 統一重新排版。
  const wasEditing = editing;
  editing = false;
  setEditMode("NONE");
  scheduleMultiWindowUiState(0);
  if (wasEditing) triggerAutoSaveOnToolsClosed();
}

function toggleEdit() {
  if (editing) {
    exitEdit();
  } else {
    enterEdit();
  }
}

function eraserManager() {
  return pv()?._layerProperties?.annotationEditorUIManager;
}

function stopEraser() {
  cancelEraserGesture();

  eraserEnabled = false;

  eraserDocument?.documentElement.classList.remove(
    "custom-eraser-on"
  );

  if (eraserCursor) eraserCursor.hidden = true;
  syncDrawCursorMode();
  scheduleMultiWindowUiState(0);
}

async function toggleEraser() {
  if (eraserEnabled) {
    stopEraser();
    // Ensure PDF.js returns to no active annotation edit mode when eraser is turned off.
    try {
      const lib = frame.contentWindow?.pdfjsLib;
      app().eventBus.dispatch("switchannotationeditormode", {
        source: app(),
        mode: lib?.AnnotationEditorType?.NONE ?? 0,
      });
      currentMode = "NONE";
    } catch {}
    layout();
    scheduleMultiWindowUiState(0);
    return;
  }

  if (!app()?.pdfDocument) {
    throw new Error(t("pdfNotOpen"));
  }

  if (busy || keepLayoutUi) {
    showHint(t("operationBusy"), 2500);
    return;
  }

  if (!eraserManager()) {
    throw new Error(t("eraserManagerUnavailable"));
  }

  // Load existing ink/highlight annotation editors (including saved-file objects)
  // so the custom eraser can find and remove them.
  const lib = frame.contentWindow.pdfjsLib;
  const bus = app().eventBus;
  const modes = ["STAMP", "INK", "FREETEXT", "HIGHLIGHT"].filter(
    (name) => Number.isFinite(lib?.AnnotationEditorType?.[name])
  );
  const waitForModeLoad = (name) => new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      bus.off("annotationeditorlayerrendered", finish);
      bus.off("annotationeditormodechanged", onModeChanged);
      clearTimeout(timeout);
      clearTimeout(afterModeTimeout);
      resolve();
    };
    let afterModeTimeout = null;
    const onModeChanged = () => {
      bus.off("annotationeditormodechanged", onModeChanged);
      // Give layers time to render/deserialize editors after mode switch.
      clearTimeout(afterModeTimeout);
      afterModeTimeout = setTimeout(finish, 300);
    };
    const timeout = setTimeout(finish, 700);
    bus.on("annotationeditorlayerrendered", finish);
    bus.on("annotationeditormodechanged", onModeChanged);
    try {
      bus.dispatch("switchannotationeditormode", {
        source: app(),
        mode: lib.AnnotationEditorType[name],
      });
    } catch {
      finish();
    }
  });
  for (const name of modes) {
    await waitForModeLoad(name);
  }

  closeBrushPalette();
  strokeScale?.flush();
  cancelStrokeMove();
  strokeMoveEnabled = false;
  stopEraser(); // reset state/classes if any stale state remains
  closeToolPropertyPanel();
  closeBrushPalette();

  // Keep an editor mode active so loaded editors remain available, but use custom
  // eraser pointer handling/cursor instead of drawing tools.
  const keepMode = modes.includes("INK") ? "INK" : (modes[0] || "NONE");
  if (keepMode !== "NONE") {
    await waitForModeLoad(keepMode);
  }

  currentMode = "NONE";
  eraserEnabled = true;
  stickyHintText = "";
  modeHint.style.display = "none";
  hideHint();

  eraserDocument?.documentElement.classList.add("custom-eraser-on");
  eraserDocument?.documentElement.classList.remove("custom-draw-on");
  if (drawCursor) drawCursor.hidden = true;

  syncDrawCursorMode();
  layout();

  showHint(t("eraserInstructions"), 3000);
  scheduleMultiWindowUiState(0);
}

function pointSegmentDistance(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;

  const t = lengthSquared
    ? Math.max(
        0,
        Math.min(
          1,
          ((px - ax) * dx + (py - ay) * dy) /
            lengthSquared
        )
      )
    : 0;

  return Math.hypot(
    px - (ax + t * dx),
    py - (ay + t * dy)
  );
}

function pointInsidePolygon(x, y, polygon) {
  let inside = false;

  for (
    let i = 0, j = polygon.length - 1;
    i < polygon.length;
    j = i++
  ) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];

    if (
      (yi > y) !== (yj > y) &&
      x < (xj - xi) * (y - yi) / (yj - yi) + xi
    ) {
      inside = !inside;
    }
  }

  return inside;
}

function eraserShapeHit(shape, x, y, radius) {
  const tolerance = radius + shape.padding;
  const points = shape.points;

  if (!points.length) return false;

  if (
    shape.closed &&
    pointInsidePolygon(x, y, points)
  ) {
    return true;
  }

  if (points.length === 1) {
    return Math.hypot(
      x - points[0][0],
      y - points[0][1]
    ) <= tolerance;
  }

  const segmentCount = shape.closed
    ? points.length
    : points.length - 1;

  for (let i = 0; i < segmentCount; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];

    if (
      pointSegmentDistance(
        x, y,
        a[0], a[1],
        b[0], b[1]
      ) <= tolerance
    ) {
      return true;
    }
  }

  return false;
}

function collectEraserCandidates() {
  const viewer = pv();
  const manager = eraserManager();
  const candidates = [];

  if (!manager) return candidates;

  for (let pageIndex = 0; pageIndex < viewer.pagesCount; pageIndex++) {
    const pageView = viewer.getPageView(pageIndex);
    const pageElement = pageView?.div;

    if (!pageElement?.isConnected || !pageView.viewport) {
      continue;
    }

    const rect = pageElement.getBoundingClientRect();

    // 只檢查目前畫面附近嘅頁面。
    if (
      rect.bottom < 0 ||
      rect.top > eraserDocument.defaultView.innerHeight
    ) {
      continue;
    }

    const viewport = pageView.viewport;
    const scaleX = pageElement.clientWidth / viewport.width;
    const scaleY = pageElement.clientHeight / viewport.height;

    const toScreen = (x, y) => {
      const [vx, vy] = viewport.convertToViewportPoint(x, y);

      return [
        rect.left + pageElement.clientLeft + vx * scaleX,
        rect.top + pageElement.clientTop + vy * scaleY,
      ];
    };

    const convertPoints = (values) => {
      const numbers = Array.from(values || []);
      const points = [];

      for (let i = 0; i + 1 < numbers.length; i += 2) {
        if (
          Number.isFinite(numbers[i]) &&
          Number.isFinite(numbers[i + 1])
        ) {
          points.push(toScreen(numbers[i], numbers[i + 1]));
        }
      }

      return points;
    };

      for (const editor of manager.getEditors(pageIndex)) {
        if (
          editor.editorType !== "ink" &&
          editor.editorType !== "highlight"
        ) {
          continue;
        }

        let data;

        try {
          data = editor.serialize();
        } catch (err) {
          console.warn("Skipped unreadable annotation", err);
          data = null;
        }

        const shapes = [];

        if (data) {
          const padding =
            (Number(data.thickness) || 0) *
            viewport.scale *
            Math.max(scaleX, scaleY) / 2;

          const paths = editor.editorType === "ink"
            ? data.paths?.points
            : data.outlines?.points;

          for (const [pathIndex, path] of (paths || []).entries()) {
            const points = convertPoints(path);

            if (points.length) {
              shapes.push({
                points,
                closed: false,
                padding,
                inkPathIndex: editor.editorType === "ink" ? pathIndex : null,
              });
            }
          }

          // 文字 Highlight：逐個文字四邊形判斷，
          // 唔用整個多行 Highlight 嘅大外框。
          const quads = Array.from(data.quadPoints || []);

          for (let i = 0; i + 7 < quads.length; i += 8) {
            shapes.push({
              points: [
                toScreen(quads[i], quads[i + 1]),
                toScreen(quads[i + 2], quads[i + 3]),
                toScreen(quads[i + 6], quads[i + 7]),
                toScreen(quads[i + 4], quads[i + 5]),
              ],
              closed: true,
              padding: 0,
            });
          }
        }

        // Fallback for existing/loaded editors whose serialized path data is unavailable:
        // allow whole-editor erasure by hitting its on-screen bounds.
        if (!shapes.length && editor.div?.isConnected) {
          const box = editor.div.getBoundingClientRect();
          if (box.width > 0 && box.height > 0) {
            shapes.push({
              points: [
                [box.left, box.top],
                [box.right, box.top],
                [box.right, box.bottom],
                [box.left, box.bottom],
              ],
              closed: true,
              padding: 4,
              inkPathIndex: null,
              whole: true,
            });
          }
        }

        if (shapes.length) {
          candidates.push({ editor, shapes, data });
        }
      }
  }

  return candidates;
}


function updateEraserCursor(x, y) {
  if (!eraserCursor) return;

  eraserCursor.hidden = false;
  eraserCursor.style.left = x + "px";
  eraserCursor.style.top = y + "px";
  eraserCursor.style.width = eraserSize + "px";
  eraserCursor.style.height = eraserSize + "px";

  eraserCursor.dataset.count = String(
    eraserSession?.hits.size || 0
  );
}

function sampleEraserAt(x, y) {
  const session = eraserSession;
  if (!session || eraserStrokeCommitBusy) return;
  const radius = eraserSize / 2;

  for (const candidate of session.candidates) {
    let hit = session.hits.get(candidate.editor);
    if (hit?.whole) continue;

      for (const shape of candidate.shapes) {
        if (hit?.paths.has(shape.inkPathIndex)) continue;
        if (!eraserShapeHit(shape, x, y, radius)) continue;

        if (!hit) {
          hit = { candidate, paths: new Set(), whole: false };
          session.hits.set(candidate.editor, hit);
        }

        if (shape.whole) {
          hit.whole = true;
          break;
        }

        if (candidate.editor.editorType === "ink" &&
            Number.isInteger(shape.inkPathIndex)) {
          hit.paths.add(shape.inkPathIndex);
        } else {
          // Highlight remains whole-annotation erasure in this patch.
          hit.whole = true;
          break;
        }
      }
  }
}

function sampleEraserMove(x, y) {
  const session = eraserSession;
  if (!session) return;

  const [lastX, lastY] = session.last;

  const distance = Math.hypot(x - lastX, y - lastY);
  const steps = Math.max(
    1,
    Math.ceil(distance / Math.max(2, eraserSize / 4))
  );

  // 補足快速拖動時兩個事件之間嘅位置。
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;

    sampleEraserAt(
      lastX + (x - lastX) * t,
      lastY + (y - lastY) * t
    );
  }

  session.last = [x, y];
  updateEraserCursor(x, y);
}

function cancelEraserGesture() {
  const session = eraserSession;
  eraserSession = null;

  if (!session) return;

  try {
    session.capture.releasePointerCapture(session.pointerId);
  } catch {
    // Pointer capture may have already been released by the browser.
  }

  if (eraserCursor) eraserCursor.dataset.count = "0";
}

async function finishEraserGesture() {
  const session = eraserSession;
  if (!session) return;
  const hits = [...session.hits.values()];
  cancelEraserGesture();
  if (!hits.length || eraserStrokeCommitBusy) return;

  const manager = eraserManager();
  const documentBefore = app()?.pdfDocument;
  if (!manager || !documentBefore) return;

  eraserStrokeCommitBusy = true;
  const changes = [];
  const prepared = [];
  let registered = false;
  let erasedStrokes = 0;
  let erasedHighlights = 0;

  try {
    // Prepare all replacements before removing any original editor.
    for (const hit of hits) {
      const { editor, data } = hit.candidate;
      let replacement = null;

      if (!data && !hit.whole) {
        // If we cannot serialize path data, fall back to whole-editor removal.
        hit.whole = true;
      }

      if (editor.editorType === "ink" && !hit.whole) {
        const points = data?.paths?.points;
        if (!points?.length || !hit.paths.size) continue;
        if ([...hit.paths].some((index) => index < 0 || index >= points.length)) {
          throw new Error(t("eraserIndexChanged"));
        }

        const keep = points.map((_, index) => index)
          .filter((index) => !hit.paths.has(index));

        if (keep.length) {
          const layer = manager.getLayer(editor.pageIndex);
          if (!layer?.deserialize) {
            throw new Error(t("eraserLayerUnavailable"));
          }

          const next = structuredClone(data);
          next.paths.points = keep.map((index) => next.paths.points[index]);

          if (next.paths.lines) {
            if (next.paths.lines.length !== points.length) {
              throw new Error(t("eraserPathsMismatch"));
            }
            next.paths.lines = keep.map((index) => next.paths.lines[index]);
          }

          // A replacement is a new annotation, not the original PDF object's ID.
          next.id = null;
          delete next.annotationElementId;
          next.deleted = false;
          if (next.popupRef) {
            throw new Error(t("eraserLinkedPopup"));
          }

          replacement = await layer.deserialize(next);
          if (!replacement) {
            throw new Error(t("eraserRebuildFailed"));
          }
          prepared.push(replacement);
        }
        erasedStrokes += hit.paths.size;
      } else if (editor.editorType === "highlight") {
        erasedHighlights++;
      }

      changes.push({ original: editor, replacement });
    }

    if (!changes.length) return;
    if (app()?.pdfDocument !== documentBefore || eraserManager() !== manager) {
      throw new Error(t("eraserDocumentChanged"));
    }

    manager.unselectAll();

    const cmd = () => {
      for (const { original } of changes) original.remove();
      for (const { replacement } of changes) {
        if (replacement) manager.rebuild(replacement);
      }
    };

    const undo = () => {
      for (const { replacement } of changes) {
        if (replacement) replacement.remove();
      }
      for (const { original } of changes) manager.rebuild(original);
    };

    // Roll back a partially executed first command before surfacing an error.
    const guardedCmd = () => {
      try {
        cmd();
      } catch (err) {
        try { undo(); } catch (rollbackError) {
          console.error("Failed to roll back incomplete erase", rollbackError);
        }
        throw err;
      }
    };

    manager.addCommands({ cmd: guardedCmd, undo, mustExec: true });
    registered = true;
    renderTools();
    const parts = [];
    if (erasedStrokes) {
      parts.push(t("eraserInkCount", { count: erasedStrokes }));
    }
    if (erasedHighlights) {
      parts.push(t("eraserHighlightCount", { count: erasedHighlights }));
    }
    showHint(
      t("eraserCompleted", { items: parts.join(t("eraserResultSeparator")) }),
      2500
    );
  } catch (err) {
    console.error("Stroke eraser failed", err);
    showHint(t("eraserFailed", { error: String(err?.message || err) }), 6000);
  } finally {
    if (!registered) {
      for (const editor of prepared) {
        try { editor.remove(); } catch (err) {
          console.warn("Failed to clean up unused replacement annotation", err);
        }
      }
    }
    eraserStrokeCommitBusy = false;
  }
}

let penHighlightInstalled = null;
function installPenHighlight(idoc) {
  if (penHighlightInstalled === idoc) return;
  penHighlightInstalled = idoc;
  let active = null;
  const win = idoc.defaultView;
  const caretFromPoint = (x, y) => {
    if (idoc.caretPositionFromPoint) {
      const pos = idoc.caretPositionFromPoint(x, y);
      if (pos) return { node: pos.offsetNode, offset: pos.offset };
    }
    if (idoc.caretRangeFromPoint) {
      const r = idoc.caretRangeFromPoint(x, y);
      if (r) return { node: r.startContainer, offset: r.startOffset };
    }
    return null;
  };
  const isOverTextSpan = (x, y) => {
    const els = idoc.elementsFromPoint?.(x, y) || [];
    return els.some(el => el?.closest?.(".textLayer span, .textLayer br"));
  };
  idoc.addEventListener("pointerdown", (e) => {
    if (currentMode !== "HIGHLIGHT") return;
    if (e.pointerType !== "pen" && e.pointerType !== "touch") {
      if (active) active = null;
      return;
    }
    if (e.button !== 0) return;
    if (active && e.pointerId !== active.id) active = null;
    if (!isOverTextSpan(e.clientX, e.clientY)) return;
    const start = caretFromPoint(e.clientX, e.clientY);
    if (!start?.node) return;
    const inSpan = (node) => !!(node?.nodeType === 3 ? node.parentElement : node)?.closest?.(".textLayer span, .textLayer br");
    if (!inSpan(start.node)) return;
    active = { id: e.pointerId, start, captureTarget: e.target };
    try { (e.target?.setPointerCapture ? e.target : idoc.documentElement).setPointerCapture(e.pointerId); } catch {}
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
  idoc.addEventListener("pointermove", (e) => {
    if (!active || e.pointerId !== active.id) return;
    if (currentMode !== "HIGHLIGHT") { active = null; return; }
    const end = caretFromPoint(e.clientX, e.clientY);
    if (!end?.node) return;
    try {
      const r = idoc.createRange();
      r.setStart(active.start.node, active.start.offset);
      r.setEnd(end.node, end.offset);
      const sel = win.getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
    } catch {
      try {
        const r = idoc.createRange();
        r.setStart(end.node, end.offset);
        r.setEnd(active.start.node, active.start.offset);
        const sel = win.getSelection();
        sel.removeAllRanges();
        sel.addRange(r);
      } catch {}
    }
    e.preventDefault();
  }, true);
  const end = (e) => {
    if (!active || e.pointerId !== active.id) return;
    active = null;
    const sel = win.getSelection?.();
    if (sel && !sel.isCollapsed && currentMode === "HIGHLIGHT") {
      setTimeout(() => { try { idoc.dispatchEvent(new Event("selectionchange")); } catch {} }, 0);
    }
  };
  idoc.addEventListener("pointerup", end, true);
  idoc.addEventListener("pointercancel", end, true);
  idoc.addEventListener("lostpointercapture", (e) => { if (active && e.pointerId === active.id) active = null; }, true);
}

function installEraser(idoc) {
  if (eraserDocument === idoc) return;


  eraserDocument = idoc;
  const cleanups = [];
  const listen = (target, type, fn, options) => {
    if (!target?.addEventListener) return;
    target.addEventListener(type, fn, options);
    cleanups.push(() => target.removeEventListener(type, fn, options));
  };


  eraserCursor = idoc.createElement("div");
  eraserCursor.id = "customEraserCursor";
  eraserCursor.hidden = true;
  eraserCursor.dataset.count = "0";


  idoc.body.appendChild(eraserCursor);

  drawCursor = idoc.createElement("div");
  drawCursor.id = "customDrawCursor";
  drawCursor.hidden = true;
  idoc.body.appendChild(drawCursor);
  syncDrawCursorMode(idoc);


  const consume = (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };


  listen(idoc, "pointerdown", (event) => {
    if (
      !eraserEnabled ||
      eraserStrokeCommitBusy ||
      event.button !== 0 ||
      eraserSession ||
      !event.target.closest?.("#viewerContainer .page")
    ) {
      return;
    }


    consume(event);


    const capture = idoc.getElementById("viewerContainer");
    const manager = eraserManager();


    manager.unselectAll();


  eraserSession = {
    pointerId: event.pointerId,
    capture,
    candidates: collectEraserCandidates(),
    hits: new Map(),
    last: [event.clientX, event.clientY],
  };


    capture.setPointerCapture(event.pointerId);


    sampleEraserAt(event.clientX, event.clientY);
    updateEraserCursor(event.clientX, event.clientY);
  }, true);


  listen(idoc, "pointermove", (event) => {
    if (eraserEnabled) {
      if (eraserSession) {
        if (event.pointerId !== eraserSession.pointerId) return;


        consume(event);
        sampleEraserMove(event.clientX, event.clientY);
        return;
      }


      if (event.target.closest?.("#viewerContainer")) {
        updateEraserCursor(event.clientX, event.clientY);
      } else {
        eraserCursor.hidden = true;
      }
      return;
    }

    if (isDrawCursorActive()) {
      if (event.target.closest?.("#viewerContainer .page, #viewerContainer")) {
        updateDrawCursor(event.clientX, event.clientY);
      } else if (drawCursor) {
        drawCursor.hidden = true;
      }
    } else if (drawCursor) {
      drawCursor.hidden = true;
    }
  }, true);


  listen(idoc, "pointerup", (event) => {
    if (
      !eraserSession ||
      event.pointerId !== eraserSession.pointerId
    ) {
      return;
    }


    consume(event);


    sampleEraserMove(event.clientX, event.clientY);
    finishEraserGesture();
  }, true);


  listen(idoc, "pointercancel", (event) => {
    if (event.pointerId === eraserSession?.pointerId) {
      cancelEraserGesture();
    }
  }, true);


  listen(idoc, "lostpointercapture", (event) => {
    if (event.pointerId === eraserSession?.pointerId) {
      cancelEraserGesture();
    }
  }, true);


  // 捲動／縮放會令目前快取嘅畫面座標改變。
  // 中斷未提交嘅擦除，下一次落筆重新量度。
  listen(idoc, "wheel", cancelEraserGesture, {
    capture: true,
    passive: true,
  });


  listen(idoc, "scroll", cancelEraserGesture, true);


  listen(idoc.defaultView, "blur", () => {
    cancelEraserGesture();
    if (eraserCursor) eraserCursor.hidden = true;
  });


  listen(idoc, "keydown", (event) => {
    if (!eraserEnabled || event.key !== "Escape") return;


    consume(event);
    stopEraser();
    layout();
  }, true);

  const destroy = () => {
    try { cancelEraserGesture(); } catch {}
    for (const cleanup of cleanups.splice(0).reverse()) {
      try { cleanup(); } catch {}
    }
    if (eraserCursor?.ownerDocument === idoc) eraserCursor.remove();
    if (drawCursor?.ownerDocument === idoc) drawCursor.remove();
    if (eraserDocument === idoc) eraserDocument = null;
    if (eraserCursor?.ownerDocument !== idoc) {
      // keep external references untouched
    } else {
      eraserCursor = null;
    }
    if (drawCursor?.ownerDocument !== idoc) {
      // keep external references untouched
    } else {
      drawCursor = null;
    }
    if (idoc.__pdfEraser?.destroy === destroy) delete idoc.__pdfEraser;
  };
  idoc.__pdfEraser = { destroy };
}


let appSettingsWindow = null;


function openAppSettings() {
  if (!appSettingsWindow) {
    appSettingsWindow = createAppSettings({
      getFrame: () => frame,


      beforeOpen: () => {
        strokeScale?.flush();


        if (highlightNotes?.close() === false) {
          return false;
        }


        closeToolPropertyPanel();
        closeBrushPalette();
        closeMenu();


        return true;
      },


      onSidebarChanged: () => {
        kickSidebar();
        layout();
      },
    });
  }


  colorModeController.mount();
  buttonGlassController.mount();
  powerSavingController.mount();
  animationController.mount();
  languageSettingsController.mount();
  fontSizeController.mount();


  return appSettingsWindow.open();
}

function hasUnsavedEdits() {
  return !isDefaultDoc && dirty === true && !!app()?.pdfDocument;
}

function showUnsavedChangesDialog() {
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.style.cssText = "position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;padding:16px;";

    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.style.cssText = "min-width:min(420px,100%);max-width:520px;background:var(--app-ui-panel,#fff);color:var(--app-ui-text,#111);border:1px solid var(--app-ui-border,#cbd5e1);border-radius:10px;box-shadow:0 12px 32px rgba(0,0,0,.2);padding:16px;font:14px/1.5 system-ui,sans-serif;";

    const title = document.createElement("div");
    title.style.cssText = "font-weight:600;font-size:16px;margin-bottom:8px;";
    title.textContent = t("unsavedChangesTitle");

    const message = document.createElement("p");
    message.style.cssText = "margin:0 0 16px 0;white-space:pre-wrap;";
    message.textContent = t("unsavedChangesMessage");

    const actions = document.createElement("div");
    actions.style.cssText = "display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;";

    const makeBtn = (label, variant) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = label;
      btn.style.cssText = "padding:8px 12px;border-radius:8px;border:1px solid var(--app-ui-border,#cbd5e1);background:var(--app-ui-field,#fff);color:inherit;cursor:pointer;font:inherit;";
      if (variant === "primary") {
        btn.style.background = "var(--app-ui-accent,#2563eb)";
        btn.style.color = "#fff";
        btn.style.borderColor = "var(--app-ui-accent,#2563eb)";
      }
      return btn;
    };

    const saveBtn = makeBtn(t("save"), "primary");
    const dontSaveBtn = makeBtn(t("dontSave"));
    const cancelBtn = makeBtn(t("cancel"));

    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      document.removeEventListener("keydown", onKeyDown, true);
      overlay.remove();
      resolve(result);
    };

    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        finish("cancel");
      }
    };

    saveBtn.addEventListener("click", () => finish("save"));
    dontSaveBtn.addEventListener("click", () => finish("dont-save"));
    cancelBtn.addEventListener("click", () => finish("cancel"));
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) finish("cancel");
    });
    document.addEventListener("keydown", onKeyDown, true);

    actions.append(saveBtn, dontSaveBtn, cancelBtn);
    dialog.append(title, message, actions);
    overlay.append(dialog);
    document.body.append(overlay);
    saveBtn.focus();
  });
}

function suppressPdfjsBeforeUnloadPrompt() {
  try {
    const pdfApp = frame?.contentWindow?.PDFViewerApplication;
    if (pdfApp && typeof pdfApp._hasChanges === "function") {
      pdfApp._hasChanges = () => false;
    }
  } catch {}
}

async function leaveToHome() {
  const isSecondaryWindow = !!globalThis.__pdfMultiWindowInstalled?.isSecondary;
  const navigateHome = async () => {
    if (isSecondaryWindow) {
      try {
        const requested = await globalThis.__pdfMultiWindowInstalled?.requestLeaveHomeFromMain?.();
        if (requested) return;
      } catch {}
      // Main window is already closed/unreachable: return this subwindow to home page.
      try { if (isFs) { await win.setFullscreen(false); isFs = false; } } catch {}
      suppressPdfjsBeforeUnloadPrompt();
      try { await win?.setTitle?.("Phyllida"); } catch {}
      window.location.href = "home.html";
      return;
    }

    let openInNewWindowSetting = false;
    try { openInNewWindowSetting = localStorage.getItem("pdfOpenInNewWindow.v1") === "true"; } catch {}
    let homePageOpen = false;
    try { homePageOpen = !!localStorage.getItem("pdfHomePageOpen.v1"); } catch {}
    const currentLabel = String(win?.label || window.__TAURI__?.webviewWindow?.getCurrentWebviewWindow?.()?.label || "");
    const isFileViewerWindow = currentLabel.startsWith("file-viewer-");
    console.info("[leaveToHome] openInNewWindow", { openInNewWindowSetting, homePageOpen, currentLabel, isFileViewerWindow });
    if (openInNewWindowSetting && homePageOpen && isFileViewerWindow) {
      try { await globalThis.__pdfMultiWindowInstalled?.closeSecondaryWindow?.(); } catch {}
      try { if (isFs) { await win.setFullscreen(false); isFs = false; } } catch {}
      suppressPdfjsBeforeUnloadPrompt();
      try {
        const mainWin = await window.__TAURI__?.webviewWindow?.getByLabel?.("main");
        if (mainWin?.setFocus) await mainWin.setFocus();
      } catch {}
      try {
        await win.close();
        return;
      } catch (err) {
        console.error("Failed to close file viewer window via win.close()", err);
      }
      try {
        const cur = window.__TAURI__?.webviewWindow?.getCurrentWebviewWindow?.();
        if (cur?.close) { await cur.close(); return; }
      } catch (err) {
        console.error("Failed to close file viewer window via getCurrentWebviewWindow().close()", err);
      }
      try { window.close(); return; } catch (err) {
        console.error("Failed to close file viewer window via window.close()", err);
      }
      window.location.href = "home.html";
      return;
    }

    try { await globalThis.__pdfMultiWindowInstalled?.closeSecondaryWindow?.(); } catch {}
    try { if (isFs) { await win.setFullscreen(false); isFs = false; } } catch {}
    suppressPdfjsBeforeUnloadPrompt();
    try { await win?.setTitle?.("Phyllida"); } catch {}
    window.location.href = "home.html";
  };

  if (!hasUnsavedEdits()) {
    await navigateHome();
    return;
  }
  const choice = await showUnsavedChangesDialog();
  if (choice === "save") {
    try {
      const saved = await savePdf(false);
      if (saved) await navigateHome();
    } catch (err) {
      console.error(err);
      showHint(String(err?.message || err || t("operationBusy")), 3000);
    }
    return;
  }
  if (choice === "dont-save") {
    await navigateHome();
  }
}

const fileQuickSwitchPreviewCache = new Map();
let fileQuickSwitchPdfjsLibPromise = null;
const FILE_QUICK_SWITCH_APP_ICON_SRC = new URL("./app-icon.png", location.href).href;
function isFileQuickSwitchPowerSavingEnabled() {
  if (document.documentElement.getAttribute("data-power-saving") === "on") return true;
  try { return localStorage.getItem("pdfAppPowerSaving.v1") === "true"; } catch { return false; }
}
function applyFileQuickSwitchAppIcon(img) {
  if (!img) return;
  img.classList.add("app-icon-preview");
  if (img.src !== FILE_QUICK_SWITCH_APP_ICON_SRC) img.src = FILE_QUICK_SWITCH_APP_ICON_SRC;
}
async function getFileQuickSwitchPdfjsLib() {
  if (!fileQuickSwitchPdfjsLibPromise) {
    fileQuickSwitchPdfjsLibPromise = import("./pdfjs/build/pdf.mjs").catch((err) => {
      fileQuickSwitchPdfjsLibPromise = null;
      throw err;
    });
  }
  return fileQuickSwitchPdfjsLibPromise;
}
function fileQuickSwitchBasename(path) {
  const s = String(path || "");
  const i = Math.max(s.lastIndexOf("/"), s.lastIndexOf("\\"));
  return i >= 0 ? s.slice(i + 1) : s;
}
function fileQuickSwitchDirname(path) {
  const s = String(path || "");
  const i = Math.max(s.lastIndexOf("/"), s.lastIndexOf("\\"));
  return i >= 0 ? s.slice(0, i) : "";
}
function fileQuickSwitchJoin(dir, name) {
  const sep = dir.includes("\\") ? "\\" : "/";
  return dir.endsWith("\\") || dir.endsWith("/") ? dir + name : dir + sep + name;
}
function fileQuickSwitchNormalizePath(path) {
  return String(path || "").replace(/[\\/]+/g, "\\").toLowerCase();
}
function fileQuickSwitchStatTimeMs(stat, key) {
  const raw = stat && typeof stat === "object" ? stat[key] : null;
  if (raw instanceof Date) return raw.getTime();
  const n = Number(raw);
  if (Number.isFinite(n) && n > 0) return n < 1e12 ? n * 1000 : n;
  const d = raw ? new Date(raw).getTime() : NaN;
  return Number.isFinite(d) ? d : 0;
}
async function fileQuickSwitchSort(paths, sortMode) {
  const files = Array.isArray(paths) ? [...paths] : [];
  const mode = sortMode || "name-asc";
  if (mode === "manual") return files;
  const byName = (a, b) => {
    const an = fileQuickSwitchBasename(a).toLocaleLowerCase();
    const bn = fileQuickSwitchBasename(b).toLocaleLowerCase();
    const cmp = an.localeCompare(bn, undefined, { numeric: true, sensitivity: "base" });
    return cmp || a.localeCompare(b);
  };
  if (mode === "name-asc") return files.sort(byName);
  if (mode === "name-desc") return files.sort((a, b) => -byName(a, b));
  const needStat = mode.startsWith("modified") || mode.startsWith("created");
  if (!needStat) return files.sort(byName);
  const statFn = window.__TAURI__?.fs?.stat;
  if (typeof statFn !== "function") return files.sort(byName);
  const stats = new Map();
  await Promise.all(files.map(async (p) => {
    try { stats.set(p, await statFn(p)); } catch { stats.set(p, null); }
  }));
  const dateKey = mode.startsWith("created") ? "birthtime" : "mtime";
  const dir = mode.endsWith("asc") ? 1 : -1;
  return files.sort((a, b) => {
    const at = fileQuickSwitchStatTimeMs(stats.get(a), dateKey);
    const bt = fileQuickSwitchStatTimeMs(stats.get(b), dateKey);
    if (at !== bt) return (at - bt) * dir;
    return byName(a, b);
  });
}
async function getFileQuickSwitchSiblings(currentFilePath) {
  const dir = fileQuickSwitchDirname(currentFilePath);
  if (!dir) return [];
  let favoriteFolder = null;
  try {
    const raw = localStorage.getItem("pdfFavoriteFolders.v1");
    const folders = raw ? JSON.parse(raw) : [];
    if (Array.isArray(folders)) {
      const target = fileQuickSwitchNormalizePath(currentFilePath);
      favoriteFolder = folders.find((f) => Array.isArray(f?.files) && f.files.some((p) => fileQuickSwitchNormalizePath(p) === target)) || null;
    }
  } catch {}

  let files = [];
  if (favoriteFolder) {
    const sameDirFiles = (Array.isArray(favoriteFolder.files) ? favoriteFolder.files : [])
      .filter((p) => typeof p === "string" && p && fileQuickSwitchNormalizePath(fileQuickSwitchDirname(p)) === fileQuickSwitchNormalizePath(dir));
    files = await fileQuickSwitchSort(sameDirFiles, favoriteFolder.sortMode || "name-asc");
  }

  if (!files.length) {
    const readDir = window.__TAURI__?.fs?.readDir;
    if (typeof readDir === "function") {
      try {
        const entries = await readDir(dir);
        files = (Array.isArray(entries) ? entries : [])
          .filter((e) => e && e.name && !e.isDirectory && /\.pdf$/i.test(e.name))
          .map((e) => fileQuickSwitchJoin(dir, e.name))
          .sort((a, b) => fileQuickSwitchBasename(a).localeCompare(fileQuickSwitchBasename(b), undefined, { numeric: true, sensitivity: "base" }) || a.localeCompare(b));
      } catch {}
    }
  }

  const target = fileQuickSwitchNormalizePath(currentFilePath);
  const hasCurrent = files.some((p) => fileQuickSwitchNormalizePath(p) === target);
  if (!hasCurrent && /\.pdf$/i.test(currentFilePath)) files.push(currentFilePath);
  const dedup = [];
  const seen = new Set();
  for (const p of files) {
    const k = fileQuickSwitchNormalizePath(p);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    dedup.push(p);
  }
  return dedup;
}
async function renderFileQuickSwitchPreview(path, img) {
  if (!img || !path) return;
  if (isFileQuickSwitchPowerSavingEnabled()) {
    applyFileQuickSwitchAppIcon(img);
    return;
  }
  const key = path;
  if (!fileQuickSwitchPreviewCache.has(key)) {
    fileQuickSwitchPreviewCache.set(key, (async () => {
      try {
        const lib = await getFileQuickSwitchPdfjsLib();
        const bytes = await window.__TAURI__.fs.readFile(path);
        const task = lib.getDocument({ data: bytes });
        try {
          const pdf = await task.promise;
          const page = await pdf.getPage(1);
          const viewport = page.getViewport({ scale: 0.2 });
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.floor(viewport.width));
          canvas.height = Math.max(1, Math.floor(viewport.height));
          const ctx = canvas.getContext("2d");
          await page.render({ canvasContext: ctx, viewport }).promise;
          return canvas.toDataURL("image/png");
        } finally {
          try { await task.destroy(); } catch {}
        }
      } catch {
        return null;
      }
    })());
  }
  const dataUrl = await fileQuickSwitchPreviewCache.get(key);
  if (!img.isConnected) return;
  if (dataUrl) {
    img.classList.remove("app-icon-preview");
    img.src = dataUrl;
  } else {
    applyFileQuickSwitchAppIcon(img);
  }
}
async function renderFileQuickSwitch(panel) {
  let enabled = true;
  try { enabled = localStorage.getItem("pdfFileShortcut.v1") !== "false"; } catch {}
  if (!enabled) return;
  const container = document.createElement("div");
  container.className = "file-quick-switch";
  const title = document.createElement("div");
  title.className = "file-quick-switch-title";
  title.textContent = t("quickSwitchFiles", null) || "File shortcut";
  container.appendChild(title);
  const list = document.createElement("div");
  list.className = "file-quick-switch-list";
  container.appendChild(list);
  panel.appendChild(container);

  const current = typeof currentPath === "string" ? currentPath : "";
  if (!current) {
    const empty = document.createElement("div");
    empty.className = "file-quick-switch-empty";
    empty.textContent = t("quickSwitchNoFile", null) || "Open a file to switch.";
    list.appendChild(empty);
    return;
  }

  const siblings = await getFileQuickSwitchSiblings(current);
  if (!panel.isConnected || panel.dataset.category !== String(openCat)) return;
  const currentNorm = fileQuickSwitchNormalizePath(current);
  const idx = siblings.findIndex((p) => fileQuickSwitchNormalizePath(p) === currentNorm);
  if (idx < 0) {
    const empty = document.createElement("div");
    empty.className = "file-quick-switch-empty";
    empty.textContent = t("quickSwitchNoSiblings", null) || "No other files in this folder.";
    list.appendChild(empty);
    return;
  }
  const items = [siblings[idx - 1], siblings[idx + 1]].filter((p) => typeof p === "string" && p);
  if (!items.length) {
    const empty = document.createElement("div");
    empty.className = "file-quick-switch-empty";
    empty.textContent = t("quickSwitchNoSiblings", null) || "No other files in this folder.";
    list.appendChild(empty);
    return;
  }
  list.replaceChildren();
  for (const filePath of items) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "file-quick-switch-item";
    const img = document.createElement("img");
    img.className = "file-quick-switch-preview";
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    const name = document.createElement("div");
    name.className = "file-quick-switch-name";
    name.textContent = fileQuickSwitchBasename(filePath);
    name.title = filePath;
    btn.append(img, name);
    btn.onclick = safe(async (e) => {
      e.stopPropagation();
      if (btn.disabled || busy) return;
      let openInNewWindow = false;
      try { openInNewWindow = localStorage.getItem("pdfOpenInNewWindow.v1") === "true"; } catch {}
      if (openInNewWindow) {
        addRecentFile(filePath);
        const opened = await openInNewViewerWindow(filePath);
        if (!opened) {
          showHint(t("genericError", { error: "new window" }), 3000);
        }
      } else {
        const mw = globalThis.__pdfMultiWindowInstalled;
        if (mw?.isSecondary && mw?.isActive?.()) {
          const requested = await mw.requestOpenFileOnMain?.(filePath);
          if (!requested) await openPdfFromPath(filePath);
        } else {
          await openPdfFromPath(filePath);
        }
        try {
          const baseName = String(filePath).split(/[\\/]/).pop() || "Phyllida";
          const suffix = win?.label === "secondary-viewer" ? ` (${t("secondaryWindowSuffix")})` : "";
          await win?.setTitle?.(`${baseName} - Phyllida${suffix}`);
        } catch {}
      }
      panel.dataset.category = "";
      renderPanel();
    });
    list.appendChild(btn);
    renderFileQuickSwitchPreview(filePath, img).catch(() => {});
  }
}

const CATS = [
  { icon: "\uE838", label: "檔案", grouped: true, renderExtra: (panel) => { renderFileQuickSwitch(panel).catch(console.error); }, items: [
    { icon: "\uE838", label: "開啟", fn: openPdf },
    { icon: "\uE8A7", label: "Open in new window", fn: openPdfInNewWindow },
    { icon: "\uE74E", label: "儲存", fn: () => savePdf(false) },
    { icon: "\uE792", label: "另存新檔", fn: () => savePdf(true) },
    { icon: "\uE749", label: "列印", fn: printPdf },
  ]},
  {
    icon: "\uE70F", label: "編輯模式", direct: true,
    fn: toggleEdit,
    isOn: () => editing,
    dynLabel: () => (editing ? "退出編輯模式" : "進入編輯模式"),
    items: [],
  },
  {
    icon: "\uE8A3", label: "檢視工具", direct: true,
    fn: () => {
      if (zooming) {
        closeViewTools();
      } else {
        zooming = true;
        dockPriority = "zoom";
        layout();
        applyQuickFlip();
        scheduleMultiWindowUiState(0);
        scheduleSaveViewerFileState();
      }
    },
    isOn: () => zooming,
    dynLabel: () => (zooming ? "關閉檢視工具" : "檢視工具"),
    items: [],
  },
  {
    icon: "\uE713",
    label: "設定",
    direct: true,
    fn: () => {
      try { openAppSettings(); } catch (err) { console.error(err); showHint(String(err?.message || err), 3000); }
    },
    items: [],
  },
  {
    icon: "\uE711",
    label: "返回首頁",
    direct: true,
    danger: true,
    fn: () => {
      leaveToHome().catch((err) => console.error(err));
    },
    items: [],
  },
];



function toolOpacityCapability(key) {
  const settings = toolSettings[key];
  const types = frame.contentWindow.pdfjsLib?.AnnotationEditorParamsType;
  const type = settings?.opacityParam && types?.[settings.opacityParam];
  if (type === undefined || type === false || !settings?.opacityParam) return null;


  const nativeId = key === "INK" ? "editorInkOpacity" : "editorFreeTextOpacity";
  const nativeInput = frame.contentDocument?.getElementById(nativeId);
  if (nativeInput?.tagName === "INPUT" && nativeInput.type === "range") {
    return { scale: Number(nativeInput.max) > 1 ? 100 : 1 };
  }


  // Enum presence alone does not establish that an editor implements a parameter.
  const viewer = app()?.pdfViewer;
  const manager = viewer?._layerProperties?.annotationEditorUIManager;
  if (!manager) return null;
  const mode = frame.contentWindow.pdfjsLib?.AnnotationEditorType?.[key];
  for (let pageIndex = 0; pageIndex < viewer.pagesCount; pageIndex++) {
    for (const editor of manager.getEditors(pageIndex)) {
      if (editor.mode !== mode) continue;
      const defaults = editor.constructor.defaultPropertiesToUpdate || [];
      const current = editor.propertiesToUpdate || [];
      const entry = [...defaults, ...current].find(([param]) => param === type);
      if (entry && Number.isFinite(entry[1])) {
        return { scale: entry[1] > 1 ? 100 : 1 };
      }
    }
  }
  return null;
}


function positionSettingsPopup(element, anchor) {
  if (!element || !anchor?.isConnected) return;
  const a = anchor.getBoundingClientRect();
  const width = element.offsetWidth;
  const height = element.offsetHeight;
  const margin = 8;
  const gap = 12;
  const rightSpace = innerWidth - a.right - margin;
  const leftSpace = a.left - margin;
  let x = rightSpace >= width + gap ? a.right + gap
    : leftSpace >= width + gap ? a.left - gap - width
    : Math.max(margin, (innerWidth - width) / 2);
  let y = a.top + a.height / 2 - height / 2;
  x = Math.max(margin, Math.min(innerWidth - width - margin, x));
  y = Math.max(margin, Math.min(innerHeight - height - margin, y));
  element.style.left = Math.round(x) + "px";
  element.style.top = Math.round(y) + "px";
}


function animateSettingsPopup(element, anchor, opening, positioner) {
  let state = settingsPopupStates.get(element);
  if (!state) {
    state = { animation: null, frame: 0, open: false, vector: [0, 0] };
    settingsPopupStates.set(element, state);
  }
  let firstFrame = null;
  if (!opening && !element.hidden) {
    const current = getComputedStyle(element);
    firstFrame = { opacity: current.opacity, transform: current.transform };
  }


  state.animation?.cancel();
  cancelAnimationFrame(state.frame);


  state.tracker?.destroy();
  state.tracker = null;


  state.open = opening;


  element.dataset.closing = opening ? "false" : "true";
  element.classList.toggle("settings-closing", !opening);


  if (opening) {
    element.hidden = false;
    positioner ? positioner() : positionSettingsPopup(element, anchor);
    const p = element.getBoundingClientRect();
    const a = anchor.getBoundingClientRect();
    const dx = a.left + a.width / 2 - p.left - p.width / 2;
    const dy = a.top + a.height / 2 - p.top - p.height / 2;
    const distance = Math.hypot(dx, dy) || 1;
    const travel = Math.min(24, distance);
    state.vector = [dx / distance * travel, dy / distance * travel];
  }


  const collapsed = {
    opacity: 0,
    transform: `translate(${state.vector[0]}px, ${state.vector[1]}px) scale(.94)`,
  };
  const expanded = { opacity: 1, transform: "translate(0, 0) scale(1)" };
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;


  if (reduced) {
    element.hidden = !opening;
    element.classList.remove("settings-closing");
    element.dataset.closing = "false";
  } else {
    const animation = element.animate(
      opening ? [collapsed, expanded] : [firstFrame || expanded, collapsed],
      { duration: 220, easing: "cubic-bezier(.2,.8,.2,1)", fill: "both" }
    );
    state.animation = animation;
    animation.onfinish = () => {
      if (state.animation !== animation) return;
      if (!state.open) element.hidden = true;
      animation.cancel();
      state.animation = null;
      element.classList.remove("settings-closing");
      element.dataset.closing = "false";
    };
  }


  if (opening) {
    state.tracker = trackSettingsPopup({
      element,
      anchor,


      isActive: () =>
        state.open &&
        !element.hidden &&
        element.dataset.closing !== "true",


      update: () => {
        if (!editing) {
          if (element === brushPalette) {
            closeBrushPalette();
          } else {
            closeToolPropertyPanel();
          }


          return;
        }


        if (positioner) {
          positioner();
        } else {
          positionSettingsPopup(element, anchor);
        }
      },


      onInvalid: () => {
        if (element === brushPalette) {
          closeBrushPalette();
        } else {
          closeToolPropertyPanel();
        }
      },
    });
  }
}


function closeToolPropertyPanel() {
  if (!toolPropertyUI?.kind) return;
  const ui = toolPropertyUI;
  const anchor = ui.anchor;
  ui.kind = null;
  ui.anchor = null;
  if (anchor) {
    anchor.classList.remove("active");
    anchor.setAttribute("aria-expanded", "false");
  }
  animateSettingsPopup(ui.element, anchor, false);
}


function toolSizeTitleKey(key) {
  if (key === "FREETEXT") return "fontSizeTitle";
  if (key === "ERASER") return "eraserDiameter";


  return "strokeThickness";
}


function refreshToolPropertyPanel() {
  const ui = toolPropertyUI;
  const settings = selectedToolSettings();


  if (!ui) return;


  ui.element
    .querySelector(".tool-property-close")
    ?.setAttribute("aria-label", t("closeToolSettings"));


  if (!ui.kind || !settings) return;


  const key = selectedToolKey();


  if (ui.kind === "size") {
    ui.title.textContent = t(toolSizeTitleKey(key));


    ui.slider.min = String(settings.min);
    ui.slider.max = String(settings.max);
    ui.slider.step = String(settings.step);
    ui.slider.value = String(settings.size);
    ui.value.textContent = String(settings.size);


    const helpKey = key === "HIGHLIGHT"
      ? "highlightSizeHelp"
      : key === "ERASER"
        ? "eraserSizeHelp"
        : "independentSizeHelp";


    ui.note.textContent = t(helpKey);
  } else {
    const transparency = Math.round(
      (1 - (settings.opacity ?? 1)) * 100
    );


    ui.title.textContent = t("opacity");
    ui.slider.min = "0";
    ui.slider.max = "100";
    ui.slider.step = "1";
    ui.slider.value = String(transparency);
    ui.value.textContent = transparency + "%";
    ui.note.textContent = t("transparencyHelp");
  }


  ui.slider.setAttribute("aria-label", ui.title.textContent);
  ui.slider.setAttribute("aria-valuetext", ui.value.textContent);
}


function toggleToolPropertyPanel(kind) {
  const settings = selectedToolSettings();
  if (!settings || (kind === "opacity" && !toolOpacityCapability(selectedToolKey()))) return;
  if (toolPropertyUI?.kind === kind) {
    closeToolPropertyPanel();
    return;
  }
  closeBrushPalette();
  closeToolPropertyPanel();
  const button = TOOLS.find((t) => t.settingKind === kind)?.el;
  if (!toolPropertyUI || !button || button.disabled) return;
  toolPropertyUI.kind = kind;
  toolPropertyUI.anchor = button;
  button.classList.add("active");
  button.setAttribute("aria-expanded", "true");
  hideHint();
  refreshToolPropertyPanel();
  animateSettingsPopup(toolPropertyUI.element, button, true);
}


function initToolPropertyUI() {
  const element = document.createElement("div");
  element.id = "tool-property-panel";
  element.hidden = true;
  element.setAttribute("role", "dialog");
  element.setAttribute("aria-labelledby", "tool-property-title");
  element.innerHTML = `
    <div class="tool-property-heading">
      <span id="tool-property-title">${t("toolSettingsTitle")}</span>
      <button type="button" class="tool-property-close" aria-label="${t("closeToolSettings")}">×</button>
    </div>
    <div class="tool-property-row">
      <input id="tool-property-slider" type="range" min="1" max="30" value="4" />
      <output id="tool-property-value" for="tool-property-slider">4</output>
    </div>
    <div class="tool-property-note"></div>`;
  document.body.appendChild(element);
  toolPropertyUI = {
    element, kind: null, anchor: null,
    title: element.querySelector("#tool-property-title"),
    slider: element.querySelector("input"),
    value: element.querySelector("output"),
    note: element.querySelector(".tool-property-note"),
  };
  element.addEventListener("click", (event) => event.stopPropagation());
  element.addEventListener("keydown", (event) => {
    event.stopPropagation();
    if (event.key === "Escape") {
      const anchor = toolPropertyUI.anchor;
      closeToolPropertyPanel();
      anchor?.focus();
    }
  });
  element.querySelector("button").onclick = () => {
    const anchor = toolPropertyUI.anchor;
    closeToolPropertyPanel();
    anchor?.focus();
  };
  toolPropertyUI.slider.addEventListener("input", safe(() => {
    const settings = selectedToolSettings();
    if (!settings) return;
    if (toolPropertyUI.kind === "size") {
      setSelectedToolSize(toolPropertyUI.slider.value);
    } else if (toolPropertyUI.kind === "opacity") {
      const capability = toolOpacityCapability(selectedToolKey());
      if (!capability) return;
      const transparency = Math.max(0, Math.min(100, Number(toolPropertyUI.slider.value)));
      settings.opacity = 1 - transparency / 100;
      setInk(settings.opacityParam, settings.opacity * capability.scale);
      syncToolControls();
      scheduleMultiWindowUiState(0);
    }
  }));
  document.addEventListener("pointerdown", (event) => {
    if (!toolPropertyUI.kind) return;
    if (element.contains(event.target) || toolPropertyUI.anchor?.contains(event.target)) return;
    closeToolPropertyPanel();
  }, true);
  const colorButton = TOOLS.find((t) => t.colorPicker)?.el;
  colorButton?.classList.add("tool-setting-color");
}


function finishStrokeBeforeColorChange() {
  const viewer = pv();
  const manager =
    viewer?._layerProperties?.annotationEditorUIManager;


  if (!manager) {
    throw new Error(t("editorNotReady"));
  }


  // 先以原有顏色完成目前繪圖 session。
  // 未有繪圖 session 嘅頁面會直接返回。
  for (
    let pageIndex = 0;
    pageIndex < viewer.pagesCount;
    pageIndex++
  ) {
    manager.getLayer(pageIndex)?.endDrawingSession();
  }


  // 完成目前 editor，避免顏色被套用到現有內容。
  manager.getActive()?.commitOrRemove();
  manager.setActiveEditor(null);
  manager.unselectAll();


  // 如果仍然有選取，寧願取消換色，唔修改舊筆跡。
  if (manager.hasSelection) {
    throw new Error(
      t("colorSelectionBlocked")
    );
  }
}


function applyToolColor(toolKey, color) {
  const param = toolSettings[toolKey]?.colorParam;
  if (!param) return;


  const types =
    frame.contentWindow.pdfjsLib
      ?.AnnotationEditorParamsType;


  if (types?.[param] === undefined) {
    throw new Error(
      t("colorParameterMissing", { param })
    );
  }


  // 必須喺發送新顏色之前完成。
  finishStrokeBeforeColorChange();


  // 呢刻冇舊 editor 被選取，
  // 亦冇未完成嘅繪圖 session。
  setInk(param, color);
}


function applySelectedToolSettings() {
  const key = selectedToolKey();
  const settings = selectedToolSettings();
  if (!settings) return;
  if (key === "ERASER") {
    eraserSize = settings.size;
    return;
  }
  const types = frame.contentWindow.pdfjsLib?.AnnotationEditorParamsType;
  if (!types) return;
  if (settings.sizeParam && types[settings.sizeParam] !== undefined) {
    setInk(settings.sizeParam, settings.size);
  }
  if (settings.colorParam) applyToolColor(key, settings.color);
  const capability = toolOpacityCapability(key);
  if (capability) {
    setInk(settings.opacityParam, (settings.opacity ?? 1) * capability.scale);
  }
}


function syncToolControls() {
  const key = selectedToolKey();
  const settings = selectedToolSettings();
  if (lastSettingsToolKey !== key) {
    closeToolPropertyPanel();
    closeBrushPalette();
    lastSettingsToolKey = key;
  }
  const colorButton = TOOLS.find((t) => t.colorPicker)?.el;
  const sizeButton = TOOLS.find((t) => t.settingKind === "size")?.el;
  const opacityButton = TOOLS.find((t) => t.settingKind === "opacity")?.el;
  const available = {
    color: !!settings?.colorParam,
    size: !!settings,
    opacity: !!toolOpacityCapability(key),
  };
  for (const [kind, button] of [
    ["color", colorButton], ["size", sizeButton], ["opacity", opacityButton],
  ]) {
    if (!button) continue;
    button.hidden = false;
    button.disabled = !available[kind];
    button.classList.toggle("disabled", button.disabled);
    button.setAttribute("aria-disabled", String(button.disabled));
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-controls", kind === "color" ? "brushpalette" : "tool-property-panel");
  }
  if (colorButton) {
    colorButton.style.setProperty("--selected-tool-color", settings?.color || "#888888");
  }
  if (!available.color) closeBrushPalette();
  if (settings?.colorParam) {
    colorInput.value = settings.color;
    if (!brushPalette.hidden) refreshPalette();
  }


  if (sizeButton) {
    sizeButton.setAttribute(
      "aria-label",
      settings
        ? t("toolSizeValue", {
            name: t(toolSizeTitleKey(key)),
            value: settings.size,
          })
        : t("chooseToolSize")
    );
  }


  if (opacityButton) {
    opacityButton.setAttribute(
      "aria-label",
      available.opacity
        ? t("transparencyValue", {
            value: Math.round(
              (1 - (settings.opacity ?? 1)) * 100
            ),
          })
        : t("opacityUnavailable")
    );
  }


  if (toolPropertyUI?.kind) {
    if (!available[toolPropertyUI.kind]) closeToolPropertyPanel();
    else refreshToolPropertyPanel();
  }
}


function setSelectedToolSize(value) {
  const key = selectedToolKey();
  const settings = selectedToolSettings();


  if (!settings) return;


  const size = Math.max(
    settings.min,
    Math.min(settings.max, Number(value))
  );


  if (!Number.isFinite(size)) return;


  settings.size = size;


  if (key === "ERASER") {
    eraserSize = size;


    if (eraserCursor) {
      eraserCursor.style.width = size + "px";
      eraserCursor.style.height = size + "px";
    }
  } else {
    setInk(settings.sizeParam, size);
  }


  syncToolControls();
  arrangeDocks();
  scheduleMultiWindowUiState(0);
}


const TOOLS = [
  {
    icon: "\uE7A7",
    label: "復原 (Undo)",
    fn: () => editAction("undo"),
    enabled: () => canUndo,
  },


  {
    icon: "\uE7A6",
    label: "重做 (Redo)",
    fn: () => editAction("redo"),
    enabled: () => canRedo,
  },


  {
    icon: "\uF271",
    label: "Select/Edit object",
    fn: toggleStrokeMove,
    active: () => strokeMoveEnabled,
  },


  {
    icon: "\uEE56",
    label: "手寫 (Draw)",
    fn: () => toggleMode("INK"),
    active: () => currentMode === "INK",
  },
  {
    icon: SVG(
      '<path d="M4 14 13 5a2 2 0 0 1 3 0l4 4a2 2 0 0 1 0 3l-7 7H9z"/>' +
      '<path d="m9 9 7 7M13 19h8"/>'
    ),
    label: "擦膠：整個標記",
    fn: toggleEraser,
    active: () => eraserEnabled,
  },
  { icon: "\uE8D2", label: "文字 (Text)", fn: () => toggleMode("FREETEXT"), active: () => currentMode === "FREETEXT" },
  { icon: "\uE7E6", label: "Highlight", fn: () => toggleMode("HIGHLIGHT"), active: () => currentMode === "HIGHLIGHT" },
  {
    icon: "\uE91B",
    label: "加入圖片",
    fn: addImage,
    active: () => currentMode === "STAMP",
  },
  {
    icon: "\uE790",
    label: "工具顏色",
    colorPicker: true,
    fn: toggleBrushPalette,
  },
  {
    icon: SVG('<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3" fill="white"/><circle cx="15" cy="17" r="3" fill="white"/>'),
    label: "工具大小",
    settingKind: "size",
    fn: () => toggleToolPropertyPanel("size"),
  },
  {
    icon: SVG('<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor" stroke="none"/>'),
    label: "透明度",
    settingKind: "opacity",
    fn: () => toggleToolPropertyPanel("opacity"),
  },
  { icon: "\uE711", label: "退出編輯模式", exit: true, fn: exitEdit },
];


const R = 72;
const rad = (d) => (d * Math.PI) / 180;


const ORBIT = 64, ORB_KEY = "orbitPos.v1";
let orbitPos = null, side = "right", drag = null, dragC = null, lastDragEnd = 0;
try {
  const p = JSON.parse(localStorage.getItem(ORB_KEY));
  if (p && isFinite(p.fy)) {
    orbitPos = {
      side: p.side || (p.fx > 0.5 ? "right" : "left"),
      fy: p.fy,
    };
  }
} catch { /* nothing was saved */ }


function orbitCenter() {
  const W = innerWidth, H = innerHeight;
  if (dragC) return dragC;
  const s = orbitPos ? orbitPos.side : "right";
  return {
    x: s === "right" ? W - 16 - ORBIT / 2 : 16 + sbWidth + ORBIT / 2,
    y: orbitPos ? orbitPos.fy * H : H - 150 - ORBIT / 2,
  };
}


function clampCenter(c) {
  const W = innerWidth, H = innerHeight, m = R + 23 + 8;
  return {
    x: Math.min(W - ORBIT / 2, Math.max(ORBIT / 2, c.x)),
    y: Math.max(m, Math.min(H - m, c.y)),
  };
}


function applyOrbit() {
  const W = innerWidth, H = innerHeight;
  const c = clampCenter(orbitCenter());
  side = dragC ? (c.x > W / 2 ? "right" : "left") : (orbitPos ? orbitPos.side : "right");


  orbit.style.left = c.x - ORBIT / 2 + "px";
  orbit.style.top = c.y - ORBIT / 2 + "px";
  orbit.style.right = "auto";
  orbit.style.bottom = "auto";
  orbit.style.setProperty("--dx", (side === "right" ? W - c.x : -c.x) + "px");


  const topEdge = c.y - R - 23;
  const bottomEdge = c.y + R + 23;
  if (topEdge > H - bottomEdge) {
    panel.style.top = "auto";
    panel.style.bottom = H - topEdge + 8 + "px";
    panel.style.maxHeight = Math.max(100, topEdge - 16) + "px";
  } else {
    panel.style.bottom = "auto";
    panel.style.top = bottomEdge + 8 + "px";
    panel.style.maxHeight = Math.max(100, H - bottomEdge - 16) + "px";
  }
  if (side === "right") {
    panel.style.left = "auto";
    panel.style.right = W - (c.x + ORBIT / 2) + "px";
  } else {
    panel.style.right = "auto";
    panel.style.left = c.x - ORBIT / 2 + "px";
  }
}
window.addEventListener("resize", () => { layout(); requestAnimationFrame(() => { applySpreadEdgeAlignment(); syncMultiWindowLastPageAlign(); syncFitHeightAlign(); }); });


function place(el, x, y, on) {
  el.style.transform = on ? `translate(${x}px,${y}px) scale(1)` : "translate(0,0) scale(0)";
  el.style.opacity = on ? 1 : 0;
  el.style.pointerEvents = on ? "auto" : "none";
}


let panelRevealAnimation = null;
let panelIsClosing = false;


function animatePanelReveal() {
  panelIsClosing = false;
  panel.classList.remove("closing");


  panelRevealAnimation?.cancel();
  panelRevealAnimation = null;


  if (
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    return;
  }


  const button = openCat !== null
    ? CATS[openCat]?.el
    : null;


  const p = panel.getBoundingClientRect();


  let fromX = 0;
  let fromY = 16;
  let originX = p.width / 2;
  let originY = p.height / 2;


  if (button) {
    const b = button.getBoundingClientRect();


    const buttonX = b.left + b.width / 2;
    const buttonY = b.top + b.height / 2;


    const panelX = p.left + p.width / 2;
    const panelY = p.top + p.height / 2;


    // 朝按鈕方向偏移少量，避免整張清單飛過畫面。
    const dx = buttonX - panelX;
    const dy = buttonY - panelY;
    const distance = Math.hypot(dx, dy);


    if (distance > 0) {
      const travel = Math.min(28, distance);


      fromX = dx / distance * travel;
      fromY = dy / distance * travel;
    }


    // 以最接近按鈕嘅位置作為縮放起點。
    originX = Math.max(0, Math.min(p.width, buttonX - p.left));
    originY = Math.max(0, Math.min(p.height, buttonY - p.top));
  }


  // 記住起點，關閉時沿同一路徑收回。
  panel.dataset.slideX = String(fromX);
  panel.dataset.slideY = String(fromY);
  panel.dataset.slideOrigin = `${originX}px ${originY}px`;


  panelRevealAnimation = panel.animate(
    [
      {
        opacity: 0,
        transform:
          `translate(${fromX}px, ${fromY}px) scale(.94)`,
        transformOrigin: `${originX}px ${originY}px`,
      },
      {
        opacity: 1,
        transform: "translate(0, 0) scale(1)",
        transformOrigin: `${originX}px ${originY}px`,
      },
    ],
    {
      duration: 220,
      easing: "cubic-bezier(.2, .8, .2, 1)",
    } 
  );
}


function animatePanelHide() {
  if (
    !panel.classList.contains("show") ||
    panelIsClosing
  ) {
    return;
  }


  const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;


  const current = getComputedStyle(panel);


  const startOpacity = current.opacity;
  const startTransform = current.transform;


  panelRevealAnimation?.cancel();
  panelRevealAnimation = null;


  if (reducedMotion) {
    panelIsClosing = false;
    panel.classList.remove("show", "closing");
    return;
  }


  panelIsClosing = true;
  panel.classList.add("closing");


  const toX = Number(panel.dataset.slideX || 0);
  const toY = Number(panel.dataset.slideY || 16);
  const origin = panel.dataset.slideOrigin || "center";


  const animation = panel.animate(
    [
      {
        opacity: startOpacity,
        transform: startTransform,
        transformOrigin: origin,
      },
      {
        opacity: 0,
        transform: `translate(${toX}px, ${toY}px) scale(.94)`,
        transformOrigin: origin,
      },
    ],
    {
      duration: 220,
      easing: "cubic-bezier(.2, .8, .2, 1)",
      fill: "forwards",
    }
  );


  panelRevealAnimation = animation;


  animation.onfinish = () => {
    // 如果期間已重新開啟，唔好關閉新面板。
    if (panelRevealAnimation !== animation) return;


    panel.classList.remove("show", "closing");
    panelIsClosing = false;


    // 保留動畫最後嘅透明狀態，避免完成時閃一下。
    // 下次展開時由 animatePanelReveal() 取消。
  };
}


function renderPanel() {
  if (!menuOpen || openCat === null || CATS[openCat].direct) {
    animatePanelHide();
    return;
  }
  const c = CATS[openCat];


  // 同一個子選單已經展開時，唔重建內容，避免動畫被重置。
  if (
    panel.classList.contains("show") &&
    panel.dataset.category === String(openCat)
  ) {
    return;
  }


  panel.dataset.category = String(openCat);
  panel.innerHTML = "";
  const itemsWrap = c.grouped ? document.createElement("div") : panel;
  if (c.grouped) {
    itemsWrap.className = "panel-group";
    const groupTitle = document.createElement("div");
    groupTitle.className = "panel-group-title";
    groupTitle.textContent = c.label;
    itemsWrap.appendChild(groupTitle);
    panel.appendChild(itemsWrap);
  } else {
    const title = document.createElement("div");
    title.className = "ptitle";
    title.textContent = c.label;
    panel.appendChild(title);
  }
  c.items.filter((it) => !it.show || it.show()).forEach((it) => {
    const b = document.createElement("button");


    b.type = "button";
    b.className = "row" + (it.danger ? " danger" : "");


    const icon = it.dynIcon ? it.dynIcon() : it.icon;
    const label = it.dynLabel ? it.dynLabel() : it.label;
    b.innerHTML = `<span class="ic${isGlyph(icon) ? " ico" : ""}">${icon}</span><span>${label}</span>`;
    b.onclick = safe(async (e) => {
      e.stopPropagation();


      if (busy || b.disabled) return;


      hideHint();


      try {
        await it.fn();
      } finally {
        refreshLayoutHistoryButtons();
        arrangeDocks();
      }
    });
    itemsWrap.appendChild(b);
  });
  if (typeof c.renderExtra === "function") {
    try { c.renderExtra(panel); } catch (err) { console.error(err); }
  }
  panel.classList.add("show");
  animatePanelReveal();
}


const docks = {};
let dockPriority = null;


function refreshModeButtonColors() {
  const modeButtons = [
    {
      fn: cycleSpread,


      // 不跨頁：藍；單數跨頁：綠；雙數跨頁：橙。
      state: spreadMode,
    },
    {
      fn: cycleFit,


      // 符合寬度：藍；符合整頁：綠；
      // 100%：橙；自訂縮放：紫。
      state: fitMode,
    },
    {
      fn: cycleScroll,


      // 垂直：藍；單頁：綠；
      // 水平：橙；多頁：紫。
      state: Math.max(
        0,
        [0, 3, 1, 2].indexOf(scrollMode)
      ),
    },
    {
      fn: toggleCursor,


      // 文字選擇：藍；頁面移動：綠。
      state: cursorTool === 1 ? 1 : 0,
    },
  ];


  modeButtons.forEach(({ fn, state }) => {
    const tool = ZTOOLS.find((t) => t.fn === fn);


    if (!tool?.el) return;


    tool.el.classList.add("mode-switch");
    tool.el.dataset.modeState = String(state);
  });
}


function syncStrokeHoverBorders() {
  const idoc = frame.contentDocument;
  if (!idoc) return;


  idoc.documentElement.classList.toggle(
    "custom-edit-mode",
    !!editing
  );
  idoc.documentElement.classList.toggle(
    "custom-stroke-move", !!editing && strokeMoveEnabled
  );
}



// Move is a separate gesture tool: editor hit boxes remain pointer-transparent.
async function toggleStrokeMove() {
  if (strokeMoveEnabled) {
    setEditMode("NONE");
    return;
  }
  if (!app()?.pdfDocument) throw new Error(t("pdfNotOpen"));
  if (busy || keepLayoutUi) {
    showHint(t("operationBusy"), 2500);
    return;
  }

  // Load existing annotation editors (including saved-file objects) by visiting
  // relevant editor modes, then keep an editor mode active so editors remain
  // available for custom move/scale interaction.
  const lib = frame.contentWindow.pdfjsLib;
  const bus = app().eventBus;
  const modes = ["STAMP", "INK", "FREETEXT", "HIGHLIGHT"].filter(
    name => Number.isFinite(lib?.AnnotationEditorType?.[name])
  );
  for (const name of modes) {
    await new Promise(resolve => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        bus.off("annotationeditorlayersrendered", finish);
        bus.off("annotationeditormodechanged", finish);
        clearTimeout(timeout);
        resolve();
      };
      const timeout = setTimeout(finish, 250);
      bus.on("annotationeditorlayersrendered", finish);
      bus.on("annotationeditormodechanged", finish);
      try {
        bus.dispatch("switchannotationeditormode", {
          source: app(),
          mode: lib.AnnotationEditorType[name],
        });
      } catch {
        finish();
      }
    });
  }

  strokeScale?.flush();
  cancelStrokeMove();
  if (eraserEnabled) stopEraser();
  closeToolPropertyPanel();
  closeBrushPalette();

  // Keep editor layers/editors alive (especially saved-file objects) while using
  // custom pointer handling in move mode.
  const keepMode = modes.includes("INK") ? "INK" : (modes[0] || "NONE");
  try {
    bus.dispatch("switchannotationeditormode", {
      source: app(),
      mode: lib.AnnotationEditorType[keepMode],
    });
  } catch (error) {
    console.warn("Move mode: could not keep editor mode active", error);
  }
  currentMode = "NONE";
  strokeMoveEnabled = true;
  stickyHintText = t("selectEditObject");
  syncDrawCursorMode();
  layout();
  showHint(t("moveInstructions"), 3500);
  scheduleMultiWindowUiState(0);
}


function placeMovedStroke(editor, position) {
  editor.x = position.x;
  editor.y = position.y;
  editor._onTranslating(editor.x, editor.y);
  editor.fixAndSetPosition();
  editor.translationDone();
  editor.addToAnnotationStorage();
}


function cancelStrokeMove() {
  const session = strokeMoveSession;
  if (!session) return;
  strokeMoveSession = null;
  try {
    if (session.moved) placeMovedStroke(session.editor, session.before);
  } finally {
    session.editor.div?.classList.remove("custom-moving-stroke");
    try { session.capture.releasePointerCapture(session.pointerId); } catch {}
  }
}


function finishStrokeMove() {
  const session = strokeMoveSession;
  if (!session) return;
  strokeMoveSession = null;
  try {
    if (!session.moved) return;
    const editor = session.editor;
    editor.translationDone();
    editor.addToAnnotationStorage();
    const after = { x: editor.x, y: editor.y };
    if (Math.abs(after.x - session.before.x) +
        Math.abs(after.y - session.before.y) < 1e-9) return;
    try {
      session.manager.addCommands({
        cmd: () => placeMovedStroke(editor, after),
        undo: () => placeMovedStroke(editor, session.before),
        mustExec: false,
      });
    } catch (error) {
      placeMovedStroke(editor, session.before);
      throw error;
    }
    renderTools();
  } finally {
    session.editor.div?.classList.remove("custom-moving-stroke");
    try { session.capture.releasePointerCapture(session.pointerId); } catch {}
  }
}


function installStrokeMove(idoc) {
  if (idoc.__strokeMoveInstalled) return;
  idoc.__strokeMoveInstalled = true;
  const cleanups = [];
  const listen = (target, type, fn, options) => {
    if (!target?.addEventListener) return;
    target.addEventListener(type, fn, options);
    cleanups.push(() => target.removeEventListener(type, fn, options));
  };
  const consume = event => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const fail = error => {
    console.error("Failed to move stroke", error);
    try { cancelStrokeMove(); } catch (rollbackError) {
      console.error("Failed to restore moved stroke", rollbackError);
    }
    showHint(t("moveFailed", { error: String(error?.message || error) }), 6000);
  };
  listen(idoc, "pointerdown", event => {
    if (!editing || !strokeMoveEnabled || eraserEnabled || event.button !== 0) return;
    const page = event.target.closest?.(".page");
    if (!page) return;
    consume(event);
    if (strokeMoveSession || busy) return;
    try {
      const manager = eraserManager();
      const index = Number(page.dataset.pageNumber) - 1;
      if (!manager || !Number.isInteger(index) || index < 0) return;
      const editor = pickEditorAt({
        viewer: pv(),
        manager,
        x: event.clientX,
        y: event.clientY,
        tolerance: event.pointerType === "touch" ? 30 : 6,
        types: ["ink", "highlight", "freetext", "stamp"],
      });


      if (!editor) return;
      for (const name of ['translate', '_onTranslating', 'fixAndSetPosition',
                          'translationDone', 'addToAnnotationStorage']) {
        if (typeof editor[name] !== 'function') {
          throw new Error(t("moveApiMissing", { name }));
        }
      }
      if (typeof manager.addCommands !== 'function') {
        throw new Error(t("moveUndoMissing"));
      }
      if (editor.editorType === "highlight") prepareHighlightMove(editor);
      if (typeof editor.drag === "function") {
        editor.drag(0, 0);
      }
      const capture = idoc.getElementById("viewerContainer");
      strokeMoveSession = {
        editor, manager, page, capture, pointerId: event.pointerId,
        before: { x: editor.x, y: editor.y },
        start: [event.clientX, event.clientY],
        last: [event.clientX, event.clientY], moved: false,
      };
      editor.div.classList.add("custom-moving-stroke");
      capture.setPointerCapture(event.pointerId);
    } catch (error) { fail(error); }
  }, { capture: true, passive: false });


  const move = event => {
    const session = strokeMoveSession;
    if (!session || event.pointerId !== session.pointerId) return;
    consume(event);
    try {
      if (!session.moved && Math.hypot(
        event.clientX - session.start[0], event.clientY - session.start[1]
      ) < 3) return;
      session.moved = true;
      const r = session.editor.div.getBoundingClientRect();
      const p = session.page.getBoundingClientRect();
      const left = p.left + session.page.clientLeft;
      const top = p.top + session.page.clientTop;
      const right = left + session.page.clientWidth;
      const bottom = top + session.page.clientHeight;
      let dx = event.clientX - session.last[0];
      let dy = event.clientY - session.last[1];
      dx = r.width <= right - left ? Math.max(left - r.left, Math.min(right - r.right, dx)) : 0;
      dy = r.height <= bottom - top ? Math.max(top - r.top, Math.min(bottom - r.bottom, dy)) : 0;
      session.editor.translate(dx, dy);
      session.last = [event.clientX, event.clientY];
    } catch (error) { fail(error); }
  };
  listen(idoc, "pointermove", move, { capture: true, passive: false });
  listen(idoc, "pointerup", event => {
    if (!strokeMoveSession || event.pointerId !== strokeMoveSession.pointerId) return;
    move(event);
    try { finishStrokeMove(); } catch (error) { fail(error); }
  }, { capture: true, passive: false });
  for (const name of ['pointercancel', 'lostpointercapture']) {
    listen(idoc, name, event => {
      if (event.pointerId !== strokeMoveSession?.pointerId) return;
      try { cancelStrokeMove(); } catch (error) { fail(error); }
    }, true);
  }
  const cancel = () => {
    try { cancelStrokeMove(); } catch (error) { fail(error); }
  };
  listen(idoc, "scroll", cancel, true);
  listen(idoc, "wheel", cancel, { capture: true, passive: true });
  listen(idoc.defaultView, "blur", cancel);
  listen(idoc, "keydown", event => {
    if (!editing || !strokeMoveEnabled) return;
    if (event.key === "Escape") {
      consume(event);
      cancel();
      setEditMode("NONE");
    } else if ((event.ctrlKey || event.metaKey) &&
               ['z', 'y'].includes(event.key.toLowerCase()) && strokeMoveSession) {
      cancel();
    }
  }, true);
  // Do not let native mouse/click handlers change the editor tool in Move.
  for (const name of ['mousedown', 'click', 'dblclick', 'dragstart']) {
    listen(idoc, name, event => {
      if (editing && strokeMoveEnabled && event.button === 0 &&
          event.target.closest?.('.page')) consume(event);
    }, { capture: true, passive: false });
  }

  const destroy = () => {
    try { cancelStrokeMove(); } catch {}
    for (const cleanup of cleanups.splice(0).reverse()) {
      try { cleanup(); } catch {}
    }
    if (idoc.__strokeMoveInstalled) delete idoc.__strokeMoveInstalled;
    if (idoc.__pdfStrokeMove?.destroy === destroy) delete idoc.__pdfStrokeMove;
  };
  idoc.__pdfStrokeMove = { destroy };
}


function renderTools() {
  highlightNotes?.sync();  
  strokeScale?.sync();
  syncStrokeHoverBorders();
  syncDrawCursorMode();
  if (strokeMoveEnabled) {
    stickyHintText = t("selectEditObject");
    modeHint.textContent = t("selectEditObject");
    modeHint.style.display = "block";
    if (!hintTimer) showHint(stickyHintText, Infinity, null, "center");
  } else {
    modeHint.style.display = "none";
  }


  edittools.classList.toggle("show", editing);
  zoomtools.classList.toggle("show", zooming);


  TOOLS.forEach((t) => {
    if (!t.el) return;


    if (t.active) {
      t.el.classList.toggle("active", t.active());
    }


    if (t.enabled) {
      const on = t.enabled() !== false;
      t.el.classList.toggle("disabled", !on);
      t.el.disabled = !on;
    }
  });


  ZTOOLS.forEach((t) => {
    if (!t.el) return;


    if (t.dynIcon) {
      setIcon(t.el, t.dynIcon());
    }


    if (t.isOn) {
      t.el.classList.toggle("active", t.isOn());
    }

    if (t.enabled) {
      const on = t.enabled() !== false;
      t.el.classList.toggle("disabled", !on);
      t.el.disabled = !on;
    }


    t.el.setAttribute(
      "aria-label",
      t.dynLabel ? t.dynLabel() : t.label
    );
  });


  refreshModeButtonColors();
  syncToolControls();
  arrangeDocks();
  refreshZoomLabel();
}


function oppositeLayoutSide() {
  const r = layoutBtn.getBoundingClientRect();
  const layoutIsRight = r.left + r.width / 2 > innerWidth / 2;


  return layoutIsRight ? "left" : "right";
}

function createDock(name, el, handleEl, key, defSide, defFy) {
  if (!el || !handleEl) {
    console.warn("Toolbar element missing:", key);
    return null;
  }


  const d = {
    name,
    el,
    pos: { side: defSide, fy: defFy },
    drag: null,
    eff: null,
    h: 0,
  };


  try {
    const p = JSON.parse(localStorage.getItem(key));


    if (
      p &&
      isFinite(p.fy) &&
      (p.side === "left" || p.side === "right")
    ) {
      d.pos = p;
    }
  } catch {
    // 使用預設位置。
  }


  d.desired = () => {
    const wanted = d.drag
      ? { side: d.drag.side, y: d.drag.y }
      : { side: d.pos.side, y: d.pos.fy * innerHeight };


    if (name === "zoom" && layoutOpen) {
      return {
        side: oppositeLayoutSide(),
        y: wanted.y,
      };
    }


    return wanted;
  };


  const handleLabel = () =>
    t(name === "edit" ? "editDockHandle" : "viewDockHandle");


  setIcon(
    handleEl,
    name === "edit" ? "\uE70F" : "\uE8A3"
  );


  handleEl.removeAttribute("title");


  handleEl.setAttribute(
    "aria-label",
    handleLabel()
  );


  handleEl.onmouseenter = () => {
    showHint(handleLabel(), 4000, handleEl);
  };


  handleEl.onmouseleave = hideHint;


  let suppressClickUntil = 0;


  handleEl.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || d.drag) return;


    e.stopPropagation();
    hideHint();


    dockPriority = name;
    arrangeDocks();


    const cur = d.eff || d.desired();


    d.drag = {
      pointerId: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      y0: cur.y,
      y: cur.y,
      side: cur.side,
      moved: false,
    };


    handleEl.setPointerCapture(e.pointerId);
  });


  handleEl.addEventListener("pointermove", (e) => {
    const drag = d.drag;
    if (!drag || drag.pointerId !== e.pointerId) return;


    const dx = e.clientX - drag.sx;
    const dy = e.clientY - drag.sy;


    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 6) return;
      drag.moved = true;
    }


    drag.y = drag.y0 + dy;
    drag.side = e.clientX > innerWidth / 2
      ? "right"
      : "left";


    arrangeDocks();
  });


  const finishDrag = (e, cancelled = false) => {
    const drag = d.drag;
    if (!drag || drag.pointerId !== e.pointerId) return;


    const moved = drag.moved;


    if (moved && !cancelled) {
      const finalPosition = d.desired();


      d.pos = {
        side: finalPosition.side,
        fy: Math.max(
          0,
          Math.min(1, finalPosition.y / innerHeight)
        ),
      };


      try {
        localStorage.setItem(key, JSON.stringify(d.pos));
      } catch (err) {
        console.warn("Failed to save toolbar position", err);
      }
    }


    if (moved || cancelled) {
      suppressClickUntil = performance.now() + 400;
    }


    d.drag = null;


    try {
      handleEl.releasePointerCapture(e.pointerId);
    } catch {
      // Pointer capture 已釋放。
    }


    arrangeDocks();
  };


  handleEl.addEventListener("pointerup", (e) => {
    finishDrag(e);
  });


  handleEl.addEventListener("pointercancel", (e) => {
    finishDrag(e, true);
  });


  handleEl.addEventListener("lostpointercapture", (e) => {
    if (d.drag) finishDrag(e, true);
  });


  handleEl.onclick = safe(() => {
    // click 事件亦包括鍵盤啟動。
    if (performance.now() < suppressClickUntil) return;


    hideHint();


    if (name === "edit") {
      exitEdit();
    } else {
      closeViewTools();
    }
  });


  handleEl.addEventListener("click", (e) => {
    e.stopPropagation();
  });


  docks[name] = d;
  return d;
}


function applyToolScale(scale) {
  const values = {
    "--tool-size": 44 * scale,
    "--tool-icon": 24 * scale,
    "--tool-font": 20 * scale,
    "--tool-gap": 8 * scale,
    "--tool-handle": 20 * scale,
    "--tool-label": 13 * scale,
    "--tool-pad": 4 * scale,
  };


  Object.values(docks).forEach(({ el }) => {
    Object.entries(values).forEach(([name, value]) => {
      el.style.setProperty(name, value.toFixed(2) + "px");
    });
  });
}


function fitToolMenus(useEffectiveSide = false) {
  const visible = Object.values(docks).filter(
    (d) => d.el.classList.contains("show")
  );


  if (!visible.length) return;


  const margin = 8;
  const between = 12;
  const minScale = 28 / 44;


  const availableHeight = Math.max(
    1,
    innerHeight - margin * 2
  );


  const availableWidth = Math.max(
    1,
    innerWidth - sbWidth - (layoutOpen ? 80 : 0) - 24
  );


  // 清除上一輪高度限制，量度自然高度。
  visible.forEach((d) => {
    d.el.style.maxHeight = "none";
  });


  const measure = () => {
    const groups = {
      left: [],
      right: [],
    };


    // groups 已喺同一個作用域宣告。
    visible.forEach((d) => {
      const side = useEffectiveSide && d.eff
        ? d.eff.side
        : d.desired().side;


      groups[side].push(d);
    });


    let requiredHeight = 0;
    let requiredWidth = 0;


    Object.values(groups).forEach((group) => {
      if (!group.length) return;


      const height = group.reduce(
        (sum, d) => sum + d.el.scrollHeight,
        0
      ) + between * (group.length - 1);


      const width = Math.max(
        ...group.map((d) => d.el.offsetWidth)
      );


      requiredHeight = Math.max(requiredHeight, height);
      requiredWidth += width;
    });


    if (groups.left.length && groups.right.length) {
      requiredWidth += between;
    }


    return {
      height: requiredHeight,
      width: requiredWidth,
    };
  };


  let scale = 1;
  applyToolScale(scale);


  for (let i = 0; i < 40; i++) {
    const size = measure();


    if (
      size.height <= availableHeight &&
      size.width <= availableWidth
    ) {
      break;
    }


    if (scale <= minScale) break;


    scale = Math.max(minScale, scale - 0.025);
    applyToolScale(scale);
  }


  visible.forEach((d) => {
    d.el.style.maxHeight = availableHeight + "px";
  });
}


brushPalette.addEventListener("focusin", positionBrushPalette);


function prepareDockReveal(container, handle) {
  if (!container || !handle) return;


  const items = [...container.children].filter(
    (el) => el !== handle && !el.hidden
  );


  const handleCenter =
    handle.offsetTop + handle.offsetHeight / 2;


  const step = 25;
  const returnDuration = 320;
  const handleDuration = 200;


  const lastDelay = Math.max(0, items.length - 1) * step;
  const handleHideDelay = lastDelay + returnDuration;


  container.style.setProperty(
    "--dock-handle-hide-delay",
    handleHideDelay + "ms"
  );


  container.style.setProperty(
    "--dock-close-duration",
    handleHideDelay + handleDuration + "ms"
  );


  items.forEach((el, index) => {
    const itemCenter =
      el.offsetTop + el.offsetHeight / 2;


    el.style.setProperty(
      "--dock-from-y",
      (handleCenter - itemCenter).toFixed(2) + "px"
    );


    // 展開：底部先出現。
    el.style.setProperty(
      "--dock-delay",
      (items.length - 1 - index) * step + "ms"
    );


    // 收起：頂部先收回。
    el.style.setProperty(
      "--dock-hide-delay",
      index * step + "ms"
    );
  });
}


function prepareLayoutReveal() {
  const items = [...layoutMenu.querySelectorAll(".tbtn")];


  if (!items.length) return;


  const step = 30;
  const duration = 320;


  // 用未受 transform 影響嘅版面位置計算中心。
  const originX =
    layoutBtn.offsetLeft + layoutBtn.offsetWidth / 2;


  const originY =
    layoutBtn.offsetTop + layoutBtn.offsetHeight / 2;


  const positions = items.map((el) => {
    const centerX =
      layoutMenu.offsetLeft +
      el.offsetLeft +
      el.offsetWidth / 2;


    const centerY =
      layoutMenu.offsetTop +
      el.offsetTop +
      el.offsetHeight / 2;


    const dx = originX - centerX;
    const dy = originY - centerY;


    return {
      el,
      dx,
      dy,
      distance: Math.hypot(dx, dy),
    };
  });


  // 最近大按鈕嘅項目先展開。
  positions.sort((a, b) => a.distance - b.distance);


  positions.forEach(({ el, dx, dy }, index) => {
    el.style.setProperty(
      "--layout-from-x",
      dx.toFixed(2) + "px"
    );


    el.style.setProperty(
      "--layout-from-y",
      dy.toFixed(2) + "px"
    );


    el.style.setProperty(
      "--layout-open-delay",
      index * step + "ms"
    );


    // 收起時反過來：最遠嗰粒先收回。
    el.style.setProperty(
      "--layout-hide-delay",
      (positions.length - 1 - index) * step + "ms"
    );
  });


  layoutMenu.style.setProperty(
    "--layout-close-duration",
    (
      Math.max(0, positions.length - 1) * step +
      duration
    ) + "ms"
  );
}


function refreshSettingsPopupPositions() {
  const elements = [
    brushPalette,
    toolPropertyUI?.element,
  ];


  for (const element of elements) {
    if (!element) continue;


    const state = settingsPopupStates.get(element);


    if (state?.open) {
      state.tracker?.refresh(400);
    }
  }
}


function arrangeDocks() {
  refreshSettingsPopupPositions();


  prepareLayoutReveal();


  const H = innerHeight;
  const GAP = 12;
  const M = 8;


  const all = Object.values(docks);
  const vis = all.filter(
    (d) => d.el.classList.contains("show")
  );


  all.forEach((d) => {
    if (!vis.includes(d)) d.placed = false;
  });


  if (!vis.length) {
    positionBrushPalette();
    return;
  }


  // 第一輪：按要求位置量度。
  fitToolMenus(false);


  const clampY = (y, height) => {
    const half = height / 2;


    return Math.max(
      M + half,
      Math.min(H - M - half, y)
    );
  };


  vis.forEach((d) => {
    const wanted = d.desired();


    d.h = d.el.offsetHeight;
    d.eff = {
      side: wanted.side,
      y: clampY(wanted.y, d.h),
    };
  });


  // 同側放唔落時，先決定將另一組移到相反側。
  if (vis.length === 2) {
    const [a, b] = dockPriority === vis[1].name
      ? [vis[1], vis[0]]
      : [vis[0], vis[1]];


    if (
      a.eff.side === b.eff.side &&
      a.h + b.h + GAP > H - M * 2
    ) {
      b.eff.side = a.eff.side === "left"
        ? "right"
        : "left";
    }
  }


  // 第二輪：用最終左右位置重新量度。
  // 換到不同側後，空間足夠就恢復正常大小。
  fitToolMenus(true);


  vis.forEach((d) => {
    d.h = d.el.offsetHeight;
    d.eff.y = clampY(d.desired().y, d.h);
  });


  const leftLayoutLimit = () => {
    let limit = H - M;
    for (const el of [pageinfo, layoutBtn, layoutMenu]) {
      if (!el || !el.isConnected) continue;
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") continue;
      if (el === layoutMenu && !layoutOpen) continue;
      if (el === layoutBtn && !layoutBtn.classList.contains("show")) continue;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      limit = Math.min(limit, rect.top);
    }
    return limit - GAP;
  };
  const leftLimit = leftLayoutLimit();
  const dockBounds = (dock) => ({
    top: M,
    bottom: dock.eff.side === "left" ? Math.min(H - M, leftLimit) : H - M,
  });
  const clampDockY = (dock, y) => {
    const { top, bottom } = dockBounds(dock);
    const half = dock.h / 2;
    return Math.max(top + half, Math.min(bottom - half, y));
  };

  // 縮放後重新處理同側上下排列（考慮左側 LTOOLS 邊界）。
  if (vis.length === 2) {
    const [a, b] = dockPriority === vis[1].name
      ? [vis[1], vis[0]]
      : [vis[0], vis[1]];

    if (a.eff.side === b.eff.side) {
      const { top: boundTop, bottom: boundBottom } = dockBounds(a);
      const available = boundBottom - boundTop;
      const total = a.h + GAP + b.h;

      if (total <= available) {
        const overlap =
          Math.abs(a.eff.y - b.eff.y) <
          (a.h + b.h) / 2 + GAP;

        if (overlap) {
          const aAbove = a.eff.y <= b.eff.y;
          const topDock = aAbove ? a : b;
          const bottomDock = aAbove ? b : a;

          let top = Math.min(
            topDock.eff.y - topDock.h / 2,
            bottomDock.eff.y - bottomDock.h / 2 - GAP - topDock.h
          );

          top = Math.max(boundTop, Math.min(boundBottom - total, top));

          topDock.eff.y = top + topDock.h / 2;
          bottomDock.eff.y = top + topDock.h + GAP + bottomDock.h / 2;
        }
      }
    }
  }

  const avoidLeftLayoutCollision = (dock) => {
    if (dock.eff.side !== "left") return;
    const bottom = dock.eff.y + dock.h / 2;
    if (bottom > leftLimit) {
      dock.eff.y = clampDockY(dock, leftLimit - dock.h / 2);
    }
  };
  vis.forEach(avoidLeftLayoutCollision);
  if (vis.length === 2 && vis[0].eff.side === vis[1].eff.side) {
    const [a, b] = dockPriority === vis[1].name
      ? [vis[1], vis[0]]
      : [vis[0], vis[1]];
    const { top: boundTop, bottom: boundBottom } = dockBounds(a);
    const available = boundBottom - boundTop;
    const total = a.h + GAP + b.h;
    if (total <= available) {
      const overlap = Math.abs(a.eff.y - b.eff.y) < (a.h + b.h) / 2 + GAP;
      if (overlap) {
        const aAbove = a.eff.y <= b.eff.y;
        const topDock = aAbove ? a : b;
        const bottomDock = aAbove ? b : a;
        let top = Math.min(
          topDock.eff.y - topDock.h / 2,
          bottomDock.eff.y - bottomDock.h / 2 - GAP - topDock.h
        );
        top = Math.max(boundTop, Math.min(boundBottom - total, top));
        topDock.eff.y = top + topDock.h / 2;
        bottomDock.eff.y = top + topDock.h + GAP + bottomDock.h / 2;
      }
    }
  }


  vis.forEach((d) => {
    const width = d.el.offsetWidth;
    const first = !d.placed;


    if (first) {
      d.el.classList.add("instant");


      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          d.el.classList.remove("instant");
        });
      });
    }


    d.el.classList.toggle("moving", !!d.drag?.moved);
    d.el.style.top = d.eff.y + "px";
    d.el.style.right = "auto";


    const shift = sbWidth + (layoutOpen ? 80 : 0);


    let left;
    if (d.eff.side === "right") {
      left = innerWidth - width - 12;
    } else {
      const pageInfoCenter = 16 + sbWidth + (pageinfo?.offsetWidth || 0) / 2;
      left = pageInfoCenter > 0
        ? Math.max(0, Math.round(pageInfoCenter - width / 2))
        : 12 + shift;
    }
    d.el.style.left = left + "px";


    d.el.dataset.side = d.eff.side;
    d.placed = true;
  });


  positionBrushPalette();
}


const zoomtools = $("zoomtools");
createDock("edit", edittools, $("draghandle"), "toolsPos.v1", "left", 0.5);
createDock("zoom", zoomtools, $("zoomhandle"), "zoomPos.v1", "right", 0.5);
zoomtools?.addEventListener("click", (e) => e.stopPropagation());


const FITS = [
  { label: "Fit page width",
    icon: SVG('<path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4"/>'),
    apply: () => { pv().currentScaleValue = "page-width"; } },
  { label: "Fit page height",
    icon: SVG('<path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4"/>'),
    apply: () => { pv().currentScaleValue = "page-height"; } },
  { label: "Fit entire page",
    icon: SVG('<rect x="7" y="4" width="10" height="16" rx="1.5"/><path d="M3 8V4h4M21 8V4h-4M3 16v4h4M21 16v4h-4"/>'),
    apply: () => { pv().currentScaleValue = "page-fit"; } },
  { label: "Actual size (100%)",
    icon: SVG('<text x="12" y="16" text-anchor="middle" font-size="10" fill="currentColor" stroke="none">1:1</text>'),
    apply: () => setScale(1) },
];
const FIT_NONE = {
  label: "自訂縮放",
  icon: SVG('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
};
let fitMode = 0, fitSelf = false;
const curFit = () => (fitMode >= 0 ? FITS[fitMode] : FIT_NONE);


function cycleFit() {
  fitMode = (fitMode + 1) % FITS.length;
  suppressUiBroadcastUntil = 0;
  fitSelf = true;
  try { FITS[fitMode].apply(); } finally { fitSelf = false; }
  showHint(t("zoomModeHint", { mode: FITS[fitMode].label }), 2000);
  layout();
  scheduleSaveViewerFileState();
  scheduleMultiWindowUiState(0);
}


function closeViewTools() {
  setFind(false);
  const wasOpen = zooming;
  zooming = false;
  layout();
  applyQuickFlip();
  scheduleMultiWindowUiState(0);
  scheduleSaveViewerFileState();
  if (wasOpen) triggerAutoSaveOnToolsClosed();
}


const ZTOOLS = [
  {
    icon: "\uE721",
    label: "搜尋 PDF (Ctrl+F)",
    fn: () => {
      setFind(!findOpen);
    },
    isOn: () => findOpen,
  },
  {
    icon: "\uE710",
    label: "放大",
    fn: () => setScale(pv().currentScale * 1.15),
  },
  {
    icon: "\uE738",
    label: "縮小",
    fn: () => setScale(pv().currentScale / 1.15),
  },
  {
    icon: FIT_NONE.icon,
    label: "縮放模式",
    fn: cycleFit,
    isOn: () => fitMode >= 0,
    dynIcon: () => curFit().icon,
    dynLabel: () => t("zoomModeHint", { mode: curFit().label }),
  },
  {
    icon: SPREAD[0].icon,
    label: "跨頁模式",
    fn: cycleSpread,
    isOn: () => spreadMode !== 0,
    dynIcon: () => SPREAD[spreadMode].icon,
    dynLabel: () => t("spreadModeHint", { mode: SPREAD[spreadMode].label }),
  },
  {
    icon: SCROLLS[1].icon,
    label: "捲動模式",
    fn: cycleScroll,
    dynIcon: () => curScroll().icon,
    dynLabel: () => t("scrollModeHint", { mode: curScroll().label }),
  },
  {
    icon: CURSORS[0].icon,
    label: "操作工具",
    fn: toggleCursor,
    isOn: () => cursorTool === 1,
    dynIcon: () => curCursor().icon,
    dynLabel: () => t("cursorModeHint", { mode: curCursor().label }),
  },
  {
    icon: SVG('<path d="M20 12a8 8 0 1 1-3-6.2M20 4v5h-5"/>'),
    label: "旋轉檢視 90°",
    fn: () => {
      if (!app().pdfDocument) throw new Error(t("pdfNotOpen"));
      rotate(true);
    },
  },
  {
    icon: SVG('<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v4M8 20h8"/>'),
    label: "簡報模式",
    fn: () => {
      if (!app().pdfDocument) throw new Error(t("pdfNotOpen"));
      renderTools();
      app().requestPresentationMode();
    },
  },
  {
    icon: SVG('<rect x="2" y="4" width="9" height="7" rx="1"/><rect x="13" y="9" width="9" height="7" rx="1"/><path d="M11 7h2M11 13h2"/>'),
    label: "多螢幕模式",
    fn: async () => {
      const mm = globalThis.__pdfMultiWindowInstalled;
      if (!mm || mm.isSecondary) return;
      if (!app()?.pdfDocument || isDefaultDoc) { showHint(t("multiWindowNoPdf"), 3000); return; }
      try {
        await mm.toggleMultiWindow({
          setStatus: (key, values) => { if (key) showHint(t(key, values), 3000); }
        });
      } catch (err) {
        console.error(err);
        showHint(t("multiWindowFailed", { error: String(err?.message || err) }), 4000);
      }
    },
    isOn: () => !!globalThis.__pdfMultiWindowInstalled?.isActive?.(),
    enabled: () => {
      const mm = globalThis.__pdfMultiWindowInstalled;
      return !!app()?.pdfDocument && !isDefaultDoc && !mm?.isSecondary;
    },
  },
  {
    icon: "\uE740",
    label: "Fullscreen",
    fn: () => setFs(!isFs),
    isOn: () => isFs,
    dynIcon: () => (isFs ? "\uE73F" : "\uE740"),
    dynLabel: () => t(isFs ? "exitFullscreen" : "enterFullscreen"),
  },
  {
    icon: "\uE711",
    label: "關閉檢視工具",
    exit: true,
    fn: closeViewTools,
  },
];


ZTOOLS.filter((t) => !t.exit).forEach((t, k) => {
  const b = document.createElement("button");
  b.style.setProperty("--dock-delay", k * 25 + "ms");
  b.type = "button";
  b.className = "tbtn" + (t.exit ? " exit" : "");


  setIcon(b, t.dynIcon ? t.dynIcon() : t.icon);
  b.setAttribute(
    "aria-label",
    t.dynLabel ? t.dynLabel() : t.label
  );


  b.onmouseenter = () => {
    showHint(t.dynLabel ? t.dynLabel() : t.label, 4000, b);
  };
  b.onmouseleave = hideHint;


  b.onclick = safe(async (e) => {
    e.stopPropagation();
    if (t.enabled && t.enabled() === false) return;
    try { await t.fn(); } finally { renderTools(); }
  });


  zoomtools.appendChild(b);
  t.el = b;
});



function refreshZoomLabel() {
  try { $("zoomval").textContent = Math.round(pv().currentScale * 100) + "%"; }
  catch { /* viewer not ready */ }
}


function layout() {
  applyOrbit();
  fab.classList.toggle("open", menuOpen);
  orbit.classList.toggle("hidden", !menuOpen);
  const sign = side === "right" ? 1 : -1;
  CATS.forEach((c, ci) => {
    const th = rad(90 + sign * (180 / (CATS.length - 1)) * ci);
    place(c.el, R * Math.cos(th), -R * Math.sin(th), menuOpen);
    c.el.style.setProperty("--d", menuOpen ? ci * 30 + "ms" : "0ms");
    if (c.dynIcon) setIcon(c.el, c.dynIcon());
    c.el.classList.toggle("active", openCat === ci || (!!c.isOn && c.isOn()));
    c.el.classList.toggle("dim", openCat !== null && openCat !== ci);
  });
  renderPanel();
  renderTools();
}


function isAutoSaveEnabled() {
  try {
    if (localStorage.getItem("pdfMultiWindowEnabled.v1") === "true") return true;
  } catch {}
  if (globalThis.__pdfMultiWindowInstalled?.isActive?.()) return true;
  try {
    return localStorage.getItem("pdfAutoSave.v1") === "true";
  } catch { return false; }
}

let autoSaveInFlight = false;
async function triggerAutoSaveOnToolsClosed() {
  if (!isAutoSaveEnabled()) return;
  if (!hasUnsavedEdits()) return;
  if (remoteSaveConflict) {
    showHint(t("remoteDocumentConflict"), 3500, null, "center");
    return;
  }
  if (autoSaveInFlight || savingPdf || remoteDocumentReloadInFlight) return;
  autoSaveInFlight = true;
  try {
    await savePdf(false);
  } catch (err) {
    console.error("Auto-save failed", err);
  } finally {
    autoSaveInFlight = false;
  }
}

function closeMenu() {
  const wasOpen = menuOpen || openCat !== null;
  menuOpen = false;
  openCat = null;
  layout();
  if (wasOpen) applyQuickFlip();
  if (wasOpen) triggerAutoSaveOnToolsClosed();
}


CATS.forEach((c, ci) => {
  const b = document.createElement("button");
  b.className = "node cat" + (c.danger ? " danger" : "");
  setIcon(b, c.icon);
  b.setAttribute("aria-label", c.label);
  b.onmouseenter = () => showHint(c.dynLabel ? c.dynLabel() : c.label, 4000, b);
  b.onmouseleave = hideHint;
  b.onclick = safe(async (e) => {
    e.stopPropagation();
    if (c.direct) { if (!c.keepOpen) closeMenu(); await c.fn(); return; }
    openCat = openCat === ci ? null : ci;
    layout();
  });
  orbit.appendChild(b);
  c.el = b;
});


TOOLS.filter((t) => !t.exit).forEach((t, k) => {
  const b = document.createElement("button");
  b.style.setProperty("--dock-delay", k * 25 + "ms");
  b.className = "tbtn" + (t.exit ? " exit" : "");
  setIcon(b, t.icon);
  if (t.fn === toggleStrokeMove) b.style.setProperty("font-size", "calc(var(--tool-font, 20px) * 1.55)", "important");
  b.setAttribute("aria-label", t.label);
  b.onmouseenter = () => showHint(t.label, 4000, b);
  b.onmouseleave = hideHint;
  b.type = "button";
  b.onclick = safe(async (e) => {
    e.stopPropagation();
    if (b.disabled) return;
    try { await t.fn(); } finally { renderTools(); }
  });
  edittools.appendChild(b);
  t.el = b;
});


initToolPropertyUI();


panel.addEventListener("click", (e) => e.stopPropagation());
edittools.addEventListener("click", (e) => e.stopPropagation());


let rafPending = false;


let sbWidth = 0;


function sidebarWidth() {
  try {
    const d = frame.contentDocument;
    const oc = d.getElementById("outerContainer");
    const open = !!oc && /\b(viewsManagerOpen|sidebarOpen)\b/.test(oc.className);
    if (!open) return 0;
    const sc = d.querySelector("#sidebarContainer, #viewsManager, #viewsManagerContainer");
    if (!sc) return 0;
    const w = Math.max(sc.offsetWidth, sc.offsetLeft + sc.offsetWidth, sc.scrollWidth);
    return Math.round(w);
  } catch { return 0; }
}


let sbAnimT;
function sbAnim() {
  document.body.classList.add("sb-anim");
  clearTimeout(sbAnimT);
  sbAnimT = setTimeout(() => document.body.classList.remove("sb-anim"), 500);
}


async function ensureSidebarClosed() {
  try {
    const a = app();
    if (!a) return;
    const deadline = performance.now() + 10000;
    while (a.isInitialViewSet === false) {
      if (performance.now() > deadline) break;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    const sidebar = a.viewsManager || a.pdfSidebar;
    if (sidebar?.isOpen && typeof sidebar.close === "function") {
      sidebar.close();
    } else if (sidebar?.isOpen && typeof sidebar.toggle === "function") {
      sidebar.toggle();
    } else {
      const oc = frame.contentDocument?.getElementById("outerContainer");
      const open = !!oc && /\b(viewsManagerOpen|sidebarOpen)\b/.test(oc.className);
      if (open) {
        const btn = frame.contentDocument?.getElementById("sidebarToggleButton")
          || frame.contentDocument?.getElementById("sidebarToggle")
          || frame.contentDocument?.getElementById("viewsManagerToggleButton");
        btn?.click();
      }
    }
  } catch (error) {
    console.warn("Failed to close sidebar", error);
  } finally {
    setLayoutMenu(false);
    const w = sidebarWidth();
    sbWidth = w;
    pageinfo.classList.toggle("on", w > 0);
    pageinfo.style.left = 16 + w + "px";
    setLayoutBtn(w > 0);
    alignLayoutEditToPageInfo();
    pageinfo.setAttribute("aria-label", pageinfoLabel());
    layout();
    kickSidebar();
    refreshPage();
  }
}

function updateSidebar() {
  const w = sidebarWidth();
  if (w === sbWidth) return;
  sbWidth = w;
  sbAnim();
  pageinfo.classList.toggle("on", w > 0);
  pageinfo.style.left = 16 + w + "px";
  setLayoutBtn(w > 0);
  alignLayoutEditToPageInfo();
  pageinfo.setAttribute("aria-label", pageinfoLabel());
  if (pageinfo.matches(":hover")) showHint(pageinfoLabel(), 4000, pageinfo);
  layout();
}


let pollUntil = 0, polling = false;
function pollSidebar() {
  updateSidebar();
  if (performance.now() < pollUntil) {
    const powerSaving = document.documentElement.getAttribute("data-power-saving") === "on";
    if (powerSaving) setTimeout(pollSidebar, 120);
    else requestAnimationFrame(pollSidebar);
  } else {
    polling = false;
  }
}
function kickSidebar() {
  const powerSaving = document.documentElement.getAttribute("data-power-saving") === "on";
  pollUntil = performance.now() + (powerSaving ? 300 : 600);
  if (!polling) {
    polling = true;
    if (powerSaving) setTimeout(pollSidebar, 120);
    else requestAnimationFrame(pollSidebar);
  }
}


fab.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  const c = clampCenter(orbitCenter());
  drag = { sx: e.clientX, sy: e.clientY, cx: c.x, cy: c.y, moved: false };
  fab.setPointerCapture(e.pointerId);
});


fab.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
  const first = !drag.moved;
  if (first) {
    if (Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    orbit.classList.add("dragging");
    const wasToolsOpen = menuOpen || openCat !== null;
    menuOpen = false;
    openCat = null;
    if (wasToolsOpen) applyQuickFlip();
    if (wasToolsOpen) triggerAutoSaveOnToolsClosed();
  }
  const W = innerWidth;
  const x = e.clientX > W / 2 ? W - 16 - ORBIT / 2 : 16 + sbWidth + ORBIT / 2;
  dragC = clampCenter({ x, y: drag.cy + dy });
  if (first) { layout(); return; }
  if (!rafPending) {
    rafPending = true;
    requestAnimationFrame(() => { rafPending = false; applyOrbit(); });
  }
});


fab.addEventListener("pointerup", (e) => {
  if (!drag) return;
  const moved = drag.moved;
  drag = null;
  try { fab.releasePointerCapture(e.pointerId); } catch { /* released */ }
  if (moved && dragC) {
    orbitPos = {
      side: dragC.x > innerWidth / 2 ? "right" : "left",
      fy: dragC.y / innerHeight,
    };
    dragC = null;
    localStorage.setItem(ORB_KEY, JSON.stringify(orbitPos));
    orbit.classList.remove("dragging");
    lastDragEnd = performance.now();
    layout();
  }
});


fab.onclick = (e) => {
  e.stopPropagation();
  if (performance.now() - lastDragEnd < 300) return;
  const wasOpen = menuOpen || openCat !== null;
  menuOpen = !menuOpen;
  if (!menuOpen) openCat = null;
  layout();
  if (wasOpen !== menuOpen) applyQuickFlip();
  if (wasOpen && !menuOpen) triggerAutoSaveOnToolsClosed();
};
document.addEventListener("click", closeMenu);


function onKey(e) {
  if (e.key === "F11") { e.preventDefault(); safe(setFs)(!isFs); }
  if (e.key === "Escape") { if (isFs) safe(setFs)(false); else closeMenu(); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") { e.preventDefault(); setFind(true); }
}
window.addEventListener("keydown", onKey);


function refreshPage() {
  try {
    const v = pv();
    pageinfo.textContent = v && v.pagesCount ? `${v.currentPageNumber} / ${v.pagesCount}` : "- / -";
  } catch { /* viewer not ready */ }
  alignLayoutEditToPageInfo();
}


const pageinfoLabel = () =>
  t(sbWidth > 0 ? "hideSidebarOverview" : "showSidebarOverview");


pageinfo.removeAttribute("title");
pageinfo.onmouseenter = () =>
  showHint(pageinfoLabel(), 4000, pageinfo);
pageinfo.onmouseleave = hideHint;


pageinfo.onclick = (e) => {
  e.stopPropagation();
  try {
    const a = app();
    const sb = a.pdfSidebar || a.viewsManager;
    const doc = frame.contentDocument;
    if (sb && typeof sb.toggle === "function") {
      if (!sb.isOpen) sb.switchView?.(1, true);
      else sb.toggle();
    } else {
      const btn = doc.getElementById("sidebarToggleButton")
        || doc.getElementById("sidebarToggle")
        || doc.getElementById("viewsManagerToggleButton");
      if (!btn) throw new Error(t("sidebarToggleMissing"));
      btn.click();
    }
  } catch (err) {
    showHint(
      t("sidebarError", {
        error: String(err?.message || err),
      }),
      4000
    );
    console.error(err);
  }
};


const PL = () => window.PDFLib;


const layoutUndoStack = [];
const layoutRedoStack = [];
const LAYOUT_HISTORY_LIMIT = 10;


const LAYOUT_HISTORY_BYTE_LIMIT = 64 * 1024 * 1024;


function layoutHistoryEntryBytes(entry) {
  return (
    (entry.before?.byteLength || 0) +
    (entry.after?.byteLength || 0)
  );
}


function pushLayoutHistory(entry) {
  // A new edit invalidates the redo branch.
  layoutRedoStack.length = 0;


  const entryBytes = layoutHistoryEntryBytes(entry);


  if (entryBytes > LAYOUT_HISTORY_BYTE_LIMIT) {
    // Keeping older entries would leave a gap in the undo chain.
    layoutUndoStack.length = 0;
    return false;
  }


  layoutUndoStack.push(entry);


  let bytes = layoutUndoStack.reduce(
    (total, item) => total + layoutHistoryEntryBytes(item),
    0
  );


  while (
    layoutUndoStack.length > LAYOUT_HISTORY_LIMIT ||
    bytes > LAYOUT_HISTORY_BYTE_LIMIT
  ) {
    const removed = layoutUndoStack.shift();
    bytes -= layoutHistoryEntryBytes(removed);
  }


  return true;
}


function resetLayoutHistory() {
  layoutUndoStack.length = 0;
  layoutRedoStack.length = 0;
  refreshLayoutHistoryButtons();
}


function refreshLayoutHistoryButtons() {
  LTOOLS.forEach((t) => {
    if (!t.el || !t.history) return;


    const hasHistory = t.history === "undo"
      ? layoutUndoStack.length > 0
      : layoutRedoStack.length > 0;


    t.el.disabled = busy || !hasHistory;
    t.el.classList.toggle("disabled", t.el.disabled);
  });
}


async function restoreLayoutHistory(direction) {
  if (busy) return;


  const from = direction === "undo"
    ? layoutUndoStack
    : layoutRedoStack;


  const to = direction === "undo"
    ? layoutRedoStack
    : layoutUndoStack;


  if (!from.length) return;


  const entry = from[from.length - 1];
  const restoringUndo = direction === "undo";


  busy = true;
  refreshLayoutHistoryButtons();


  try {
    showHint(
      restoringUndo
        ? t("historyUndoing")
        : t("historyRedoing"),
      15000,
      null,
      "center"
    );


    await reloadPdf(
      restoringUndo ? entry.before : entry.after,
      restoringUndo ? entry.beforePage : entry.afterPage
    );
    layoutDirty = true;
    dirty = true;
    savedEditState = null;


    from.pop();
    to.push(entry);


    showHint(
      restoringUndo
        ? t("historyUndone")
        : t("historyRedone"),
      2500,
      null,
      "center"
    );
  } catch (err) {
    console.error(err);


    showHint(
      t("historyFailed", {
        error: String(err?.message || err),
      }),
      10000,
      null,
      "center"
    );
  } finally {
    busy = false;
    refreshLayoutHistoryButtons();
  }
}


async function reloadPdf(bytes, pageNo) {
  if (highlightNotes?.close() === false) {
    throw new Error(t("notesReloadCancelled"));
  }
  const a = app();


  const sidebarWasOpen =
    keepLayoutUi ||
    sbWidth > 0 ||
    !!(a.viewsManager || a.pdfSidebar)?.isOpen;


  const keepLayoutMenuOpen = keepLayoutUi || layoutOpen;


  const oldViewer = pv();


  const previousView = {
    scale: oldViewer.currentScaleValue,
    rotation: oldViewer.pagesRotation,
    scrollMode: oldViewer.scrollMode,
    spreadMode: oldViewer.spreadMode,
  };


  const bus = a.eventBus;


  let onPagesInit;
  const pagesReady = new Promise((resolve) => {
    onPagesInit = () => {
      bus.off("pagesinit", onPagesInit);
      resolve();
    };


    bus.on("pagesinit", onPagesInit);
  });


  try {
    await a.open({
      data: new Uint8Array(bytes),
    });


    await pagesReady;


    // 等待應用完成初始檢視設定，
    // 避免稍後恢復舊位置時蓋過目標頁。
    const deadline = performance.now() + 10000;


    while (a.isInitialViewSet === false) {
      if (performance.now() > deadline) {
        throw new Error(t("openTimeout"));
      }


      await new Promise((resolve) => setTimeout(resolve, 20));
    }


    const viewer = pv();


    viewer.scrollMode = previousView.scrollMode;
    viewer.spreadMode = previousView.spreadMode;
    viewer.pagesRotation = previousView.rotation;


    if (previousView.scale) {
      viewer.currentScaleValue = previousView.scale;
    }


    const target = Math.max(
      1,
      Math.min(Math.trunc(pageNo), viewer.pagesCount)
    );


    // 等版面套用後，再實際捲動到目標頁。
    await new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    });


    viewer.currentPageNumber = target;


    viewer.scrollPageIntoView({
      pageNumber: target,
    });


    refreshPage();
    refreshZoomLabel();


    if (sidebarWasOpen) {
      const sidebar = a.viewsManager || a.pdfSidebar;


      if (sidebar && !sidebar.isOpen) {
        if (typeof sidebar.switchView === "function") {
          sidebar.switchView(1, true);
        } else {
          sidebar.open?.();
        }
      }


      // 等側欄狀態更新，再還原編輯清單。
      await new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      });


      updateSidebar();


      if (keepLayoutMenuOpen) {
        setLayoutBtn(true);
        setLayoutMenu(true);
      }
    }


    kickSidebar();


  } finally {
    bus.off("pagesinit", onPagesInit);
  }
}


async function editDoc(mutator) {
  if (busy) {
    showHint(t("operationBusy"), 2500, null, "center");
    return;
  }


  let stageKey = "pageStageCheck";


  const stageText = () => t(stageKey);


  const setStage = key => {
    stageKey = key;
    showHint(stageText(), 15000, null, "center");
  };


  try {
    if (!window.PDFLib?.PDFDocument) {
      throw new Error(t("pdfLibMissing"));
    }


    if (!app()?.pdfDocument) {
      throw new Error(t("pdfNotOpen"));
    }


    busy = true;
    refreshLayoutHistoryButtons();


    const beforePage = pv().currentPageNumber;
    const currentIndex = beforePage - 1;


    setStage("pageStageExport"); 


    highlightNotes?.flush();
    strokeScale?.flush();
    const rawBytes = await app().pdfDocument.saveDocument();
    const beforeBytes = new Uint8Array(rawBytes);


    if (!beforeBytes.byteLength) {
      throw new Error(t("exportEmpty"));
    }


    setStage("pageStageParse");


    const doc = await window.PDFLib.PDFDocument.load(beforeBytes);


    setStage("pageStageApply");


    const targetIndex = await mutator(doc, currentIndex);
    const afterPage = targetIndex + 1;


    setStage("pageStageWrite"); 


    const afterBytes = new Uint8Array(await doc.save());


    // 歷史資料獨立複製，避免重載時影響已保存嘅位元組。
    const historyBytes =
      beforeBytes.byteLength + afterBytes.byteLength;


    const entry = historyBytes <= LAYOUT_HISTORY_BYTE_LIMIT
      ? {
          before: beforeBytes.slice(),
          after: afterBytes.slice(),
          beforePage,
          afterPage,
        }
      : null;


    setStage("pageStageReload");


    await reloadPdf(afterBytes.slice(), afterPage);
    layoutDirty = true;
    dirty = true;
    savedEditState = null;


    // 只喺操作及重載成功後加入歷史。
    let historySaved = false;


    if (entry) {
      historySaved = pushLayoutHistory(entry);
    } else {
      layoutUndoStack.length = 0;
      layoutRedoStack.length = 0;
    }


    showHint(
      historySaved
        ? t("pageOperationDone", { count: doc.getPageCount() })
        : t("historyTooLarge"),
      historySaved ? 3000 : 8000,
      null,
      "center"
    );
  } catch (err) {
    console.error(stageText(), err);


    showHint(
      t("pageOperationFailed", {
        stage: stageText(),
        error: String(err?.message || err),
      }),
      12000,
      null,
      "center"
    );
  } finally {
    busy = false;
    refreshLayoutHistoryButtons();



    console.log("Page layout history", {
    undo: layoutUndoStack.length,
    redo: layoutRedoStack.length,
    busy,
    });



  }
}


const DELETE_PAGE_WARNING_KEY = "pdfDeletePageWarning.v1";
function isDeletePageWarningEnabled() {
  try { return localStorage.getItem(DELETE_PAGE_WARNING_KEY) !== "false"; } catch { return true; }
}
function setDeletePageWarningEnabled(enabled) {
  try { localStorage.setItem(DELETE_PAGE_WARNING_KEY, String(!!enabled)); } catch {}
}
function showDeletePageConfirmDialog() {
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.style.cssText = "position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;padding:16px;";
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.style.cssText = "min-width:min(420px,100%);max-width:520px;background:var(--app-ui-panel,#fff);color:var(--app-ui-text,#111);border:1px solid var(--app-ui-border,#cbd5e1);border-radius:10px;box-shadow:0 12px 32px rgba(0,0,0,.2);padding:16px;font:14px/1.5 system-ui,sans-serif;";
    const title = document.createElement("div");
    title.style.cssText = "font-weight:600;font-size:16px;margin-bottom:8px;";
    title.textContent = t("confirmTitle");
    const message = document.createElement("p");
    message.style.cssText = "margin:0 0 12px 0;white-space:pre-wrap;";
    message.textContent = t("deletePageConfirm");
    const checkRow = document.createElement("label");
    checkRow.style.cssText = "display:flex;align-items:center;gap:8px;margin:0 0 16px 0;cursor:pointer;";
    const check = document.createElement("input");
    check.type = "checkbox";
    const checkText = document.createElement("span");
    checkText.textContent = t("deletePageDontShowAgain");
    checkRow.append(check, checkText);
    const actions = document.createElement("div");
    actions.style.cssText = "display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;";
    const makeBtn = (label, variant) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = label;
      btn.style.cssText = "padding:8px 12px;border-radius:8px;border:1px solid var(--app-ui-border,#cbd5e1);background:var(--app-ui-field,#fff);color:inherit;cursor:pointer;font:inherit;";
      if (variant === "danger") {
        btn.style.background = "#b42318"; btn.style.color = "#fff"; btn.style.borderColor = "#b42318";
      }
      return btn;
    };
    const cancelBtn = makeBtn(t("cancel"));
    const deleteBtn = makeBtn(t("deletePage"), "danger");
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      document.removeEventListener("keydown", onKeyDown, true);
      overlay.remove();
      resolve(result);
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish({ ok: false }); }
    };
    cancelBtn.addEventListener("click", () => finish({ ok: false }));
    deleteBtn.addEventListener("click", () => finish({ ok: true, dontShowAgain: check.checked }));
    overlay.addEventListener("click", (e) => { if (e.target === overlay) finish({ ok: false }); });
    document.addEventListener("keydown", onKeyDown, true);
    actions.append(cancelBtn, deleteBtn);
    dialog.append(title, message, checkRow, actions);
    overlay.append(dialog);
    document.body.append(overlay);
    cancelBtn.focus();
  });
}
async function confirmDeletePage() {
  if (!isDeletePageWarningEnabled()) return true;
  const result = await showDeletePageConfirmDialog();
  if (result?.ok && result.dontShowAgain) setDeletePageWarningEnabled(false);
  return !!result?.ok;
}

const LTOOLS = [
  {
    icon: "\uE7A7",
    label: "復原頁面操作",
    history: "undo",
    fn: () => restoreLayoutHistory("undo"),
  },
  {
    icon: "\uE7A6",
    label: "重做頁面操作",
    history: "redo",
    fn: () => restoreLayoutHistory("redo"),
  },
  {
    icon: "\uE710",
    label: "新增空白頁",
    fn: () => editDoc(async (doc, i) => {
      const page = doc.getPage(i);
      const { width, height } = page.getSize();


      doc.insertPage(i + 1, [width, height]);


      return i + 1;
    }),
  },
  { icon: "\uE8C8", label: "複製目前頁", fn: () => editDoc(async (doc, i) => {
      const [c] = await doc.copyPages(doc, [i]);
      doc.insertPage(i + 1, c);
      return i + 1;
  }) },
  { icon: "\uE70D", label: "頁面下移", fn: () => editDoc(async (doc, i) => {
      if (i >= doc.getPageCount() - 1) throw new Error(t("lastPageCannotMoveDown"));
      const [c] = await doc.copyPages(doc, [i]);
      doc.removePage(i);
      doc.insertPage(i + 1, c);
      return i + 1;
  }) },
  { icon: "\uE70E", label: "頁面上移", fn: () => editDoc(async (doc, i) => {
      if (i === 0) throw new Error(t("firstPageCannotMoveUp"));
      const [c] = await doc.copyPages(doc, [i]);
      doc.removePage(i);
      doc.insertPage(i - 1, c);
      return i - 1;
  }) },
  { icon: "\uE7AD", label: "旋轉頁面 90°", fn: () => editDoc(async (doc, i) => {
      const p = doc.getPage(i);
      p.setRotation(PL().degrees((p.getRotation().angle + 90) % 360));
      return i;
  }) },
  { icon: "\uE8E5", label: "匯入其他 PDF", fn: async () => {
      const path = await open({ filters: [{ name: "PDF", extensions: ["pdf"] }] });
      if (!path) return;
      const bytes = await readFile(path);
      await editDoc(async (doc, i) => {
        const src = await PL().PDFDocument.load(bytes, { ignoreEncryption: true });
        const pages = await doc.copyPages(src, src.getPageIndices());
        pages.forEach((p, k) => doc.insertPage(i + 1 + k, p));
        return i + 1;
      });
  } },
  { icon: "\uE74D", label: "刪除目前頁", danger: true, fn: async () => {
      if (!await confirmDeletePage()) return;
      await editDoc(async (doc, i) => {
        if (doc.getPageCount() <= 1) throw new Error(t("mustKeepOnePage"));
        doc.removePage(i);
        return Math.min(i, doc.getPageCount() - 1);
      });
  } },
];


const orderedLayoutTools = [
  ...LTOOLS.filter((t) => !t.history),
  ...LTOOLS.filter((t) => t.history).reverse(),
];


orderedLayoutTools.forEach((t, k) => {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "tbtn" + (t.danger ? " danger" : "");


  setIcon(b, t.icon);
  b.style.setProperty("--d", k * 30 + "ms");
  b.setAttribute("aria-label", t.dynLabel ? t.dynLabel() : t.label);


  b.onmouseenter = () =>
    showHint(t.dynLabel ? t.dynLabel() : t.label, 4000, b);
  b.onmouseleave = hideHint;


  b.onclick = safe(async (e) => {
    e.stopPropagation();


    if (busy || b.disabled) return;


    const wasOpen = layoutOpen;
    keepLayoutUi = wasOpen;
    hideHint();


    try {
      // 歷史按鈕直接連到歷史函式，避免舊 fn 接錯。
      if (t.history === "undo") {
        await restoreLayoutHistory("undo");
      } else if (t.history === "redo") {
        await restoreLayoutHistory("redo");
      } else {
        await t.fn();
      }


      if (wasOpen) {
        const sidebar = app().viewsManager || app().pdfSidebar;


        if (sidebar && !sidebar.isOpen) {
          if (typeof sidebar.switchView === "function") {
            sidebar.switchView(1, true);
          } else {
            sidebar.open?.();
          }
        }


        await new Promise((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(resolve));
        });


        updateSidebar();
        setLayoutBtn(true);
        setLayoutMenu(true);
      }
    } finally {
      keepLayoutUi = false;
      refreshLayoutHistoryButtons();
      arrangeDocks();
      void triggerAutoSaveOnToolsClosed();
    }
  });


  layoutMenu.appendChild(b);
  t.el = b;
});


layoutBtn.removeAttribute("title");


layoutBtn.onmouseenter = () =>
  showHint(
    t(layoutOpen ? "closeLayoutMenu" : "pageLayoutTools"),
    4000,
    layoutBtn
  );


layoutBtn.onmouseleave = hideHint;


refreshLayoutHistoryButtons();


layoutBtn.onclick = (e) => { e.stopPropagation(); setLayoutMenu(!layoutOpen); };
layoutMenu.addEventListener("click", (e) => e.stopPropagation());


function patchViewsManager(idoc) {
  const a = app();
  const vm = a.viewsManager || a.pdfSidebar;
  const el = idoc.getElementById("viewsManager") || idoc.getElementById("sidebarContainer");
  if (!vm || !el || vm.__patched) return;

  const oc = idoc.getElementById("outerContainer");
  const reallyOpen = () => !!oc && /\b(viewsManagerOpen|sidebarOpen)\b/.test(oc.className);


  const D = 300, EASE = "cubic-bezier(.2,.8,.2,1)";
  const slide = (from, to) => [
    { transform: `translateX(${from}px)`, opacity: from === 0 ? 1 : 0.4 },
    { transform: `translateX(${to}px)`,   opacity: to === 0 ? 1 : 0.4 },
  ];
  const pin = ["inset-inline-start", "margin-inline-start", "left"];
  let anim = null;


  const clearAll = () => {
    el.getAnimations().forEach((x) => x.cancel());
    anim = null;


    pin.forEach((p) => el.style.removeProperty(p));


    // 包括啟動時已經關閉、冇播放過動畫嘅情況。
    el.hidden = !reallyOpen();
  };


  const origOpen = vm.open.bind(vm);
  const origClose = vm.close.bind(vm);
  const patchedOpen = function () {
    if (vm.isOpen) return;
    setLayoutBtn(false);
    clearAll();
    origOpen();
    el.hidden = false;
    const W = el.offsetWidth || 220;
    const mine = el.animate(slide(-W, 0), { duration: D, easing: EASE });
    anim = mine;
    mine.onfinish = () => { if (anim === mine) clearAll(); };
  };
  const patchedClose = function (evt) {
    if (!vm.isOpen) {
      clearAll();
      kickSidebar();
      return;
    }
    clearAll();
    const W = el.offsetWidth || 220;
    origClose(evt);
    el.hidden = false;
    pin.forEach((p) => el.style.setProperty(p, "0", "important"));
    const mine = el.animate(slide(0, -W), { duration: D, easing: EASE, fill: "forwards" });
    anim = mine;
    mine.onfinish = () => {
      if (anim !== mine) return;
      if (!reallyOpen()) el.hidden = true;
      clearAll();
    };
  };

  vm.open = patchedOpen;
  vm.close = patchedClose;

  const observer = new MutationObserver(() => {
    if (reallyOpen() && el.hidden && !anim) el.hidden = false;
  });
  observer.observe(el, { attributes: true, attributeFilter: ["hidden"] });
  vm.__patched = true;

  const destroy = () => {
    observer.disconnect();
    clearAll();
    if (vm.open === patchedOpen) vm.open = origOpen;
    if (vm.close === patchedClose) vm.close = origClose;
    if (vm.__patched) delete vm.__patched;
    if (idoc.__pdfViewsManagerPatch?.destroy === destroy) delete idoc.__pdfViewsManagerPatch;
  };
  idoc.__pdfViewsManagerPatch = { destroy };


  clearAll();
}


function installDrawOverExistingMarks(idoc) {
  if (!idoc || idoc.__drawOverExistingMarksInstalled) return;


  idoc.__drawOverExistingMarksInstalled = true;


  const installedLayers = new WeakSet();
  const layerCleanups = new Map();
  let destroyed = false;


  const getDrawingContext = (layerElement, event) => {
    if (!editing || eraserEnabled || strokeMoveEnabled) return null;


    const w = idoc.defaultView;
    const a = w.PDFViewerApplication;
    const viewer = a?.pdfViewer;
    const types = w.pdfjsLib?.AnnotationEditorType;


    const manager =
      viewer?._layerProperties?.annotationEditorUIManager;


    if (!manager || !types) return null;


    const mode = manager.getMode();


    if (
      mode !== types.INK &&
      mode !== types.HIGHLIGHT
    ) {
      return null;
    }


    // 在已有筆跡、螢光標記或圖片上，將左鍵落筆交回繪圖流程。
    const mark = event.target.closest?.(
      ".inkEditor, .highlightEditor, .stampEditor"
    );


    if (!mark || !layerElement.contains(mark)) {
      return null;
    }


    const pageElement = layerElement.closest(".page");
    if (!pageElement) return null;


    let pageIndex =
      Number(pageElement.dataset.pageNumber) - 1;


    // 如果版本冇 pageNumber，改用實際頁面元素配對。
    if (
      !Number.isInteger(pageIndex) ||
      pageIndex < 0 ||
      viewer.getPageView(pageIndex)?.div !== pageElement
    ) {
      pageIndex = -1;


      for (let i = 0; i < viewer.pagesCount; i++) {
        if (viewer.getPageView(i)?.div === pageElement) {
          pageIndex = i;
          break;
        }
      }
    }


    if (pageIndex < 0) return null;


    const layer = manager.getLayer(pageIndex);


    if (
      layer?.div !== layerElement ||
      typeof layer.startDrawingSession !== "function"
    ) {
      return null;
    }
    return { manager, layer };
  };


  const installLayer = (layerElement) => {
    if (destroyed || installedLayers.has(layerElement)) return;


    installedLayers.add(layerElement);
    const cleanups = [];
    const listen = (target, type, fn, options) => {
      target.addEventListener(type, fn, options);
      cleanups.push(() => target.removeEventListener(type, fn, options));
    };


    // Capture 階段先執行，早過 Ink editor 自己嘅拖動事件。
    listen(layerElement, "pointerdown", (event) => {
      if (
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey
      ) {
        return;
      }


      const context = getDrawingContext(layerElement, event);
      if (!context) return;


      event.preventDefault();
      event.stopImmediatePropagation();


      try {
        const lib = idoc.defaultView.pdfjsLib;


        if (
          context.manager.getMode() ===
          lib.AnnotationEditorType.HIGHLIGHT
        ) {
          const pageElement = layerElement.closest(".page");
          const textLayer = pageElement?.querySelector(".textLayer");


          if (!textLayer) {
            throw new Error(t("highlightTextLayerUnavailable"));
          }


          context.manager.unselectAll();
          context.layer.enableTextSelection();


          /*
          * Highlight 使用 client 座標（event.x / event.y），
          * 但要求 event.target 位於 .textLayer。
          *
          * 保留原始 pointerId、座標、壓力及時間，
          * 只替換交畀繪圖流程讀取嘅 target。
          * 唔重新 dispatch 第二次 pointerdown。
          */
          const drawingEvent = new Proxy(event, {
            get(originalEvent, property) {
              if (property === "target") return textLayer;
              if (property === "currentTarget") return textLayer;


              const value = Reflect.get(
                originalEvent,
                property,
                originalEvent
              );


              return typeof value === "function"
                ? value.bind(originalEvent)
                : value;
            },
          });


          context.layer.startDrawingSession(drawingEvent);
          return;
        }        


        // 先複製原始按下資料，避免清除選取時改變目標元素。
        const PointerEventClass = idoc.defaultView.PointerEvent;


        const forwardedEvent = new PointerEventClass("pointerdown", {
          bubbles: true,
          cancelable: true,
          composed: true,


          view: idoc.defaultView,


          pointerId: event.pointerId,
          pointerType: event.pointerType,
          isPrimary: event.isPrimary,


          button: event.button,
          buttons: event.buttons,


          clientX: event.clientX,
          clientY: event.clientY,
          screenX: event.screenX,
          screenY: event.screenY,


          width: event.width,
          height: event.height,
          pressure: event.pressure,
          tangentialPressure: event.tangentialPressure,
          tiltX: event.tiltX,
          tiltY: event.tiltY,
          twist: event.twist,


          ctrlKey: event.ctrlKey,
          shiftKey: event.shiftKey,
          altKey: event.altKey,
          metaKey: event.metaKey,
        });


        context.manager.unselectAll();


        // 事件 target 變成圖層本身，
        // 由 PDF.js 原本嘅 pointerdown() 決定開始繪圖。
        context.layer.div.dispatchEvent(forwardedEvent);
      } catch (err) {
        console.error("Failed to start new stroke", err);


        showHint(
          t("drawStartFailed", { error: String(err?.message || err) }),
          5000
        );
      }
    }, {
      capture: true,
      passive: false,
    });


    // 阻止繪圖時由舊筆跡觸發瀏覽器原生拖放。
    listen(layerElement, "dragstart", (event) => {
      if (!getDrawingContext(layerElement, event)) return;


      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);

    layerCleanups.set(layerElement, cleanups);
  };


  const scanLayers = () => {
    idoc
      .querySelectorAll(".annotationEditorLayer")
      .forEach(installLayer);
  };


  const collectLayers = (node, found) => {
    if (node.nodeType !== 1 || node.localName === "span") return;


    if (node.matches(".annotationEditorLayer")) {
      found.add(node);
    }


    for (const layer of node.querySelectorAll(".annotationEditorLayer")) {
      found.add(layer);
    }
  };


  scanLayers();


  const pendingLayers = new Set();
  let scanQueued = false;


  const observer = new MutationObserver((records) => {
    if (destroyed) return;
    for (const record of records) {
      for (const node of record.addedNodes) {
        collectLayers(node, pendingLayers);
      }
    }


    if (!pendingLayers.size || scanQueued) return;


    scanQueued = true;


    queueMicrotask(() => {
      scanQueued = false;
      if (destroyed) { pendingLayers.clear(); return; }


      const layers = [...pendingLayers];
      pendingLayers.clear();


      for (const layer of layers) {
        if (layer.isConnected) {
          installLayer(layer);
        }
      }
    });
  });


  observer.observe(
    idoc.getElementById("viewer") || idoc.body,
    { childList: true, subtree: true }
  );


  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    scanQueued = false;
    pendingLayers.clear();
    observer.disconnect();
    for (const [layer, cleanups] of layerCleanups) {
      if (!layer?.isConnected) continue;
      for (const cleanup of cleanups.splice(0).reverse()) {
        try { cleanup(); } catch {}
      }
    }
    layerCleanups.clear();
    if (idoc.__pdfScanEditorLayers === scanLayers) delete idoc.__pdfScanEditorLayers;
    if (idoc.__pdfDrawOverExistingMarks?.destroy === destroy) delete idoc.__pdfDrawOverExistingMarks;
  };
  idoc.__pdfDrawOverExistingMarks = { destroy };


  idoc.__pdfScanEditorLayers = scanLayers;
}

const QUICK_FLIP_KEY = "pdfQuickFlip.v1";
let quickFlipEnabled = false;
try { quickFlipEnabled = localStorage.getItem(QUICK_FLIP_KEY) === "true"; } catch {}
let suppressUiBroadcastUntil = 0;

function isQuickFlipSuspendedByMenus() {
  return !!(menuOpen || layoutOpen || zooming);
}

function applyQuickFlip() {
  const idoc = frame?.contentDocument;
  const iwin = frame?.contentWindow;
  if (!idoc || !iwin) return;
  const viewerContainer = idoc.getElementById("viewerContainer");
  if (!viewerContainer) return;

  const effectiveEnabled = quickFlipEnabled && !isQuickFlipSuspendedByMenus();
  const FLAG = "__pdfQuickFlipInstalled";
  const prev = idoc[FLAG];
  if (!effectiveEnabled) {
    if (prev?.destroy) prev.destroy();
    return;
  }
  if (prev?.destroy) prev.destroy();

  const style = idoc.createElement("style");
  style.setAttribute("data-pdf-quick-flip-style", "true");
  style.textContent = `
    #viewerContainer { overflow: hidden !important; overscroll-behavior: none !important; scrollbar-width: none !important; }
    #viewerContainer::-webkit-scrollbar { display: none !important; }
    #viewerContainer, #viewerContainer * { touch-action: none !important; }
    #viewerContainer .textLayer, #viewerContainer .textLayer *,
    #viewerContainer .annotationEditorLayer, #viewerContainer .annotationEditorLayer * { touch-action: auto !important; -webkit-user-select: text; user-select: text; }
  `;
  (idoc.head || idoc.documentElement).append(style);

  let down = null;

  const interactiveTarget = (target) => {
    if (!target || !(target instanceof iwin.Element)) return true;
    return !!target.closest([
      "a[href]",
      "button",
      "input",
      "textarea",
      "select",
      "option",
      "label",
      "[contenteditable]:not([contenteditable='false'])",
      ".annotationEditorLayer .freeTextEditor",
      ".annotationEditorLayer .inkEditor",
      ".annotationEditorLayer .stampEditor",
      ".annotationEditorLayer .highlightEditor",
      ".annotationEditorLayer.selectedEditor",
      ".linkAnnotation",
      ".popupAnnotation",
      ".textWidgetAnnotation",
      ".buttonWidgetAnnotation",
      ".choiceWidgetAnnotation",
      ".annotationLayer .popup",
    ].join(","));
  };

  const onPointerDown = (e) => {
    if (e.button !== 0) { down = null; return; }
    const onTextLayer = !!e.target?.closest?.(".textLayer, .annotationEditorLayer");
    down = {
      x: e.clientX,
      y: e.clientY,
      moved: false,
      ignore: interactiveTarget(e.target) || isInSidebar(e.target) || (onTextLayer && (e.pointerType === "pen" || currentMode === "HIGHLIGHT")),
    };
  };

  const onPointerMove = (e) => {
    if (!down) return;
    if (Math.abs(e.clientX - down.x) > 6 || Math.abs(e.clientY - down.y) > 6) {
      down.moved = true;
    }
    if (!down.ignore && quickFlipEnabled && !isQuickFlipSuspendedByMenus() && e.cancelable) e.preventDefault();
  };

  const clearDown = () => { down = null; };

  const onClick = (e) => {
    if (e.button !== 0) return;
    if (!quickFlipEnabled || isQuickFlipSuspendedByMenus()) return;
    const d = down;
    down = null;
    const onTextLayer = !!e.target?.closest?.(".textLayer, .annotationEditorLayer");
    const penOrHighlightText = onTextLayer && (e.pointerType === "pen" || currentMode === "HIGHLIGHT");
    if (d) {
      if (d.ignore || d.moved) return;
    } else if (interactiveTarget(e.target) || isInSidebar(e.target) || penOrHighlightText) {
      return;
    }

    try { iwin.getSelection?.()?.removeAllRanges?.(); } catch {}

    const rect = viewerContainer.getBoundingClientRect();
    if (!rect.width) return;
    const x = e.clientX - rect.left;
    const viewer = pv?.();
    const pagesCount = viewer?.pagesCount || 0;
    if (!viewer || pagesCount <= 0) return;

    const mm = globalThis.__pdfMultiWindowInstalled;
    const multiWindowActive = !!(mm && (mm.isSecondary || mm.isActive?.()));
    const spreadActive = viewer.spreadMode === 1 || viewer.spreadMode === 2;
    const step = (multiWindowActive || spreadActive) ? 2 : 1;
    // If an odd-length document's last page is temporarily displayed in the secondary window,
    // step back to the preceding paired secondary page instead of skipping a pair.
    const lastAloneSecondary = !!(mm?.isSecondary && multiWindowActive && pagesCount > 1 &&
      pagesCount % 2 === 1 && viewer.currentPageNumber === pagesCount);

    if (x < rect.width / 2) {
      const target = lastAloneSecondary
        ? pagesCount - 1
        : Math.max(1, viewer.currentPageNumber - step);
      if (target !== viewer.currentPageNumber) viewer.currentPageNumber = target;
    } else {
      const target = Math.min(pagesCount, viewer.currentPageNumber + step);
      if (target !== viewer.currentPageNumber) viewer.currentPageNumber = target;
    }

    e.preventDefault();
    e.stopPropagation();
  };

  const isInSidebar = (target) => {
    const el = target instanceof iwin.Element ? target : target?.parentElement;
    return !!el?.closest?.("#viewsManager, .sidebar, #sidebarContainer, #thumbnailView, #editorCommentsSidebar");
  };

  const blockScroll = (e) => {
    if (!quickFlipEnabled || isQuickFlipSuspendedByMenus()) return;
    if (isInSidebar(e.target)) return;
    const onTextLayer = !!e.target?.closest?.(".textLayer, .annotationEditorLayer");
    if (onTextLayer && (currentMode === "HIGHLIGHT" || e.pointerType === "pen")) return;
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
  };

  const opts = { capture: true, passive: false };
  viewerContainer.addEventListener("pointerdown", onPointerDown, true);
  viewerContainer.addEventListener("pointermove", onPointerMove, opts);
  viewerContainer.addEventListener("pointercancel", clearDown, true);
  viewerContainer.addEventListener("click", onClick, true);
  viewerContainer.addEventListener("wheel", blockScroll, opts);
  viewerContainer.addEventListener("touchmove", blockScroll, opts);
  iwin.addEventListener("wheel", blockScroll, opts);
  iwin.addEventListener("touchmove", blockScroll, opts);

  const destroy = () => {
    try { viewerContainer.removeEventListener("pointerdown", onPointerDown, true); } catch {}
    try { viewerContainer.removeEventListener("pointermove", onPointerMove, opts); } catch {}
    try { viewerContainer.removeEventListener("pointercancel", clearDown, true); } catch {}
    try { viewerContainer.removeEventListener("click", onClick, true); } catch {}
    try { viewerContainer.removeEventListener("wheel", blockScroll, opts); } catch {}
    try { viewerContainer.removeEventListener("touchmove", blockScroll, opts); } catch {}
    try { iwin.removeEventListener("wheel", blockScroll, opts); } catch {}
    try { iwin.removeEventListener("touchmove", blockScroll, opts); } catch {}
    try { style.remove(); } catch {}
    if (idoc[FLAG]?.destroy === destroy) delete idoc[FLAG];
  };

  idoc[FLAG] = { destroy };
}

globalThis.__pdfSetQuickFlipEnabled = (enabled) => {
  quickFlipEnabled = !!enabled;
  try { localStorage.setItem(QUICK_FLIP_KEY, String(quickFlipEnabled)); } catch {}
  applyQuickFlip();
};

let frameReady = false;
async function initFrame() {
  const w = frame.contentWindow;
  if (frameReady || !w || !w.PDFViewerApplication) return;
  frameReady = true;

  const idoc = frame.contentDocument;
  const bus = app().eventBus;
  const cleanups = [];
  let cleaned = false;
  const listen = (target, type, fn, options) => {
    if (!target?.addEventListener) return () => {};
    target.addEventListener(type, fn, options);
    const cleanup = () => target.removeEventListener(type, fn, options);
    cleanups.push(cleanup);
    return cleanup;
  };
  const onBus = (name, fn) => {
    bus?.on(name, fn);
    const cleanup = () => bus?.off(name, fn);
    cleanups.push(cleanup);
    return cleanup;
  };
  const runCleanup = () => {
    if (cleaned) return;
    cleaned = true;
    try { highlightNotes?.destroy?.(); } catch {}
    try { strokeScale?.destroy?.(); } catch {}
    try { imageContextMenu?.destroy?.(); } catch {}
    try { annotationOrder?.destroy?.(); } catch {}
    try { sidebarLayout?.destroy?.(); } catch {}
    try { idoc?.__pdfStrokeMove?.destroy?.(); } catch {}
    try { idoc?.__pdfEraser?.destroy?.(); } catch {}
    try { idoc?.__pdfDrawOverExistingMarks?.destroy?.(); } catch {}
    try { idoc?.__pdfViewsManagerPatch?.destroy?.(); } catch {}
    penHighlightInstalled = null;
    for (const cleanup of cleanups.splice(0).reverse()) {
      try { cleanup(); } catch {}
    }
    if (idoc?.__pdfSidebarObservers) {
      for (const observer of idoc.__pdfSidebarObservers) observer.disconnect();
      idoc.__pdfSidebarObservers = [];
    }
  };
  if (idoc) idoc.__pdfInitFrameCleanup = runCleanup;

  listen(w, "click", closeMenu);
  listen(w, "keydown", onKey);
  listen(w, "pagehide", runCleanup, { once: true });
  await app().initializedPromise;
  syncPdfjsOverviewLocale();
  await ensureSidebarClosed();

  listen(frame.contentDocument, "pointerdown", () => {
    closeToolPropertyPanel();
    closeBrushPalette();
  }, true);
  highlightNotes = installHighlightNotes({
    doc: frame.contentDocument,
    getApp: app,
    canInteract: () => !eraserEnabled && !strokeMoveEnabled && !busy && (!editing || currentMode === "NONE"),
    reportError: (error) => {
      console.error("Highlight note operation failed", error);
      showHint(t("noteOperationFailed", { error: String(error?.message || error) }), 6000);
    },
    onChange: () => renderTools(),
  });


  strokeScale = installStrokeScale({
    doc: frame.contentDocument,
    viewer: pv,
    manager: eraserManager,


    enabled: () =>
      editing &&
      strokeMoveEnabled &&
      !eraserEnabled &&
      !busy,


    getMoveSession: () => strokeMoveSession,
    cancelMove: cancelStrokeMove,
    finishMove: finishStrokeMove,


    onChange: () => renderTools(),
    notify: showHint,
  });


  installStrokeMove(frame.contentDocument);
  installEraser(frame.contentDocument);
  installPenHighlight(frame.contentDocument);


  const imageContextMenu = installImageContextMenu({
    doc: frame.contentDocument,
    getApp: app,


    canDelete: () =>
      !busy &&
      !keepLayoutUi &&
      !eraserStrokeCommitBusy &&
      !strokeMoveSession &&
      !eraserSession &&
      !!app()?.pdfDocument,


    beforeDelete: () => {
      strokeScale?.flush();


      if (highlightNotes?.close() === false) {
        return false;
      }


      return true;
    },


    notify: showHint,
    onChange: renderTools,
  });


  installDrawOverExistingMarks(frame.contentDocument);


  const annotationOrder = installAnnotationOrder({
    doc: frame.contentDocument,
    getApp: app,


    reportError: error => {
      console.error("Annotation ordering failed", error);


      showHint(
        t("genericError", {
          error: String(error?.message || error),
        }),
        6000
      );
    },
  });


  const drawingDoc = frame.contentDocument;


  if (
    drawingDoc?.head &&
    !drawingDoc.getElementById("pdfImageDrawingStyles")
  ) {
    const link = drawingDoc.createElement("link");


    link.id = "pdfImageDrawingStyles";
    link.rel = "stylesheet";
    link.href = new URL(
      "./image-drawing.css",
      import.meta.url
    ).href;


    drawingDoc.head.append(link);
  }


  onBus("annotationeditormodechanged", () => {
    frame.contentDocument?.__pdfScanEditorLayers?.();
  });


  patchViewsManager(frame.contentDocument);


  const sidebarLayout = installSidebarLayoutToggle({
    doc: idoc,
    app: app(),


    onBeforeChange: () => {
      strokeScale?.flush();
    },


    onLayoutChange: () => {
      kickSidebar();
      layout();
    },
  });


  syncStrokeHoverBorders();

  const oc = idoc.getElementById("outerContainer");
  const vc = idoc.getElementById("viewerContainer");
  const sc = idoc.getElementById("sidebarContainer") || idoc.getElementById("viewsManager");
  const kick = kickSidebar;


  const link = idoc.createElement("link");
  link.rel = "stylesheet";
  link.href = (typeof chrome !== "undefined" && chrome.runtime?.getURL)
    ? chrome.runtime.getURL("viewer-skin.css")
    : new URL("viewer-skin.css", location.href).href;
  idoc.head.appendChild(link);


  if (idoc.__pdfSidebarObservers) {
    for (const observer of idoc.__pdfSidebarObservers) observer.disconnect();
  }
  const sidebarObservers = [];
  if (oc) {
    const observer = new MutationObserver(kick);
    observer.observe(oc, { attributes: true, attributeFilter: ["class"] });
    sidebarObservers.push(observer);
  }
  if (vc) {
    const observer = new ResizeObserver(() => { updateSidebar(); requestAnimationFrame(() => { applySpreadEdgeAlignment(); syncMultiWindowLastPageAlign(); syncFitHeightAlign(); }); });
    observer.observe(vc);
    sidebarObservers.push(observer);
  }
  if (sc) {
    const observer = new ResizeObserver(updateSidebar);
    observer.observe(sc);
    sidebarObservers.push(observer);
  }
  if (sc) {
    const observer = new MutationObserver(kick);
    observer.observe(sc, { attributes: true, attributeFilter: ["class", "style", "hidden"] });
    sidebarObservers.push(observer);
  }
  idoc.__pdfSidebarObservers = sidebarObservers;
  cleanups.push(() => {
    for (const observer of sidebarObservers) observer.disconnect();
    if (idoc.__pdfSidebarObservers === sidebarObservers) idoc.__pdfSidebarObservers = [];
  });

  onBus("sidebarviewchanged", kick);
  listen(window, "resize", kick);


  onBus("annotationeditormodechanged", (event) => {
    syncStrokeHoverBorders(event.mode);
  });


  // 初始化時同步一次。
  syncStrokeHoverBorders();


  // scrollmodechanged / cursortoolchanged handled below with UI-state broadcast.
  onBus("updatefindmatchescount", (e) => showFindCount(e.matchesCount));
  onBus("updatefindcontrolstate", (e) => {
    showFindCount(e.matchesCount);
    findinput.classList.toggle("nomatch", e.state === 1 && !!findinput.value);
  });
  const cloneToolSettings = () => {
    const out = {};
    for (const [key, value] of Object.entries(toolSettings)) {
      if (!value || typeof value !== "object") continue;
      out[key] = {
        size: value.size,
        color: value.color,
        opacity: value.opacity,
      };
    }
    return out;
  };

  const getMultiWindowUiState = () => {
    const viewer = pv?.();
    return {
      fullscreen: !!isFs,
      editing: !!editing,
      currentMode: currentMode || "NONE",
      strokeMoveEnabled: !!strokeMoveEnabled,
      eraserEnabled: !!eraserEnabled,
      cursorTool: Number(cursorTool) || 0,
      scrollMode: Number(scrollMode) || 0,
      spreadMode: Number(spreadMode) || 0,
      fitMode: Number.isFinite(fitMode) ? fitMode : -1,
      currentScale: Number(viewer?.currentScale) || 1,
      currentScaleValue: typeof viewer?.currentScaleValue === "string" ? viewer.currentScaleValue : "",
      rotation: Number(viewer?.pagesRotation) || 0,
      zooming: !!zooming,
      toolSettings: cloneToolSettings(),
    };
  };

  let uiBroadcastTimer = 0;
  const scheduleBroadcastUiState = (delay = 0) => {
    const mm = multiWindow || globalThis.__pdfMultiWindowInstalled;
    if (!mm) return;
    if (Date.now() < suppressUiBroadcastUntil) return;
    if (uiBroadcastTimer) clearTimeout(uiBroadcastTimer);
    uiBroadcastTimer = setTimeout(() => {
      uiBroadcastTimer = 0;
      try {
        if (mm.isUiSyncing?.()) return;
        if (Date.now() < suppressUiBroadcastUntil) return;
        mm.broadcastUiState?.();
      } catch {}
    }, delay);
  };
  const broadcastUiStateNow = () => {
    const mm = multiWindow || globalThis.__pdfMultiWindowInstalled;
    try {
      if (mm?.isUiSyncing?.()) return;
      mm?.broadcastUiState?.();
    } catch {}
  };
  broadcastMultiWindowUiState = broadcastUiStateNow;
  scheduleMultiWindowUiState = scheduleBroadcastUiState;

  const setViewToolsOpen = (open) => {
    const next = !!open;
    if (next === !!zooming) return;
    if (next) {
      zooming = true;
      dockPriority = "zoom";
      layout();
      applyQuickFlip();
      scheduleSaveViewerFileState();
    } else {
      closeViewTools();
    }
  };

  const applyEditToolState = async (state) => {
    if (!app()?.pdfDocument) return;
    const wantEditing = !!state?.editing;
    const wantMode = typeof state?.currentMode === "string" ? state.currentMode : "NONE";
    const wantStrokeMove = !!state?.strokeMoveEnabled;
    const wantEraser = !!state?.eraserEnabled;

    if (!wantEditing) {
      if (editing || strokeMoveEnabled || eraserEnabled || currentMode !== "NONE") {
        try { if (eraserEnabled) stopEraser(); } catch {}
        if (editing) {
          try { exitEdit(); } catch {}
        } else {
          try { setEditMode("NONE"); } catch {}
        }
      }
      return;
    }

    if (!editing) {
      // Enter edit dock without forcing a broadcast loop; keep current desired mode after.
      try { closeBrushPalette(); } catch {}
      setLayoutMenu(false);
      dockPriority = "edit";
      editing = true;
      layout();
    }

    if (wantStrokeMove) {
      if (!strokeMoveEnabled) {
        try { await toggleStrokeMove(); } catch (error) { console.error(error); }
      }
      // toggleStrokeMove sets currentMode NONE and strokeMoveEnabled true
      return;
    }

    if (strokeMoveEnabled) {
      // Exit move mode before applying other edit tools
      strokeMoveEnabled = false;
      try { cancelStrokeMove(); } catch {}
    }

    if (wantEraser) {
      if (!eraserEnabled) {
        try { await toggleEraser(); } catch (error) { console.error(error); }
      }
      return;
    }

    if (eraserEnabled) {
      try { stopEraser(); } catch {}
    }

    const targetMode = ["INK", "HIGHLIGHT", "FREETEXT", "STAMP", "NONE"].includes(wantMode) ? wantMode : "NONE";
    if (currentMode !== targetMode || eraserEnabled || strokeMoveEnabled) {
      try { setEditMode(targetMode); } catch (error) { console.error(error); }
    } else {
      layout();
      renderTools();
    }
  };

  const applyMultiWindowUiState = async (state) => {
    if (!state || typeof state !== "object") return;
    suppressUiBroadcastUntil = Date.now() + 350;

    if (typeof state.fullscreen === "boolean" && state.fullscreen !== !!isFs) {
      try { await setFs(state.fullscreen); } catch (error) { console.error(error); }
    }



    if (app()?.pdfDocument) {
      const viewer = pv?.();

      if (typeof state.cursorTool === "number" && state.cursorTool !== cursorTool) {
        try {
          app().eventBus.dispatch("switchcursortool", { source: app(), tool: state.cursorTool });
          cursorTool = state.cursorTool;
        } catch (error) { console.error(error); }
      }

      if (typeof state.scrollMode === "number" && state.scrollMode !== scrollMode) {
        const mmActive = !!(globalThis.__pdfMultiWindowInstalled?.isActive?.() || globalThis.__pdfMultiWindowInstalled?.isSecondary);
        let qfOn = quickFlipEnabled;
        try { qfOn = qfOn || localStorage.getItem("pdfQuickFlip.v1") === "true"; } catch {}
        if (mmActive && qfOn) {
          if (scrollMode !== 3) {
            try { app().eventBus.dispatch("switchscrollmode", { source: app(), mode: 3 }); scrollMode = 3; } catch (error) { console.error(error); }
          }
        } else {
          try {
            app().eventBus.dispatch("switchscrollmode", { source: app(), mode: state.scrollMode });
            scrollMode = state.scrollMode;
          } catch (error) { console.error(error); }
        }
      }

      if (typeof state.spreadMode === "number" && state.spreadMode !== spreadMode && viewer) {
        try {
          viewer.spreadMode = state.spreadMode;
          spreadMode = state.spreadMode;
        } catch (error) { console.error(error); }
      }

      if (typeof state.rotation === "number" && viewer && state.rotation !== viewer.pagesRotation) {
        try { viewer.pagesRotation = state.rotation; } catch (error) { console.error(error); }
      }

      if (viewer) {
        const targetFitMode = Number.isFinite(state.fitMode) ? state.fitMode : null;
        const targetScaleValue = typeof state.currentScaleValue === "string" ? state.currentScaleValue : "";
        const targetScale = Number(state.currentScale);

        if (targetFitMode === 0) {
          try { viewer.currentScaleValue = "page-width"; fitMode = 0; } catch (error) { console.error(error); }
        } else if (targetFitMode === 1) {
          try { viewer.currentScaleValue = "page-height"; fitMode = 1; } catch (error) { console.error(error); }
        } else if (targetFitMode === 2) {
          try { viewer.currentScaleValue = "page-fit"; fitMode = 2; } catch (error) { console.error(error); }
        } else if (targetFitMode === 3) {
          try { viewer.currentScale = 1; fitMode = 3; } catch (error) { console.error(error); }
        } else if (targetFitMode === -1) {
          if (targetScaleValue && ["auto", "page-actual", "page-width", "page-fit", "page-height"].includes(targetScaleValue)) {
            try { viewer.currentScaleValue = targetScaleValue; fitMode = -1; } catch (error) { console.error(error); }
          } else if (Number.isFinite(targetScale) && Math.abs((viewer.currentScale || 0) - targetScale) > 0.001) {
            try { viewer.currentScale = Math.min(5, Math.max(0.25, targetScale)); fitMode = -1; } catch (error) { console.error(error); }
          }
        }
      }

      try { await applyEditToolState(state); } catch (error) { console.error(error); }

    const incomingToolSettings = state.toolSettings;
    if (incomingToolSettings && typeof incomingToolSettings === "object") {
      let changed = false;
      for (const [key, src] of Object.entries(incomingToolSettings)) {
        const dst = toolSettings[key];
        if (!dst || !src || typeof src !== "object") continue;
        if (typeof src.size === "number" && Number.isFinite(src.size) && src.size !== dst.size) {
          dst.size = Math.max(dst.min ?? -Infinity, Math.min(dst.max ?? Infinity, src.size));
          changed = true;
        }
        if (typeof src.color === "string" && /^#[0-9a-fA-F]{6}$/.test(src.color) && src.color.toLowerCase() !== String(dst.color).toLowerCase()) {
          dst.color = src.color.toLowerCase();
          changed = true;
        }
        if (typeof src.opacity === "number" && Number.isFinite(src.opacity) && src.opacity !== dst.opacity) {
          dst.opacity = Math.max(0, Math.min(1, src.opacity));
          changed = true;
        }
      }
      if (changed) {
        if (typeof eraserSize !== "undefined" && toolSettings.ERASER) eraserSize = toolSettings.ERASER.size;
        if (app()?.pdfDocument) {
          try { applySelectedToolSettings(); } catch (error) { console.error(error); }
        }
        const selected = selectedToolSettings();
        if (selected?.color) {
          try { colorInput.value = selected.color; } catch {}
          try { refreshPalette(); } catch {}
        }
        try { syncToolControls(); } catch {}
        try { arrangeDocks(); } catch {}
      }
    }
    }

    try { layout(); } catch {}
    try { renderTools(); } catch {}
    try { applyQuickFlip(); } catch {}
  };

  onBus("scalechanging", (e) => {
    if (!fitSelf) {
      const p = e && e.presetValue;
      if (p === "page-width") fitMode = 0;
      else if (p === "page-height") fitMode = 1;
      else if (p === "page-fit") fitMode = 2;
      else if (p === "page-actual") fitMode = -1;
      else if (p === "auto") fitMode = -1;
      else if (Math.abs((e?.scale || 0) - 1) < 0.001) fitMode = 3;
      else fitMode = -1;
      renderTools();
    }
    refreshZoomLabel();
    if (!zooming) showHint(t("zoomPercentHint", { value: Math.round(pv().currentScale * 100) }));
    scheduleBroadcastUiState(120);
    requestAnimationFrame(() => { applySpreadEdgeAlignment(); syncMultiWindowLastPageAlign(); syncFitHeightAlign(); });
  });
  onBus("pagerendered", () => { applySpreadEdgeAlignment(); syncMultiWindowLastPageAlign(); syncFitHeightAlign(); });
  onBus("pagechanging", () => { requestAnimationFrame(() => { syncMultiWindowLastPageAlign(); syncFitHeightAlign(); }); refreshPage(); });
  onBus("scalechanged", () => { requestAnimationFrame(() => { syncMultiWindowLastPageAlign(); syncFitHeightAlign(); }); scheduleSaveViewerFileState(); renderTools(); });
  onBus("rotationchanging", () => { scheduleBroadcastUiState(50); scheduleSaveViewerFileState(); renderTools(); });
  onBus("scrollmodechanged", (e) => {
    let nextMode = e?.mode;
    const mmActive = !!(globalThis.__pdfMultiWindowInstalled?.isActive?.() || globalThis.__pdfMultiWindowInstalled?.isSecondary);
    let qfOn = quickFlipEnabled;
    try { qfOn = qfOn || localStorage.getItem("pdfQuickFlip.v1") === "true"; } catch {}
    if (mmActive && qfOn && nextMode !== 3) {
      try { app().eventBus.dispatch("switchscrollmode", { source: app(), mode: 3 }); } catch {}
      nextMode = 3;
    }
    scrollMode = nextMode;
    layout();
    scheduleBroadcastUiState(0);
    scheduleSaveViewerFileState();
    renderTools();
  });
  onBus("cursortoolchanged", (e) => { cursorTool = e.tool; layout(); scheduleBroadcastUiState(0); });
  onBus("pagesinit", () => { refreshPage(); requestAnimationFrame(() => { applySpreadEdgeAlignment(); syncMultiWindowLastPageAlign(); syncFitHeightAlign(); }); });
  onBus("documentloaded", refreshPage);

    const handleRemoteDocumentSaved = async (path) => {
    if (!path || !currentPath) return;
    if (fileQuickSwitchNormalizePath(path) !== fileQuickSwitchNormalizePath(currentPath)) return;
    if (savingPdf || busy || remoteDocumentReloadInFlight) return;
    if (hasUnsavedEdits()) {
      remoteSaveConflict = true;
      showHint(t("remoteDocumentConflict"), 4500, null, "center");
      return;
    }
    remoteDocumentReloadInFlight = true;
    try {
      const bytes = await readFile(path);
      const targetPage = Math.max(1, Number(pv()?.currentPageNumber) || 1);
      await reloadPdf(new Uint8Array(bytes), targetPage);
      dirty = false;
      layoutDirty = false;
      savedEditState = null;
      remoteSaveConflict = false;
      resetLayoutHistory();
      showHint(t("remoteDocumentReloaded"), 1800, null, "center");
    } catch (err) {
      console.error("Remote document reload failed", err);
      showHint(t("genericError", { error: String(err?.message || err) }), 4000);
    } finally {
      remoteDocumentReloadInFlight = false;
    }
  };

  const multiWindow = installMultiWindow({
    getApp: app,
    getViewer: pv,
    getCurrentPath: () => currentPath,
    t,
    onBus,
    getUiState: getMultiWindowUiState,
    applyUiState: applyMultiWindowUiState,
    onLeaveHomeRequested: () => {
      leaveToHome().catch((err) => console.error(err));
    },
    onOpenFileRequested: (path) => {
      if (!path || path === currentPath) return;
      openPdfFromPath(path).catch((err) => {
        showHint(t("genericError", { error: String(err?.message || err) }), 4000);
        console.error(err);
      });
    },
    onRemoteDocumentSaved: (path) => {
      handleRemoteDocumentSaved(path).catch((err) => console.error(err));
    },
  });
  const baseSetMmEnabled = globalThis.__pdfSetMultiWindowEnabled || globalThis.__pdfSetMultiMonitorEnabled;
  globalThis.__pdfSetMultiWindowEnabled = globalThis.__pdfSetMultiMonitorEnabled = (enabled) => {
    try {
      baseSetMmEnabled?.(enabled);
      if (enabled) {
        const viewer = pv();
        if (viewer && viewer.spreadMode !== 0) viewer.spreadMode = 0;
      }
    } finally { renderTools(); }
  };
  multiWindow.setup().catch((err) => console.error(err));
  window.addEventListener("blur", () => {
    if (multiWindow?.isActive?.()) triggerAutoSaveOnToolsClosed();
  });
  applyQuickFlip();

  const onEditState = (e) => {
    const d = (e && (e.details || e.state)) || {};
    if ("hasSomethingToUndo" in d) canUndo = !!d.hasSomethingToUndo;
    if ("hasSomethingToRedo" in d) canRedo = !!d.hasSomethingToRedo;
    if ("hasSomethingToUndo" in d || "hasSomethingToRedo" in d) {
      const hasUndo = canUndo === true;
      const hasRedo = canRedo === true;
      if (
        savedEditState &&
        hasUndo === savedEditState.canUndo &&
        hasRedo === savedEditState.canRedo
      ) {
        dirty = layoutDirty;
      } else {
        if (savedEditState) savedEditState = null;
        dirty = hasUndo || layoutDirty;
      }
    }
    renderTools();
  };
  onBus("annotationeditorstateschanged", onEditState);
  onBus("editingstateschanged", onEditState);
  onBus("documentloaded", () => {
    dirty = false;
    layoutDirty = false;
    savedEditState = null;
    remoteSaveConflict = false;
    canUndo = null;
    canRedo = null;
    renderTools();
  });
  onBus("spreadmodechanged", (e) => {
    if (typeof e.mode === "number") { spreadMode = e.mode; layout(); scheduleMultiWindowUiState(0); }
    requestAnimationFrame(() => { applySpreadEdgeAlignment(); syncMultiWindowLastPageAlign(); syncFitHeightAlign(); });
    scheduleSaveViewerFileState();
    renderTools();
  });

  const startupPath = new URLSearchParams(window.location.search).get("open");
  if (startupPath) {
    try {
      await openPdfFromPath(startupPath);
    } catch (err) {
      showHint(t("genericError", { error: String(err?.message || err) }), 4000);
      console.error(err);
    }
  }
}


// 移動原有元素，保留已綁定嘅拖動事件。
edittools.appendChild($("draghandle"));
zoomtools.appendChild($("zoomhandle"));


prepareDockReveal(edittools, $("draghandle"));
prepareDockReveal(zoomtools, $("zoomhandle"));


function bindTranslatedLabel(item, key) {
  if (!item) return;


  Object.defineProperty(item, "label", {
    configurable: true,
    enumerable: true,
    get() {
      return t(key);
    },
  });
}


let pdfjsOverviewLocaleObserver = null;
let pdfjsOverviewLocaleTimers = [];

function applyPdfjsOverviewLocale() {
  const doc = frame.contentDocument;
  if (!doc) return;
  const lang = getLanguage();
  const S = {
    en: {
      "pdfjs-toggle-views-manager-button1": { title: "Manage pages" },
      "pdfjs-toggle-views-manager-button1-label": "Manage pages",
      "pdfjs-toggle-views-manager-notification-button": { title: "Toggle Sidebar (document contains thumbnails/outline/attachments/layers)" },
      "pdfjs-views-manager-sidebar": { "aria-label": "Sidebar" },
      "pdfjs-views-manager-sidebar-resizer": { "aria-label": "Resize sidebar" },
      "pdfjs-views-manager-view-selector-button": { title: "Views" },
      "pdfjs-views-manager-view-selector-button-label": "Views",
      "pdfjs-views-manager-pages-title": "Pages",
      "pdfjs-views-manager-outlines-title1": { text: "Document outline", title: "Document outline (double-click to expand/collapse all items)" },
      "pdfjs-views-manager-attachments-title": "Attachments",
      "pdfjs-views-manager-layers-title1": { text: "Layers", title: "Layers (double-click to reset all layers to the default state)" },
      "pdfjs-views-manager-pages-option-label": "Pages",
      "pdfjs-views-manager-outlines-option-label": "Document outline",
      "pdfjs-views-manager-attachments-option-label": "Attachments",
      "pdfjs-views-manager-layers-option-label": "Layers",
      "pdfjs-views-manager-add-file-button": { title: "Add file" },
      "pdfjs-views-manager-add-file-button-label": "Add file",
      "pdfjs-current-outline-item-button": { title: "Find Current Outline Item" },
      "pdfjs-current-outline-item-button-label": "Current Outline Item",
      "pdfjs-views-manager-pages-status-none-action-label": "Select pages",
      "pdfjs-views-manager-pages-status-action-button-label": "Manage",
      "pdfjs-views-manager-pages-status-copy-button-label": "Copy",
      "pdfjs-views-manager-pages-status-cut-button-label": "Cut",
      "pdfjs-views-manager-pages-status-delete-button-label": "Delete",
      "pdfjs-views-manager-pages-status-export-selected-button-label": "Export selected…",
      "pdfjs-views-manager-status-undo-button-label": "Undo",
      "pdfjs-views-manager-status-done-button-label": "Done",
      "pdfjs-views-manager-status-close-button": { title: "Close" },
      "pdfjs-views-manager-status-close-button-label": "Close",
      "pdfjs-views-manager-paste-button-label": "Paste",
      "pdfjs-views-manager-paste-button-before": { title: "Paste before selected pages" },
      "pdfjs-views-manager-paste-button-after": { title: "Paste after selected pages" },
    },
    "zh-Hant": {
      "pdfjs-toggle-views-manager-button1": { title: "管理頁面" },
      "pdfjs-toggle-views-manager-button1-label": "管理頁面",
      "pdfjs-toggle-views-manager-notification-button": { title: "切換側邊欄（文件包含縮圖、大綱、附件或圖層）" },
      "pdfjs-views-manager-sidebar": { "aria-label": "側邊欄" },
      "pdfjs-views-manager-sidebar-resizer": { "aria-label": "調整側邊欄大小" },
      "pdfjs-views-manager-view-selector-button": { title: "檢視" },
      "pdfjs-views-manager-view-selector-button-label": "檢視",
      "pdfjs-views-manager-pages-title": "頁面",
      "pdfjs-views-manager-outlines-title1": { text: "文件大綱", title: "文件大綱（按兩下可展開/摺疊所有項目）" },
      "pdfjs-views-manager-attachments-title": "附件",
      "pdfjs-views-manager-layers-title1": { text: "圖層", title: "圖層（按兩下可將所有圖層重設為預設狀態）" },
      "pdfjs-views-manager-pages-option-label": "頁面",
      "pdfjs-views-manager-outlines-option-label": "文件大綱",
      "pdfjs-views-manager-attachments-option-label": "附件",
      "pdfjs-views-manager-layers-option-label": "圖層",
      "pdfjs-views-manager-add-file-button": { title: "新增檔案" },
      "pdfjs-views-manager-add-file-button-label": "新增檔案",
      "pdfjs-current-outline-item-button": { title: "尋找目前大綱項目" },
      "pdfjs-current-outline-item-button-label": "目前大綱項目",
      "pdfjs-views-manager-pages-status-none-action-label": "選擇頁面",
      "pdfjs-views-manager-pages-status-action-button-label": "管理",
      "pdfjs-views-manager-pages-status-copy-button-label": "複製",
      "pdfjs-views-manager-pages-status-cut-button-label": "剪下",
      "pdfjs-views-manager-pages-status-delete-button-label": "刪除",
      "pdfjs-views-manager-pages-status-export-selected-button-label": "匯出選取項目…",
      "pdfjs-views-manager-status-undo-button-label": "復原",
      "pdfjs-views-manager-status-done-button-label": "完成",
      "pdfjs-views-manager-status-close-button": { title: "關閉" },
      "pdfjs-views-manager-status-close-button-label": "關閉",
      "pdfjs-views-manager-paste-button-label": "貼上",
      "pdfjs-views-manager-paste-button-before": { title: "貼到所選頁面之前" },
      "pdfjs-views-manager-paste-button-after": { title: "貼到所選頁面之後" },
    },
    "yue-Hant": {
      "pdfjs-toggle-views-manager-button1": { title: "管理頁面" },
      "pdfjs-toggle-views-manager-button1-label": "管理頁面",
      "pdfjs-toggle-views-manager-notification-button": { title: "切換側欄（文件包含縮圖、大綱、附件或圖層）" },
      "pdfjs-views-manager-sidebar": { "aria-label": "側欄" },
      "pdfjs-views-manager-sidebar-resizer": { "aria-label": "調整側欄大細" },
      "pdfjs-views-manager-view-selector-button": { title: "檢視" },
      "pdfjs-views-manager-view-selector-button-label": "檢視",
      "pdfjs-views-manager-pages-title": "頁面",
      "pdfjs-views-manager-outlines-title1": { text: "文件大綱", title: "文件大綱（連按兩下可展開/收合全部項目）" },
      "pdfjs-views-manager-attachments-title": "附件",
      "pdfjs-views-manager-layers-title1": { text: "圖層", title: "圖層（連按兩下可將全部圖層重設為預設狀態）" },
      "pdfjs-views-manager-pages-option-label": "頁面",
      "pdfjs-views-manager-outlines-option-label": "文件大綱",
      "pdfjs-views-manager-attachments-option-label": "附件",
      "pdfjs-views-manager-layers-option-label": "圖層",
      "pdfjs-views-manager-add-file-button": { title: "新增檔案" },
      "pdfjs-views-manager-add-file-button-label": "新增檔案",
      "pdfjs-current-outline-item-button": { title: "搵目前大綱項目" },
      "pdfjs-current-outline-item-button-label": "目前大綱項目",
      "pdfjs-views-manager-pages-status-none-action-label": "揀選頁面",
      "pdfjs-views-manager-pages-status-action-button-label": "管理",
      "pdfjs-views-manager-pages-status-copy-button-label": "複製",
      "pdfjs-views-manager-pages-status-cut-button-label": "剪下",
      "pdfjs-views-manager-pages-status-delete-button-label": "刪除",
      "pdfjs-views-manager-pages-status-export-selected-button-label": "匯出所選項目…",
      "pdfjs-views-manager-status-undo-button-label": "復原",
      "pdfjs-views-manager-status-done-button-label": "完成",
      "pdfjs-views-manager-status-close-button": { title: "關閉" },
      "pdfjs-views-manager-status-close-button-label": "關閉",
      "pdfjs-views-manager-paste-button-label": "貼上",
      "pdfjs-views-manager-paste-button-before": { title: "貼到所選頁面之前" },
      "pdfjs-views-manager-paste-button-after": { title: "貼到所選頁面之後" },
    },
  };
  const text = S[lang] || S["yue-Hant"];

  const setL10n = (id, spec) => {
    if (!spec) return;
    for (const el of doc.querySelectorAll(`[data-l10n-id="${id}"]`)) {
      if (typeof spec === "string") {
        if (el.textContent !== spec) el.textContent = spec;
        continue;
      }
      if (spec.text != null && el.textContent !== spec.text) el.textContent = spec.text;
      if (spec.title != null && el.getAttribute("title") !== spec.title) el.setAttribute("title", spec.title);
      if (spec["aria-label"] != null && el.getAttribute("aria-label") !== spec["aria-label"]) {
        el.setAttribute("aria-label", spec["aria-label"]);
      }
    }
  };

  for (const [id, spec] of Object.entries(text)) setL10n(id, spec);

  const countText = (n, en, zhHant, yue) =>
    lang === "en" ? en(n) : (lang === "zh-Hant" ? zhHant(n) : yue(n));
  const setCountId = (id, fmt) => {
    for (const el of doc.querySelectorAll(`[data-l10n-id="${id}"]`)) {
      const m = String(el.textContent || "").match(/(\d+)/);
      if (!m) continue;
      const value = fmt(Number(m[1]));
      if (el.textContent !== value) el.textContent = value;
    }
  };

  setCountId("pdfjs-views-manager-pages-status-action-label", (n) =>
    countText(n, (c) => `${c} page${c === 1 ? "" : "s"} selected`, (c) => `已選擇 ${c} 頁`, (c) => `已揀選 ${c} 頁`));
  setCountId("pdfjs-views-manager-status-undo-cut-label", (n) =>
    countText(n, (c) => `${c} page${c === 1 ? "" : "s"} cut`, (c) => `已剪下 ${c} 頁`, (c) => `已剪下 ${c} 頁`));
  setCountId("pdfjs-views-manager-pages-status-undo-copy-label", (n) =>
    countText(n, (c) => `${c} page${c === 1 ? "" : "s"} copied`, (c) => `已複製 ${c} 頁`, (c) => `已複製 ${c} 頁`));
  setCountId("pdfjs-views-manager-pages-status-undo-delete-label", (n) =>
    countText(n, (c) => `${c} page${c === 1 ? "" : "s"} deleted`, (c) => `已刪除 ${c} 頁`, (c) => `已刪除 ${c} 頁`));

  const setAttrCount = (id, attr, fmt) => {
    for (const el of doc.querySelectorAll(`[data-l10n-id="${id}"]`)) {
      const src = String(el.getAttribute(attr) || el.textContent || "");
      const nums = src.match(/\d+/g);
      if (!nums || !nums.length) continue;
      const value = fmt(nums.map((n) => Number(n)));
      if (el.getAttribute(attr) !== value) el.setAttribute(attr, value);
    }
  };

  setAttrCount("pdfjs-thumb-page-title1", "title", ([page, total]) => {
    if (page == null || total == null) return lang === "en" ? `Page ${page ?? ""}` : `第 ${page ?? ""} 頁`;
    return countText(0,
      () => `Page ${page} of ${total}`,
      () => `第 ${page} 頁，共 ${total} 頁`,
      () => `第 ${page} 頁，共 ${total} 頁`);
  });
  setAttrCount("pdfjs-thumb-page-canvas", "aria-label", ([page]) =>
    countText(0,
      () => `Thumbnail of Page ${page}`,
      () => `第 ${page} 頁縮圖`,
      () => `第 ${page} 頁縮圖`));
  setAttrCount("pdfjs-thumb-page-checkbox1", "title", ([page]) =>
    countText(0,
      () => `Select page ${page}`,
      () => `選取第 ${page} 頁`,
      () => `揀選第 ${page} 頁`));

  const staticExtra = lang === "en" ? {
    "pdfjs-views-manager-pages-status-waiting-ready-label": "Preparing your file…",
    "pdfjs-views-manager-pages-status-waiting-uploading-label": "Uploading file…",
    "pdfjs-views-manager-status-warning-cut-label": "Couldn’t cut pages. Refresh the page and try again.",
    "pdfjs-views-manager-status-warning-copy-label": "Couldn’t copy pages. Refresh the page and try again.",
    "pdfjs-views-manager-status-warning-delete-label": "Couldn’t delete pages. Refresh the page and try again.",
    "pdfjs-views-manager-status-warning-save-label": "Couldn’t save pages. Refresh the page and try again.",
    "pdfjs-views-manager-waiting-for-file": "Uploading file…",
  } : lang === "zh-Hant" ? {
    "pdfjs-views-manager-pages-status-waiting-ready-label": "正在準備檔案…",
    "pdfjs-views-manager-pages-status-waiting-uploading-label": "正在上傳檔案…",
    "pdfjs-views-manager-status-warning-cut-label": "無法剪下頁面，請重新整理頁面後再試一次。",
    "pdfjs-views-manager-status-warning-copy-label": "無法複製頁面，請重新整理頁面後再試一次。",
    "pdfjs-views-manager-status-warning-delete-label": "無法刪除頁面，請重新整理頁面後再試一次。",
    "pdfjs-views-manager-status-warning-save-label": "無法儲存頁面，請重新整理頁面後再試一次。",
    "pdfjs-views-manager-waiting-for-file": "正在上傳檔案…",
  } : {
    "pdfjs-views-manager-pages-status-waiting-ready-label": "準備緊檔案…",
    "pdfjs-views-manager-pages-status-waiting-uploading-label": "上載緊檔案…",
    "pdfjs-views-manager-status-warning-cut-label": "剪唔到頁面，請重新整理頁面後再試。",
    "pdfjs-views-manager-status-warning-copy-label": "複製唔到頁面，請重新整理頁面後再試。",
    "pdfjs-views-manager-status-warning-delete-label": "刪除唔到頁面，請重新整理頁面後再試。",
    "pdfjs-views-manager-status-warning-save-label": "儲存唔到頁面，請重新整理頁面後再試。",
    "pdfjs-views-manager-waiting-for-file": "上載緊檔案…",
  };
  for (const [id, value] of Object.entries(staticExtra)) setL10n(id, value);
}

function syncPdfjsOverviewLocale() {
  const doc = frame.contentDocument;
  if (!doc) return;
  applyPdfjsOverviewLocale();
  for (const timer of pdfjsOverviewLocaleTimers) clearTimeout(timer);
  pdfjsOverviewLocaleTimers = [
    setTimeout(applyPdfjsOverviewLocale, 0),
    setTimeout(applyPdfjsOverviewLocale, 300),
    setTimeout(applyPdfjsOverviewLocale, 1200),
  ];
  const root = doc.body || doc.documentElement;
  if (!root) return;
  if (pdfjsOverviewLocaleObserver?.__root === root) return;
  pdfjsOverviewLocaleObserver?.disconnect();
  pdfjsOverviewLocaleObserver = new MutationObserver(() => applyPdfjsOverviewLocale());
  pdfjsOverviewLocaleObserver.__root = root;
  pdfjsOverviewLocaleObserver.observe(root, { childList: true, subtree: true, characterData: true });
}

function installMainTranslations() {
  const categoryKeys = [
    "file",
    "editMode",
    "viewTools",
    "settings",
    "returnHome",
  ];


  CATS.forEach((category, index) => {
    const key = categoryKeys[index];


    if (key) {
      bindTranslatedLabel(category, key);
    }
  });


  const fileKeys = ["open", "openInNewWindowHeading", "save", "saveAs", "print"];


  CATS[0].items.forEach((item, index) => {
    bindTranslatedLabel(item, fileKeys[index]);
  });




  CATS[1].dynLabel = () =>
    t(editing ? "exitEdit" : "enterEdit");


  CATS[2].dynLabel = () =>
    t(zooming ? "closeViewTools" : "viewTools");


  const toolKeys = [
    "undo",
    "redo",
    "selectEditObject",
    "draw",
    "eraser",
    "text",
    "highlight",
    "addImage",
    "toolColor",
    "toolSize",
    "opacity",
    "exitEdit",
  ];


  TOOLS.forEach((tool, index) => {
    const key = toolKeys[index];


    if (key) {
      bindTranslatedLabel(tool, key);
    }
  });


  const layoutKeys = [
    "undoPages",
    "redoPages",
    "blankPage",
    "duplicatePage",
    "movePageDown",
    "movePageUp",
    "rotatePage",
    "importPdf",
    "deletePage",
  ];


  LTOOLS.forEach((tool, index) => {
    const key = layoutKeys[index];


    if (key) {
      bindTranslatedLabel(tool, key);
    }
  });


  [
    "fitWidth",
    "fitHeight",
    "fitPage",
    "actualSize",
  ].forEach((key, index) => {
    bindTranslatedLabel(FITS[index], key);
  });


  bindTranslatedLabel(FIT_NONE, "customZoom");


  [
    "spreadSingle",
    "spreadDouble",
    "spreadCover",
  ].forEach((key, index) => {
    bindTranslatedLabel(SPREAD[index], key);
  });


  const scrollKeys = {
    3: "scrollPage",
    0: "scrollVertical",
    1: "scrollHorizontal",
    2: "scrollWrapped",
  };


  SCROLLS.forEach((mode) => {
    const key = scrollKeys[mode.mode];


    if (key) {
      bindTranslatedLabel(mode, key);
    }
  });


  CURSORS.forEach((cursor) => {
    const key = cursor.tool === 0
      ? "cursorSelect"
      : cursor.tool === 1
        ? "cursorHand"
        : null;


    if (key) {
      bindTranslatedLabel(cursor, key);
    }
  });


  const viewToolKeys = [
    "findPdfTool",
    "zoomInTool",
    "zoomOutTool",
    "customZoom",
    "spreadSingle",
    "scrollVertical",
    "cursorSelect",
    "rotateViewTool",
    "presentationTool",
    "multiWindowTool",
    "enterFullscreen",
    "closeViewTools",
  ];


  ZTOOLS.forEach((tool, index) => {
    const key = viewToolKeys[index];


    if (key) {
      bindTranslatedLabel(tool, key);
    }
  });


  const fitTool = ZTOOLS[3];
  if (fitTool) {
    fitTool.dynLabel = () =>
      t("zoomModeHint", { mode: curFit().label });
  }

  const spreadTool = ZTOOLS[4];
  if (spreadTool) {
    spreadTool.dynLabel = () =>
      t("spreadModeHint", { mode: SPREAD[spreadMode].label });
  }

  const scrollTool = ZTOOLS[5];
  if (scrollTool) {
    scrollTool.dynLabel = () =>
      t("scrollModeHint", { mode: curScroll().label });
  }

  const cursorToolView = ZTOOLS[6];
  if (cursorToolView) {
    cursorToolView.dynLabel = () =>
      t("cursorModeHint", { mode: curCursor().label });
  }

  const fullscreenTool = ZTOOLS[10];


  if (fullscreenTool) {
    fullscreenTool.dynLabel = () =>
      t(isFs ? "exitFullscreen" : "enterFullscreen");
  }


  const refresh = () => {
    hideHint();
    refreshPresetColorLabels();
    pageinfo.setAttribute("aria-label", pageinfoLabel());


    for (const item of [
      ...CATS,
      ...TOOLS,
      ...LTOOLS,
      ...ZTOOLS,
    ]) {
      if (!item.el) continue;


      item.el.setAttribute(
        "aria-label",
        item.dynLabel ? item.dynLabel() : item.label
      );
    }


    // Force an open submenu to rebuild in the selected language.
    delete panel.dataset.category;


    document
      .getElementById("draghandle")
      ?.setAttribute("aria-label", t("editDockHandle"));


    document
      .getElementById("zoomhandle")
      ?.setAttribute("aria-label", t("viewDockHandle"));


    layout();
  };


  onLanguageChange(() => {
    refresh();
    renderRecentColors();
    refreshToolPropertyPanel();
    renderTools();
    syncPdfjsOverviewLocale();
  });
  refresh();
}


installMainTranslations();


installToolHints({
  tools: ZTOOLS,
  paletteSwatches,
  paletteRecents,
  showHint,
  hideHint,
});


frame.addEventListener("load", initFrame);
initFrame();


layout();
