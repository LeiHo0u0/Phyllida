const SECONDARY_LABEL = "secondary-viewer";
const PAGE_EVENT = "multiwindow:page";
const UI_EVENT = "multiwindow:ui-state";
const REQUEST_EVENT = "multiwindow:request-state";
const CLOSE_EVENT = "multiwindow:close";
const OPEN_EVENT = "multiwindow:open";
const OPEN_FILE_REQUEST_EVENT = "multiwindow:open-file-request";
const LEAVE_HOME_EVENT = "multiwindow:leave-home";
const DOC_SAVED_EVENT = "multiwindow:document-saved";

function getTauri() {
  return globalThis.__TAURI__ || null;
}

function getWindowApi() {
  return getTauri()?.window || null;
}

function getWebviewWindowApi() {
  return getTauri()?.webviewWindow || null;
}

function getEventApi() {
  return getTauri()?.event || null;
}

export function isSecondaryViewerWindow() {
  try {
    return new URLSearchParams(globalThis.location?.search || "").get("secondary") === "1";
  } catch {
    return false;
  }
}

export function installMultiWindow({
  getApp,
  getViewer,
  getCurrentPath,
  t,
  onBus,
  onStateApplied,
  getUiState,
  applyUiState,
  onLeaveHomeRequested,
  onOpenFileRequested,
  onRemoteDocumentSaved,
}) {
  if (globalThis.__pdfMultiWindowInstalled) return globalThis.__pdfMultiWindowInstalled;

  const isSecondary = isSecondaryViewerWindow();
  let syncing = false;
  let uiSyncing = 0;
  let secondaryLabel = null;
  let secondaryBlank = false;
  let unlistenFns = [];

  function currentLabel() {
    try {
      return getWindowApi()?.getCurrentWindow?.().label || (isSecondary ? SECONDARY_LABEL : "main");
    } catch {
      return isSecondary ? SECONDARY_LABEL : "main";
    }
  }

  async function emitTo(label, event, payload) {
    const eventApi = getEventApi();
    if (!eventApi) return;
    if (typeof eventApi.emitTo === "function") {
      await eventApi.emitTo(label, event, payload);
      return;
    }
    if (typeof eventApi.emit === "function") {
      await eventApi.emit(event, payload, { target: { kind: "Window", label } });
    }
  }

  async function listen(event, handler) {
    const eventApi = getEventApi();
    if (!eventApi?.listen) return () => {};
    return await eventApi.listen(event, handler);
  }

  function getPageState() {
    const viewer = getViewer?.();
    const app = getApp?.();
    const pagesCount = viewer?.pagesCount || app?.pdfDocument?.numPages || 0;
    const page = viewer?.currentPageNumber || 1;
    return { page, pagesCount };
  }

  async function sendStateToSecondary() {
    if (isSecondary || !secondaryLabel) return;
    const path = getCurrentPath?.();
    if (!path) return;
    let { page, pagesCount } = getPageState();
    let blankSecondary = false;
    if (pagesCount > 1) {
      const lastAlone = pagesCount % 2 === 1;
      const maxMain = lastAlone ? pagesCount : pagesCount - 1;
      const clampedMain = Math.min(Math.max(1, page), maxMain);
      if (clampedMain !== page) {
        const viewer = getViewer?.();
        if (viewer && !syncing) {
          syncing = true;
          try {
            viewer.currentPageNumber = clampedMain;
          } finally {
            setTimeout(() => { syncing = false; }, 0);
          }
        }
        page = clampedMain;
      }
      blankSecondary = lastAlone && page === pagesCount;
    }
    const payload = {
      from: currentLabel(),
      path,
      page,
      pagesCount,
      blankSecondary,
    };
    try {
      await emitTo(secondaryLabel, PAGE_EVENT, payload);
    } catch {}
  }

  async function sendStateToMain() {
    if (!isSecondary || secondaryBlank) return;
    let { page, pagesCount } = getPageState();
    if (pagesCount > 1) {
      const maxSecondary = pagesCount % 2 === 1 ? pagesCount - 1 : pagesCount;
      const clampedSecondary = Math.min(Math.max(2, page), Math.max(2, maxSecondary));
      if (clampedSecondary !== page) {
        const viewer = getViewer?.();
        if (viewer && !syncing) {
          syncing = true;
          try {
            viewer.currentPageNumber = clampedSecondary;
          } finally {
            setTimeout(() => { syncing = false; }, 0);
          }
        }
        page = clampedSecondary;
      }
    }
    const payload = {
      from: currentLabel(),
      page,
    };
    try {
      await emitTo("main", PAGE_EVENT, payload);
    } catch {}
  }

  async function requestOpenFileOnMain(path) {
    if (!isSecondary || !path) return false;
    try {
      await emitTo("main", OPEN_FILE_REQUEST_EVENT, { from: currentLabel(), path });
      return true;
    } catch (err) {
      console.warn("[multiwindow] requestOpenFileOnMain failed", err);
      return false;
    }
  }

  async function openFileInSecondary(path) {
    if (isSecondary || !secondaryLabel || !path) {
      console.warn("[multiwindow] openFileInSecondary skipped", { isSecondary, secondaryLabel, hasPath: !!path });
      return false;
    }
    try {
      const api = getWebviewWindowApi();
      const existing = await api?.WebviewWindow?.getByLabel?.(secondaryLabel);
      if (!existing) {
        console.warn("[multiwindow] openFileInSecondary: secondary not found", secondaryLabel);
        secondaryLabel = null;
        return false;
      }
    } catch (err) {
      console.warn("[multiwindow] openFileInSecondary: getByLabel failed", err);
      secondaryLabel = null;
      return false;
    }
    try {
      await emitTo(secondaryLabel, OPEN_EVENT, { from: currentLabel(), path });
      try {
        const api = getWebviewWindowApi();
        const existing = await api?.WebviewWindow?.getByLabel?.(secondaryLabel);
        const baseName = String(path).split(/[\\/]/).pop() || "";
          const suffix = t("secondaryWindowSuffix");
          if (existing?.setTitle) await existing.setTitle(baseName ? `${baseName} - Phyllida (${suffix})` : `Phyllida (${suffix})`);
      } catch {}
      return true;
    } catch (err) {
      console.warn("[multiwindow] openFileInSecondary: emit failed", err);
      return false;
    }
  }

  function handleSecondaryBlankClick(e) {
    if (!secondaryBlank) return;
    let quickFlipEnabled = false;
    try { quickFlipEnabled = localStorage.getItem("pdfQuickFlip.v1") === "true"; } catch {}
    if (!quickFlipEnabled) return;
    const el = document.getElementById("pdf-secondary-blank");
    const rect = (el || e.currentTarget).getBoundingClientRect();
    if (!rect.width) return;
    const x = e.clientX - rect.left;
    const viewer = getViewer?.();
    const pagesCount = viewer?.pagesCount || 0;
    if (!viewer || pagesCount <= 0) return;
    const lastAlone = pagesCount % 2 === 1;
    const maxMain = lastAlone ? pagesCount : pagesCount - 1;
    const step = 2;
    let mainPage = maxMain;
    if (x < rect.width / 2) {
      mainPage = Math.max(1, maxMain - step);
    } else {
      return; // already at end
    }
    if (mainPage === maxMain) return;
    setSecondaryBlank(false);
    const targetSecondary = mainPage + 1;
    if (Number.isFinite(targetSecondary) && targetSecondary >= 1) {
      syncing = true;
      try { viewer.currentPageNumber = targetSecondary; } finally {
        setTimeout(() => { syncing = false; }, 0);
      }
    }
    const payload = { from: currentLabel(), path: getCurrentPath?.(), page: targetSecondary, pagesCount };
    try { emitTo("main", PAGE_EVENT, payload); } catch {}
  }

  function setSecondaryBlank(blank) {
    secondaryBlank = !!blank;
    const id = "pdf-secondary-blank";
    let el = document.getElementById(id);
    if (secondaryBlank) {
      if (!el) {
        el = document.createElement("div");
        el.id = id;
        el.setAttribute("aria-hidden", "true");
        el.style.cssText = "position:fixed;inset:0;z-index:9998;background:var(--app-ui-bg,#fff);pointer-events:auto;cursor:default;";
        document.body.appendChild(el);
      }
      if (!el.__pdfBlankClickBound) {
        el.addEventListener("click", handleSecondaryBlankClick);
        el.__pdfBlankClickBound = true;
      }
      el.hidden = false;
      return;
    }
    if (el) el.hidden = true;
  }

  function handleSecondaryLastPageRequest() {
    if (!isSecondary) return false;
    const viewer = getViewer?.();
    const pagesCount = viewer?.pagesCount || 0;
    if (!viewer || pagesCount <= 1 || pagesCount % 2 !== 1) return false;
    if (viewer.currentPageNumber !== pagesCount) return false;
    const previousSecondaryPage = pagesCount - 1;
    setSecondaryBlank(true);
    syncing = true;
    try {
      viewer.currentPageNumber = previousSecondaryPage;
    } finally {
      setTimeout(() => { syncing = false; }, 0);
    }
    const payload = {
      from: currentLabel(),
      page: pagesCount,
      pagesCount,
    };
    emitTo("main", PAGE_EVENT, payload).catch(() => {});
    return true;
  }

  function applyMainPageToSecondary(payload) {
    const viewer = getViewer?.();
    if (!viewer || !payload) return;
    const mainPage = Number(payload.page) || 1;
    const pagesCount = Number(payload.pagesCount) || viewer.pagesCount || 0;
    const blankSecondary = !!payload.blankSecondary;

    if (blankSecondary) {
      setSecondaryBlank(true);
      onStateApplied?.();
      return;
    }
    setSecondaryBlank(false);

    let target;
    if (pagesCount > 1) {
      const lastAlone = pagesCount % 2 === 1;
      const maxMain = lastAlone ? pagesCount : pagesCount - 1;
      const clampedMain = Math.min(Math.max(1, mainPage), maxMain);
      if (lastAlone && clampedMain === pagesCount) {
        setSecondaryBlank(true);
        onStateApplied?.();
        return;
      }
      target = clampedMain + 1;
    } else if (pagesCount === 1) {
      target = 1;
    } else {
      target = Math.max(1, mainPage + 1);
    }
    if (!Number.isFinite(target) || target < 1) return;
    if (viewer.currentPageNumber === target) {
      onStateApplied?.();
      return;
    }
    syncing = true;
    try {
      viewer.currentPageNumber = target;
    } finally {
      setTimeout(() => { syncing = false; }, 0);
    }
    onStateApplied?.();
  }

  function applySecondaryPageToMain(payload) {
    const viewer = getViewer?.();
    if (!viewer || !payload) return;
    const secondaryPage = Number(payload.page) || 1;
    const pagesCount = viewer.pagesCount || Number(payload.pagesCount) || 0;
    let target;
    if (pagesCount > 1) {
      const lastAlone = pagesCount % 2 === 1;
      const maxSecondary = lastAlone ? pagesCount - 1 : pagesCount;
      if (lastAlone && secondaryPage >= pagesCount) {
        target = pagesCount;
      } else {
        const clampedSecondary = Math.min(Math.max(2, secondaryPage), Math.max(2, maxSecondary));
        target = clampedSecondary - 1;
      }
    } else {
      target = 1;
    }
    if (!Number.isFinite(target) || target < 1) return;
    if (viewer.currentPageNumber === target) {
      onStateApplied?.();
      return;
    }
    syncing = true;
    try {
      viewer.currentPageNumber = target;
    } finally {
      setTimeout(() => { syncing = false; }, 0);
    }
    onStateApplied?.();
  }

  async function closeSecondaryWindow() {
    if (isSecondary) return false;
    const label = secondaryLabel || SECONDARY_LABEL;
    secondaryLabel = null;
    try { await emitTo(label, CLOSE_EVENT, { from: currentLabel() }); } catch (err) { console.warn("[multiwindow] CLOSE_EVENT emit failed", err); }
    try {
      const api = getWebviewWindowApi();
      const existing = await api?.WebviewWindow?.getByLabel?.(label);
      if (existing) {
        try { await existing.close(); } catch (err) { console.warn("[multiwindow] secondary close failed", err); }
      } else {
        console.warn("[multiwindow] secondary window not found by label", label);
      }
    } catch (err) {
      console.warn("[multiwindow] closeSecondaryWindow failed", err);
    }
    return true;
  }

  async function requestLeaveHomeFromMain() {
    if (!isSecondary) return false;
    const api = getWebviewWindowApi();
    const labels = [];
    try {
      const stored = String(globalThis.localStorage?.getItem?.("pdfMultiWindowPrimaryLabel.v1") || "");
      if (stored && stored !== currentLabel()) labels.push(stored);
    } catch {}
    if (!labels.includes("main")) labels.push("main");
    for (const label of labels) {
      try {
        const win = await api?.WebviewWindow?.getByLabel?.(label);
        if (!win) continue;
        try {
          if (typeof win.isVisible === "function") await win.isVisible();
          else if (typeof win.title === "function") await win.title();
        } catch {
          continue;
        }
        try {
          if (typeof win.url === "function") {
            const url = String(await win.url() || "");
            if (url && !url.includes("index.html")) continue;
          }
        } catch {}
        await emitTo(label, LEAVE_HOME_EVENT, { from: currentLabel() });
        return true;
      } catch {
        // try next label
      }
    }
    return false;
  }

  async function notifyDocumentSaved(path) {
    if (!isUiSyncActive()) return false;
    const target = isSecondary ? "main" : secondaryLabel;
    const docPath = typeof path === "string" && path ? path : getCurrentPath?.();
    if (!target || !docPath) return false;
    try {
      await emitTo(target, DOC_SAVED_EVENT, { from: currentLabel(), path: docPath, at: Date.now() });
      return true;
    } catch (err) {
      console.warn("[multiwindow] notifyDocumentSaved failed", err);
      return false;
    }
  }

  function isUiSyncActive() {
    return isSecondary || !!secondaryLabel;
  }

  async function sendUiState(targetLabel) {
    if (!isUiSyncActive()) return;
    if (typeof getUiState !== "function") return;
    let state;
    try {
      state = await getUiState();
    } catch {
      return;
    }
    if (!state || typeof state !== "object") return;
    const payload = { from: currentLabel(), state };
    const target = targetLabel || (isSecondary ? "main" : secondaryLabel);
    if (!target) return;
    try {
      await emitTo(target, UI_EVENT, payload);
    } catch {}
  }

  async function broadcastUiState() {
    if (uiSyncing > 0) return;
    if (!isUiSyncActive()) return;
    await sendUiState();
  }

  async function applyRemoteUiState(payload) {
    if (!payload || payload.from === currentLabel()) return;
    if (typeof applyUiState !== "function") return;
    const state = payload.state;
    if (!state || typeof state !== "object") return;
    uiSyncing++;
    try {
      await applyUiState(state, payload);
    } catch (error) {
      console.error("Failed to apply multi-window UI state", error);
    } finally {
      setTimeout(() => { uiSyncing = Math.max(0, uiSyncing - 1); }, 0);
    }
  }

  async function getSubwindowOptions() {
    const windowApi = getWindowApi();
    const current = windowApi?.getCurrentWindow?.();
    const currentPath = getCurrentPath?.() || "";
    const baseName = currentPath ? (currentPath.split(/[\\/]/).pop() || "") : "";
    const suffix = t("secondaryWindowSuffix");
    const options = {
      title: baseName ? `${baseName} - Phyllida (${suffix})` : `Phyllida (${suffix})`,
      focus: true,
      visible: true,
      width: 1200,
      height: 800,
    };

    try {
      if (current?.outerPosition && current?.outerSize) {
        const pos = await current.outerPosition();
        const size = await current.outerSize();
        const scale = typeof current.scaleFactor === "function" ? await current.scaleFactor() : 1;
        const sf = Number(scale) || 1;
        const px = Number(pos?.x);
        const py = Number(pos?.y);
        const sw = Number(size?.width);
        const sh = Number(size?.height);
        if (Number.isFinite(px) && Number.isFinite(py)) {
          options.x = Math.round(px / sf) + 40;
          options.y = Math.round(py / sf) + 40;
        }
        if (Number.isFinite(sw) && Number.isFinite(sh)) {
          options.width = Math.max(800, Math.floor(sw / sf));
          options.height = Math.max(600, Math.floor(sh / sf));
        }
      } else if (current?.innerPosition && current?.innerSize) {
        const pos = await current.innerPosition();
        const size = await current.innerSize();
        const px = Number(pos?.x);
        const py = Number(pos?.y);
        const sw = Number(size?.width);
        const sh = Number(size?.height);
        if (Number.isFinite(px) && Number.isFinite(py)) {
          options.x = px + 40;
          options.y = py + 40;
        }
        if (Number.isFinite(sw) && Number.isFinite(sh)) {
          options.width = Math.max(800, sw);
          options.height = Math.max(600, sh);
        }
      }
    } catch {}

    return options;
  }

  async function toggleMultiWindow({ setStatus } = {}) {
    if (isSecondary) {
      try { await getWindowApi()?.getCurrentWindow?.().close(); } catch {}
      return;
    }

    const path = getCurrentPath?.();
    if (!path || !getApp?.()?.pdfDocument) {
      setStatus?.("multiWindowNoPdf");
      return;
    }

    if (secondaryLabel) {
      await closeSecondaryWindow();
      setStatus?.("multiWindowClosed");
      return;
    }

    const tauri = getTauri();
    const webviewWindowApi = getWebviewWindowApi();
    const WebviewWindowCtor = webviewWindowApi?.WebviewWindow || tauri?.webviewWindow?.WebviewWindow;

    if (typeof WebviewWindowCtor !== "function") {
      throw new Error("Tauri multi-window API unavailable");
    }

    const label = SECONDARY_LABEL;
    try {
      const existing = await WebviewWindowCtor.getByLabel(label);
      if (existing) {
        await closeSecondaryWindow();
      }
    } catch {}

    const url = `index.html?open=${encodeURIComponent(path)}&secondary=1`;
    const windowOptions = await getSubwindowOptions();
    const options = { ...windowOptions, url };

    console.info("[multiwindow] creating secondary window", { options });
    let secondary;
    try {
      secondary = new WebviewWindowCtor(label, options);
    } catch (err) {
      secondaryLabel = null;
      console.error("Failed to create secondary window", err);
      throw err;
    }
    secondaryLabel = label;
    try { globalThis.localStorage?.setItem?.("pdfMultiWindowPrimaryLabel.v1", String(currentLabel() || "")); } catch {}

    try {
      if (typeof secondary.once === "function") {
        secondary.once("tauri://error", (e) => {
          console.error("Secondary window error", e);
          if (secondaryLabel === label) secondaryLabel = null;
          try { setStatus?.("multiWindowFailed", { error: String(e?.payload?.message || e?.payload || e?.message || e) }); } catch {}
        });
        secondary.once("tauri://created", async () => {
          console.info("[multiwindow] secondary window created");
          try {
            if (typeof secondary.setFocus === "function") await secondary.setFocus();
          } catch {}
          try {
            if (typeof secondary.show === "function") await secondary.show();
          } catch {}
        });
        secondary.once("tauri://destroyed", () => {
          if (secondaryLabel === label) secondaryLabel = null;
        });
      }
    } catch (err) {
      console.error(err);
    }

    setTimeout(() => { sendStateToSecondary().catch(() => {}); }, 1500);
    setTimeout(() => { sendStateToSecondary().catch(() => {}); }, 3000);
    setTimeout(() => { sendUiState(label).catch(() => {}); }, 1600);
    setTimeout(() => { sendUiState(label).catch(() => {}); }, 3200);
    setStatus?.("multiWindowOpened");
  }

  async function setup() {
    if (isSecondary) {
      unlistenFns.push(await listen(PAGE_EVENT, (event) => {
        const payload = event?.payload || {};
        if (payload.from === currentLabel()) return;
        if (!getApp?.()?.pdfDocument) return;
        applyMainPageToSecondary(payload);
      }));
      unlistenFns.push(await listen(UI_EVENT, (event) => {
        applyRemoteUiState(event?.payload || {}).catch(() => {});
      }));
      unlistenFns.push(await listen(DOC_SAVED_EVENT, (event) => {
        const payload = event?.payload || {};
        if (payload.from === currentLabel()) return;
        const path = typeof payload.path === "string" ? payload.path : "";
        if (!path) return;
        try { onRemoteDocumentSaved?.(path, payload); } catch (error) { console.error(error); }
      }));
      unlistenFns.push(await listen(CLOSE_EVENT, async () => {
        try { await getWindowApi()?.getCurrentWindow?.().close(); } catch {}
      }));
      unlistenFns.push(await listen(REQUEST_EVENT, () => {
        sendStateToMain().catch(() => {});
        sendUiState("main").catch(() => {});
      }));
      unlistenFns.push(await listen(OPEN_EVENT, (event) => {
        const payload = event?.payload || {};
        const path = typeof payload.path === "string" ? payload.path : "";
        if (!path) return;
        try {
          const current = new URLSearchParams(globalThis.location?.search || "").get("open") || "";
          if (current === path) {
            sendStateToMain().catch(() => {});
            sendUiState("main").catch(() => {});
            return;
          }
        } catch {}
        window.location.href = `index.html?open=${encodeURIComponent(path)}&secondary=1`;
      }));
    } else {
      unlistenFns.push(await listen(PAGE_EVENT, (event) => {
        const payload = event?.payload || {};
        if (payload.from === currentLabel()) return;
        if (payload.from !== SECONDARY_LABEL) return;
        if (!getApp?.()?.pdfDocument) return;
        applySecondaryPageToMain(payload);
      }));
      unlistenFns.push(await listen(UI_EVENT, (event) => {
        const payload = event?.payload || {};
        if (payload.from === currentLabel()) return;
        if (payload.from !== SECONDARY_LABEL) return;
        applyRemoteUiState(payload).catch(() => {});
      }));
      unlistenFns.push(await listen(DOC_SAVED_EVENT, (event) => {
        const payload = event?.payload || {};
        if (payload.from === currentLabel()) return;
        if (payload.from !== SECONDARY_LABEL) return;
        const path = typeof payload.path === "string" ? payload.path : "";
        if (!path) return;
        try { onRemoteDocumentSaved?.(path, payload); } catch (error) { console.error(error); }
      }));
      unlistenFns.push(await listen(REQUEST_EVENT, () => {
        sendStateToSecondary().catch(() => {});
        if (secondaryLabel) sendUiState(secondaryLabel).catch(() => {});
      }));
      unlistenFns.push(await listen(LEAVE_HOME_EVENT, (event) => {
        const payload = event?.payload || {};
        if (payload.from !== SECONDARY_LABEL) return;
        try { onLeaveHomeRequested?.(payload); } catch (error) { console.error(error); }
      }));
      unlistenFns.push(await listen(OPEN_FILE_REQUEST_EVENT, (event) => {
        const payload = event?.payload || {};
        if (payload.from !== SECONDARY_LABEL) return;
        const path = typeof payload.path === "string" ? payload.path : "";
        if (!path) return;
        try { onOpenFileRequested?.(path, payload); } catch (error) { console.error(error); }
      }));
    }

    if (onBus) {
      const enforcePairBounds = () => {
        const viewer = getViewer?.();
        const pagesCount = viewer?.pagesCount || 0;
        if (!viewer || pagesCount <= 1) return;
        if (isSecondary) {
          const maxSecondary = pagesCount % 2 === 1 ? pagesCount - 1 : pagesCount;
          const clampedSecondary = Math.min(Math.max(2, viewer.currentPageNumber || 1), Math.max(2, maxSecondary));
          if (clampedSecondary !== viewer.currentPageNumber) {
            syncing = true;
            try { viewer.currentPageNumber = clampedSecondary; } finally { setTimeout(() => { syncing = false; }, 0); }
          }
        } else if (secondaryLabel) {
          const lastAlone = pagesCount % 2 === 1;
          const maxMain = lastAlone ? pagesCount : pagesCount - 1;
          const clampedMain = Math.min(Math.max(1, viewer.currentPageNumber || 1), maxMain);
          if (clampedMain !== viewer.currentPageNumber) {
            syncing = true;
            try { viewer.currentPageNumber = clampedMain; } finally { setTimeout(() => { syncing = false; }, 0); }
          }
        }
      };

      onBus("pagechanging", () => {
        if (syncing) return;
        if (isSecondary && handleSecondaryLastPageRequest()) return;
        if (isSecondary && secondaryBlank) return;
        enforcePairBounds();
        if (isSecondary) sendStateToMain().catch(() => {});
        else sendStateToSecondary().catch(() => {});
      });
      onBus("pagesinit", () => {
        if (syncing) return;
        if (isSecondary && handleSecondaryLastPageRequest()) return;
        enforcePairBounds();
        if (isSecondary) {
          sendStateToMain().catch(() => {});
          sendUiState("main").catch(() => {});
          emitTo("main", REQUEST_EVENT, { from: currentLabel() }).catch(() => {});
        } else {
          sendStateToSecondary().catch(() => {});
          sendUiState().catch(() => {});
        }
      });
      onBus("documentloaded", () => {
        if (syncing) return;
        setTimeout(() => {
          if (syncing) return;
          if (isSecondary && handleSecondaryLastPageRequest()) return;
          enforcePairBounds();
          if (isSecondary) {
            sendStateToMain().catch(() => {});
            sendUiState("main").catch(() => {});
            emitTo("main", REQUEST_EVENT, { from: currentLabel() }).catch(() => {});
          } else {
            sendStateToSecondary().catch(() => {});
            sendUiState().catch(() => {});
          }
        }, 300);
      });
    }

    if (isSecondary) {
      setTimeout(() => { emitTo("main", REQUEST_EVENT, { from: currentLabel() }).catch(() => {}); }, 800);
      setTimeout(() => { sendStateToMain().catch(() => {}); }, 1200);
      setTimeout(() => { sendUiState("main").catch(() => {}); }, 1400);
    }
  }

  const controller = {
    isSecondary,
    setup,
    toggleMultiWindow,
    // compatibility aliases
    toggleMultiMonitor: (opts) => toggleMultiWindow(opts),
    sendStateToSecondary,
    openFileInSecondary,
    requestOpenFileOnMain,
    closeSecondaryWindow,
    requestLeaveHomeFromMain,
    notifyDocumentSaved,
    broadcastUiState,
    sendUiState,
    isUiSyncing: () => uiSyncing > 0,
    isActive: () => !!secondaryLabel || isSecondary,
  };

  globalThis.__pdfMultiWindowInstalled = controller;
  globalThis.__pdfToggleMultiWindow = (opts) => controller.toggleMultiWindow(opts);
  // compatibility aliases
  globalThis.__pdfMultiMonitorInstalled = controller;
  globalThis.__pdfToggleMultiMonitor = (opts) => controller.toggleMultiWindow(opts);
  globalThis.__pdfSetMultiMonitorEnabled = () => {};
  return controller;
}

// compatibility alias
