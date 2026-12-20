import { t, onLanguageChange } from "./i18n.js";

export function installPowerSaving({ getFrame, doc = document }) {
  if (doc.__pdfAppPowerSaving) return doc.__pdfAppPowerSaving;
  const KEY = "pdfAppPowerSaving.v1";
  const win = doc.defaultView;
  const href = new URL("power-saving.css", doc.baseURI).href;
  let enabled = false;
  let watchedFrame = null;
  let drag = null;
  let suppressUntil = 0;

  try {
    enabled = win.localStorage.getItem(KEY) === "true";
  } catch {}

  const ensureStyles = (target) => {
    if (!target?.head || target.getElementById("pdfAppPowerSavingStyles")) return;
    const link = target.createElement("link");
    link.id = "pdfAppPowerSavingStyles";
    link.rel = "stylesheet";
    link.href = href;
    target.head.append(link);
  };

  const applyDoc = (target) => {
    if (!target?.documentElement) return;
    const value = enabled ? "on" : "off";
    if (target.documentElement.getAttribute("data-power-saving") !== value) {
      target.documentElement.setAttribute("data-power-saving", value);
    }
    ensureStyles(target);
  };

  const frameLoad = () => {
    try {
      applyDoc(resolveFrame()?.contentDocument);
    } catch (error) {
      console.warn("Failed to apply power saving mode", error);
    }
  };

  const resolveFrame = () => {
    try {
      const frame = typeof getFrame === "function" ? getFrame() : null;
      return frame && typeof frame === "object" ? frame : null;
    } catch {
      return null;
    }
  };

  const bindFrame = () => {
    const frame = resolveFrame();
    if (frame !== watchedFrame) {
      watchedFrame?.removeEventListener("load", frameLoad);
      watchedFrame = frame;
      watchedFrame?.addEventListener("load", frameLoad);
    }
    try { applyDoc(frame?.contentDocument); } catch (error) {
      console.warn("Failed to apply power saving mode", error);
    }
  };

  const sync = () => {
    const section = doc.getElementById("pdfPowerSavingSection");
    const heading = section?.querySelector("h3");
    const button = doc.getElementById("pdfPowerSavingSwitch");

    const setText = (element, key) => {
      if (!element) return;
      const value = t(key);
      if (element.textContent !== value) element.textContent = value;
    };

    setText(heading, "powerSavingLabel");

    if (button) {
      const checked = String(enabled);
      if (button.getAttribute("aria-checked") !== checked) {
        button.setAttribute("aria-checked", checked);
      }
    }
  };

  const setEnabled = (value) => {
    enabled = !!value;
    applyDoc(doc);
    bindFrame();
    sync();
    try {
      win.localStorage.setItem(KEY, String(enabled));
    } catch {}
  };

  const mount = () => {
    bindFrame();
    const dialog = doc.getElementById("pdfAppSettings");
    if (!dialog) return;
    if (doc.getElementById("pdfPowerSavingSection")) {
      sync();
      return;
    }
    const section = doc.createElement("section");
    section.id = "pdfPowerSavingSection";
    section.dataset.settingsCategory = "power";
    const row = doc.createElement("div");
    row.className = "powerSavingRow powerSavingHeadingRow";
    const heading = doc.createElement("h3");
    heading.id = "pdfPowerSavingHeading";
    const button = doc.createElement("button");
    button.id = "pdfPowerSavingSwitch";
    button.type = "button";
    button.setAttribute("role", "switch");
    button.setAttribute("aria-labelledby", heading.id);
    const thumb = doc.createElement("span");
    thumb.className = "powerSavingThumb";
    thumb.setAttribute("aria-hidden", "true");
    button.append(thumb);
    row.append(heading, button);
    section.append(row);

    const footer = dialog.querySelector("footer");
    const glassSection = doc.getElementById("pdfGlassEffectSection");
    if (glassSection?.nextSibling) dialog.insertBefore(section, glassSection.nextSibling);
    else if (footer) dialog.insertBefore(section, footer);
    else dialog.append(section);

    const clear = () => {
      const previous = drag;
      drag = null;
      button.style.removeProperty("--power-thumb-x");
      if (previous) {
        try { button.releasePointerCapture(previous.id); } catch {}
      }
    };

    button.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      drag = { id: event.pointerId, x: event.clientX, moved: false };
      try { button.setPointerCapture(event.pointerId); } catch {}
    });
    button.addEventListener("pointermove", (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x;
      if (Math.abs(dx) > 6) drag.moved = true;
      if (!drag.moved) return;
      if (event.cancelable) event.preventDefault();
      button.style.setProperty("--power-thumb-x", Math.max(0, Math.min(22, (enabled ? 22 : 0) + dx)) + "px");
    });
    button.addEventListener("pointerup", (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x;
      const moved = drag.moved;
      clear();
      if (moved) {
        suppressUntil = Date.now() + 450;
        setEnabled(dx >= 0);
      }
    });
    button.addEventListener("pointercancel", () => {
      if (drag?.moved) suppressUntil = Date.now() + 450;
      clear();
    });
    button.addEventListener("lostpointercapture", () => {
      if (drag) clear();
    });
    button.addEventListener("click", (event) => {
      if (event.detail > 0 && Date.now() < suppressUntil) {
        event.preventDefault();
        return;
      }
      setEnabled(!enabled);
    });

    sync();
  };

  const stopLanguageUpdates = onLanguageChange(sync);
  win.addEventListener("pagehide", stopLanguageUpdates, { once: true });

  applyDoc(doc);
  bindFrame();
  mount();

  win.addEventListener("pdf:settings-reset", () => {
    enabled = false;
    try { win.localStorage.removeItem(KEY); } catch {}
    applyDoc(doc);
    bindFrame();
    sync();
  });

  const controller = {
    get enabled() {
      return enabled;
    },
    setEnabled,
    mount,
  };

  doc.__pdfAppPowerSaving = controller;
  return controller;
}

export function installAnimationPreference({ getFrame, doc = document }) {
  if (doc.__pdfAppAnimations) return doc.__pdfAppAnimations;
  const KEY = "pdfAppAnimations.v1";
  const win = doc.defaultView;
  const href = new URL("power-saving.css", doc.baseURI).href;
  let enabled = true;
  let watchedFrame = null;
  let drag = null;
  let suppressUntil = 0;

  try {
    const raw = win.localStorage.getItem(KEY);
    if (raw === "false") enabled = false;
    else if (raw === "true") enabled = true;
  } catch {}

  const ensureStyles = (target) => {
    if (!target?.head || target.getElementById("pdfAppPowerSavingStyles")) return;
    const link = target.createElement("link");
    link.id = "pdfAppPowerSavingStyles";
    link.rel = "stylesheet";
    link.href = href;
    target.head.append(link);
  };

  const applyDoc = (target) => {
    if (!target?.documentElement) return;
    const value = enabled ? "on" : "off";
    if (target.documentElement.getAttribute("data-animations") !== value) {
      target.documentElement.setAttribute("data-animations", value);
    }
    ensureStyles(target);
  };

  const resolveFrame = () => {
    try {
      const frame = typeof getFrame === "function" ? getFrame() : null;
      return frame && typeof frame === "object" ? frame : null;
    } catch {
      return null;
    }
  };

  const frameLoad = () => {
    try { applyDoc(resolveFrame()?.contentDocument); } catch (error) {
      console.warn("Failed to apply animation preference", error);
    }
  };

  const bindFrame = () => {
    const frame = resolveFrame();
    if (frame !== watchedFrame) {
      watchedFrame?.removeEventListener("load", frameLoad);
      watchedFrame = frame;
      watchedFrame?.addEventListener("load", frameLoad);
    }
    try { applyDoc(frame?.contentDocument); } catch (error) {
      console.warn("Failed to apply animation preference", error);
    }
  };

  const isPowerSavingActive = () => doc.documentElement.getAttribute("data-power-saving") === "on";
  const sync = () => {
    const section = doc.getElementById("pdfAnimationSection");
    const heading = section?.querySelector("h3");
    const button = doc.getElementById("pdfAnimationSwitch");
    const forcedOff = isPowerSavingActive();
    if (heading) {
      heading.textContent = t("animationHeading");
      heading.style.color = forcedOff ? "#98a2b3" : "";
    }
    if (button) {
      const effective = enabled && !forcedOff;
      const checked = String(effective);
      if (button.getAttribute("aria-checked") !== checked) button.setAttribute("aria-checked", checked);
      button.disabled = forcedOff;
      button.setAttribute("aria-disabled", String(forcedOff));
      const reason = forcedOff ? t("settingDisabledByPowerSaving") : "";
      if (button.title !== reason) button.title = reason;
      const row = button.closest(".powerSavingRow");
      if (row) {
        row.classList.toggle("is-setting-disabled", forcedOff);
        if (row.title !== reason) row.title = reason;
      }
    }
  };

  const setEnabled = (value) => {
    enabled = !!value;
    applyDoc(doc);
    bindFrame();
    sync();
    try { win.localStorage.setItem(KEY, String(enabled)); } catch {}
  };

  const mount = () => {
    bindFrame();
    const dialog = doc.getElementById("pdfAppSettings");
    if (!dialog) return;
    if (doc.getElementById("pdfAnimationSection")) { sync(); return; }
    const section = doc.createElement("section");
    section.id = "pdfAnimationSection";
    section.dataset.settingsCategory = "appearance";
    const row = doc.createElement("div");
    row.className = "powerSavingRow powerSavingHeadingRow";
    const heading = doc.createElement("h3");
    heading.id = "pdfAnimationHeading";
    const button = doc.createElement("button");
    button.id = "pdfAnimationSwitch";
    button.type = "button";
    button.setAttribute("role", "switch");
    button.setAttribute("aria-labelledby", heading.id);
    const thumb = doc.createElement("span");
    thumb.className = "powerSavingThumb";
    thumb.setAttribute("aria-hidden", "true");
    button.append(thumb);
    row.append(heading, button);
    section.append(row);

    const powerSavingSection = doc.getElementById("pdfPowerSavingSection");
    const footer = dialog.querySelector("footer");
    if (powerSavingSection?.nextSibling) dialog.insertBefore(section, powerSavingSection.nextSibling);
    else if (powerSavingSection) dialog.insertBefore(section, footer);
    else if (footer) dialog.insertBefore(section, footer);
    else dialog.append(section);

    const clear = () => {
      const previous = drag;
      drag = null;
      button.style.removeProperty("--power-thumb-x");
      if (previous) { try { button.releasePointerCapture(previous.id); } catch {} }
    };
    button.addEventListener("pointerdown", (event) => {
      if (button.disabled || event.button !== 0) return;
      drag = { id: event.pointerId, x: event.clientX, moved: false };
      try { button.setPointerCapture(event.pointerId); } catch {}
    });
    button.addEventListener("pointermove", (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x;
      if (Math.abs(dx) > 6) drag.moved = true;
      if (!drag.moved) return;
      if (event.cancelable) event.preventDefault();
      button.style.setProperty("--power-thumb-x", Math.max(0, Math.min(22, (enabled ? 22 : 0) + dx)) + "px");
    });
    button.addEventListener("pointerup", (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x;
      const moved = drag.moved;
      clear();
      if (moved) { suppressUntil = Date.now() + 450; setEnabled(dx >= 0); }
    });
    button.addEventListener("pointercancel", () => { if (drag?.moved) suppressUntil = Date.now() + 450; clear(); });
    button.addEventListener("lostpointercapture", () => { if (drag) clear(); });
    button.addEventListener("click", (event) => {
      if (button.disabled) return;
      if (event.detail > 0 && Date.now() < suppressUntil) { event.preventDefault(); return; }
      setEnabled(!enabled);
    });

    sync();
  };

  const stopLanguageUpdates = onLanguageChange(() => {
    sync();
  });
  const powerSavingObserver = new MutationObserver(() => sync());
  powerSavingObserver.observe(doc.documentElement, { attributes: true, attributeFilter: ["data-power-saving"] });
  win.addEventListener("pagehide", () => {
    stopLanguageUpdates();
    powerSavingObserver.disconnect();
  }, { once: true });

  applyDoc(doc);
  bindFrame();
  mount();
  const status = doc.getElementById("pdfAnimationStatus");

  win.addEventListener("pdf:settings-reset", () => {
    enabled = true;
    try { win.localStorage.removeItem(KEY); } catch {}
    applyDoc(doc);
    bindFrame();
    sync();
  });

  const controller = { get enabled() { return enabled; }, setEnabled, mount };
  doc.__pdfAppAnimations = controller;
  return controller;
}
