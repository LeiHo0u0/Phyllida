import { t, onLanguageChange } from "./i18n.js";

export function installFontSize({ getFrame, doc = document } = {}) {
  if (doc.__pdfAppFontSize) return doc.__pdfAppFontSize;
  const KEY = "pdfAppFontSize.v1";
  const win = doc.defaultView;
  const href = new URL("font-size.css", doc.baseURI).href;
  const OPTIONS = ["small", "normal", "large", "xlarge"];
  const OPTION_LABEL_KEYS = {
    small: "uiFontSizeSmall",
    normal: "uiFontSizeNormal",
    large: "uiFontSizeLarge",
    xlarge: "uiFontSizeExtraLarge",
  };
  let size = "normal";
  let watchedFrame = null;
  let ui = null;

  try {
    const saved = win.localStorage.getItem(KEY);
    if (OPTIONS.includes(saved)) size = saved;
  } catch {}

  const ensureStyles = (target) => {
    if (!target?.head || target.getElementById("pdfAppFontSizeStyles")) return;
    const link = target.createElement("link");
    link.id = "pdfAppFontSizeStyles";
    link.rel = "stylesheet";
    link.href = href;
    target.head.append(link);
  };

  const applyDoc = (target) => {
    if (!target?.documentElement) return;
    if (target.documentElement.getAttribute("data-ui-font-size") !== size) {
      target.documentElement.setAttribute("data-ui-font-size", size);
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
    try { applyDoc(resolveFrame()?.contentDocument); } catch {}
  };

  const bindFrame = () => {
    const frame = resolveFrame();
    if (frame !== watchedFrame) {
      watchedFrame?.removeEventListener("load", frameLoad);
      watchedFrame = frame;
      watchedFrame?.addEventListener("load", frameLoad);
    }
    try { applyDoc(frame?.contentDocument); } catch {}
  };

  const sizeToIndex = (value) => {
    const idx = OPTIONS.indexOf(value);
    return idx >= 0 ? idx : 1;
  };

  const indexToSize = (idx) => {
    const n = Number(idx);
    const clamped = Number.isFinite(n)
      ? Math.min(OPTIONS.length - 1, Math.max(0, Math.round(n)))
      : 1;
    return OPTIONS[clamped] || "normal";
  };

  const currentLabel = () => t(OPTION_LABEL_KEYS[size] || "uiFontSizeNormal");

  const sync = () => {
    applyDoc(doc);
    bindFrame();
    if (!ui) return;
    if (ui.heading.textContent !== t("uiFontSizeHeading")) ui.heading.textContent = t("uiFontSizeHeading");
    if (ui.label.textContent !== t("uiFontSizeLabel")) ui.label.textContent = t("uiFontSizeLabel");
    const idx = String(sizeToIndex(size));
    if (ui.slider.value !== idx) ui.slider.value = idx;
    const label = currentLabel();
    if (ui.value.textContent !== label) ui.value.textContent = label;
    ui.slider.setAttribute("aria-valuetext", label);
    ui.slider.setAttribute("aria-label", t("uiFontSizeLabel"));
  };

  const setSize = (value) => {
    const next = OPTIONS.includes(value) ? value : "normal";
    size = next;
    try { win.localStorage.setItem(KEY, size); } catch {}
    sync();
  };

  const mount = () => {
    applyDoc(doc);
    bindFrame();
    const dialog = doc.getElementById("pdfAppSettings");
    if (!dialog) return;
    if (ui?.section.isConnected) {
      sync();
      return;
    }
    const section = doc.createElement("section");
    section.id = "pdfFontSizeSection";
    section.dataset.settingsCategory = "language";
    const heading = doc.createElement("h3");
    const row = doc.createElement("div");
    row.className = "fontSizeRow";
    const labelWrap = doc.createElement("div");
    labelWrap.className = "fontSizeLabelWrap";
    const label = doc.createElement("span");
    label.id = "pdfFontSizeLabel";
    const value = doc.createElement("span");
    value.className = "fontSizeValue";
    value.id = "pdfFontSizeValue";
    labelWrap.append(label, value);
    const slider = doc.createElement("input");
    slider.type = "range";
    slider.id = "pdfFontSizeSlider";
    slider.min = "0";
    slider.max = String(OPTIONS.length - 1);
    slider.step = "1";
    slider.value = String(sizeToIndex(size));
    slider.setAttribute("aria-labelledby", label.id);
    const marks = doc.createElement("div");
    marks.className = "fontSizeMarks";
    marks.setAttribute("aria-hidden", "true");
    for (const opt of OPTIONS) {
      const mark = doc.createElement("span");
      mark.dataset.size = opt;
      mark.textContent = t(OPTION_LABEL_KEYS[opt]);
      marks.append(mark);
    }
    row.append(labelWrap, slider, marks);
    section.append(heading, row);

    // Insert near appearance/language settings if possible
    const insertBefore = dialog.querySelector("#pdfLanguageSection, #pdfQuickFlipSection, #pdfAutoSaveSection, footer, .settingsStatus") || null;
    dialog.insertBefore(section, insertBefore);

    ui = { section, heading, label, value, slider, marks };
    slider.addEventListener("input", () => {
      setSize(indexToSize(slider.value));
    });
    slider.addEventListener("change", () => {
      setSize(indexToSize(slider.value));
    });
    sync();
  };

  const stopLanguageUpdates = onLanguageChange(() => {
    // update mark labels
    if (ui?.marks) {
      const spans = ui.marks.querySelectorAll("span[data-size]");
      for (const span of spans) {
        const opt = span.dataset.size;
        if (opt && OPTION_LABEL_KEYS[opt]) span.textContent = t(OPTION_LABEL_KEYS[opt]);
      }
    }
    sync();
  });
  win.addEventListener("pagehide", stopLanguageUpdates, { once: true });

  applyDoc(doc);
  bindFrame();

  win.addEventListener("pdf:settings-reset", () => {
    size = "normal";
    try { win.localStorage.removeItem(KEY); } catch {}
    applyDoc(doc);
    bindFrame();
    sync();
  });

  const controller = { mount, setSize, get size() { return size; } };
  doc.__pdfAppFontSize = controller;
  return controller;
}
