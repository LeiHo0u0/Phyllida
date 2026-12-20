import { getLanguage, onLanguageChange } from "./i18n.js";
import cantonese from "./locales/yue-Hant.js";
import writtenChinese from "./locales/zh-Hant.js";
import english from "./locales/en.js";
const dictionaries = {
  "yue-Hant": cantonese["object-menu"],
  "zh-Hant": writtenChinese["object-menu"],
  en: english["object-menu"],
};
const t = (key, values = {}) => (dictionaries[getLanguage()] || cantonese)[key]
  .replace(/\{(\w+)\}/g, (match, field) => Object.hasOwn(values, field) ? String(values[field]) : match);
const managerFor = app => app?.pdfViewer?._layerProperties?.annotationEditorUIManager;
const live = (selection, getApp) => !!selection?.manager && selection.document === getApp()?.pdfDocument &&
  selection.manager === managerFor(getApp()) && selection.editor?.editorType === "freetext" &&
  !selection.editor.deleted && !!selection.editor.parent && !!selection.editor.div?.isConnected;
export function readTextProperties(editor, types) {
  const names = ["serialize", "updateParams", "addCommands", "enableEditMode", "disableEditMode", "commit",
    "isInEditMode", "addToAnnotationStorage", "fixAndSetPosition", "translationDone", "drag"];
  if (editor?.editorType !== "freetext" || !editor.editorDiv || names.some(name => typeof editor[name] !== "function") ||
    types?.FREETEXT_COLOR === undefined || types?.FREETEXT_SIZE === undefined || editor.isInEditMode())
    throw new Error("TEXT_PROPERTY_INTERFACE");
  const values = new Map(editor.propertiesToUpdate || []), data = editor.serialize(true);
  let color = values.get(types.FREETEXT_COLOR);
  if (typeof color === "string" && /^#[\da-f]{3}$/i.test(color)) color = "#" + [...color.slice(1)].map(c => c+c).join("");
  const fontSize = values.get(types.FREETEXT_SIZE);
  if (typeof data?.value !== "string" || !data.value.trim() || typeof color !== "string" ||
    !/^#[\da-f]{6}$/i.test(color) || !Number.isFinite(fontSize) || fontSize <= 0)
    throw new Error("TEXT_PROPERTY_VALUE");
  return { text: data.value, color: color.toLowerCase(), fontSize,
    colorType: types.FREETEXT_COLOR, sizeType: types.FREETEXT_SIZE };
}
const position = editor => ({ x: editor.x, y: editor.y });
const place = (editor, state) => {
  editor.x = state.x; editor.y = state.y;
  editor.fixAndSetPosition(); editor.translationDone();
};
function quietFocus(editor, action) {
  const restorers = [];
  const replace = (object, key, value) => {
    const descriptor = Object.getOwnPropertyDescriptor(object, key);
    object[key] = value;
    restorers.push(() => { if (descriptor) Object.defineProperty(object, key, descriptor); else delete object[key]; });
  };
  try {
    replace(editor, "_focusEventsAllowed", false);
    for (const div of new Set([editor.div, editor.editorDiv])) if (typeof div.focus === "function") replace(div, "focus", () => {});
    return action();
  } finally { for (const restore of restorers.reverse()) restore(); }
}
function setNativeText(editor, doc, text) {
  if (!editor.isInEditMode() && editor.enableEditMode() === false) throw new Error("TEXT_EDIT_MODE");
  const lines = text.split("\n").map(line => {
    const div = doc.createElement("div");
    div.append(line ? doc.createTextNode(line.replaceAll(" ", "\xa0")) : doc.createElement("br"));
    return div;
  });
  editor.editorDiv.replaceChildren(...lines);
  editor.commit();
}
export function commitTextProperties({ selection, doc, types, getApp, text, color, fontSize, onChange }) {
  if (!live(selection, getApp)) throw new Error("TEXT_PROPERTY_STALE");
  const editor = selection.editor, before = readTextProperties(editor, types), beforePosition = position(editor);
  if (typeof text !== "string" || !text.trim() || text.length > Math.max(100000, before.text.length) ||
    typeof color !== "string" || !/^#[\da-f]{6}$/i.test(color) || !Number.isFinite(fontSize) || fontSize <= 0 ||
    fontSize > Math.max(256, before.fontSize) || !Object.values(beforePosition).every(Number.isFinite))
    throw new Error("TEXT_PROPERTY_INVALID");
  const normalized = text.replace(/\r\n?/g, "\n");
  const content = normalized === before.text ? before.text : normalized.trimEnd();
  color = color.toLowerCase();
  const contentChanged = content !== before.text, sizeChanged = Math.abs(fontSize - before.fontSize) > 1e-8;
  const colorChanged = color !== before.color;
  if (!contentChanged && !sizeChanged && !colorChanged) return false;
  if (typeof selection.manager.addCommands !== "function") throw new Error("TEXT_PROPERTY_UNDO");
  const descriptor = Object.getOwnPropertyDescriptor(editor, "addCommands");
  const commands = []; let recording = true, afterPosition;
  const update = () => {
    editor.addToAnnotationStorage();
    for (const command of commands) command.post?.();
    onChange?.();
  };
  quietFocus(editor, () => {
    try {
      editor.addCommands = options => {
        if (typeof options?.cmd !== "function" || typeof options.undo !== "function") throw new Error("TEXT_PROPERTY_COMMAND");
        if (recording) commands.push(options);
        if (options.mustExec) options.cmd();
      };
      editor.drag(0, 0);
      const expectOne = action => {
        const count = commands.length; action();
        if (commands.length !== count + 1) throw new Error("TEXT_PROPERTY_COMMAND_COUNT");
      };
      if (contentChanged) expectOne(() => setNativeText(editor, doc, content));
      if (sizeChanged) expectOne(() => editor.updateParams(before.sizeType, fontSize));
      if (colorChanged) expectOne(() => editor.updateParams(before.colorType, color));
      afterPosition = position(editor);
      if (!Object.values(afterPosition).every(Number.isFinite)) throw new Error("TEXT_PROPERTY_GEOMETRY");
      recording = false;
      for (const command of commands.slice().reverse()) command.undo();
      place(editor, beforePosition); editor.addToAnnotationStorage();
    } catch (error) {
      recording = false;
      for (const command of commands.slice().reverse()) {
        try { command.undo(); } catch (rollback) { console.error("Text preview rollback failed", rollback); }
      }
      try {
        setNativeText(editor, doc, before.text);
        editor.updateParams(before.sizeType, before.fontSize);
        editor.updateParams(before.colorType, before.color);
        place(editor, beforePosition); editor.addToAnnotationStorage();
      } catch (rollback) { console.error("Text restoration failed", rollback); }
      throw error;
    } finally {
      if (descriptor) Object.defineProperty(editor, "addCommands", descriptor); else delete editor.addCommands;
    }
  });
  const undo = () => {
    if (!live(selection, getApp)) return;
    quietFocus(editor, () => {
      for (const command of commands.slice().reverse()) command.undo();
      place(editor, beforePosition); update();
    });
  };
  const cmd = () => {
    if (!live(selection, getApp)) return;
    quietFocus(editor, () => {
      let attempted = 0;
      try {
        for (const command of commands) { attempted++; command.cmd(); }
        place(editor, afterPosition); update();
      } catch (error) {
        for (const command of commands.slice(0, attempted).reverse()) {
          try { command.undo(); } catch (rollback) { console.error("Text apply rollback failed", rollback); }
        }
        try { place(editor, beforePosition); editor.addToAnnotationStorage(); } catch (rollback) { console.error(rollback); }
        throw error;
      }
    });
  };
  try { selection.manager.addCommands({ cmd, undo, mustExec: true }); }
  catch (error) { try { undo(); } catch (rollback) { console.error("Text history rollback failed", rollback); } throw error; }
  return true;
}

export function installTextPropertyPopover({ doc, getApp, canEdit, beforeEdit, notify, onChange }) {
  if (doc.__pdfTextPropertyPopover) return doc.__pdfTextPropertyPopover;
  const win = doc.defaultView, cleanups = [];
  let selected = null, destroyed = false;
  const types = () => win.pdfjsLib?.AnnotationEditorParamsType;
  const listen = (where, name, callback, options) => {
    where.addEventListener(name, callback, options); cleanups.push(() => where.removeEventListener(name, callback, options));
  };
  if (!doc.getElementById("pdfTextPropertyStyles")) {
    const link = doc.createElement("link"); link.id = "pdfTextPropertyStyles"; link.rel = "stylesheet";
    link.href = new URL("./text-properties.css", import.meta.url).href; doc.head.append(link);
  }
  const popup = doc.createElement("form"); popup.id = "pdfTextPropertyPopover"; popup.hidden = true;
  popup.setAttribute("role", "dialog"); popup.setAttribute("aria-modal", "false");
  const title = doc.createElement("h3"); title.id = "pdfTextPropertyTitle"; popup.setAttribute("aria-labelledby", title.id);
  const textLabel = doc.createElement("label"), colorLabel = doc.createElement("label"), sizeLabel = doc.createElement("label");
  const textName = doc.createElement("span"), colorName = doc.createElement("span"), sizeName = doc.createElement("span");
  const textInput = doc.createElement("textarea"); textInput.rows = 5; textInput.required = true;
  const colorInput = doc.createElement("input"); colorInput.type = "color";
  const sizeInput = doc.createElement("input"); sizeInput.type = "number"; sizeInput.step = "any"; sizeInput.required = true;
  textLabel.append(textName, textInput); colorLabel.append(colorName, colorInput); sizeLabel.append(sizeName, sizeInput);
  const actions = doc.createElement("div"), apply = doc.createElement("button"), cancel = doc.createElement("button");
  apply.type = "submit"; cancel.type = "button"; actions.append(apply, cancel);
  popup.append(title, textLabel, colorLabel, sizeLabel, actions); doc.body.append(popup);
  const close = () => { popup.hidden = true; selected = null; };
  const translate = () => {
    title.textContent = t("textPropertyTitle"); textName.textContent = t("textContent");
    colorName.textContent = t("propertyColor"); sizeName.textContent = t("textFontSize");
    textInput.setAttribute("aria-label", t("textContent")); colorInput.setAttribute("aria-label", t("propertyColor"));
    sizeInput.setAttribute("aria-label", t("textFontSize")); apply.textContent = t("propertyApply"); cancel.textContent = t("propertyCancel");
  };
  const supported = selection => {
    if (destroyed || !canEdit() || !live(selection, getApp)) return false;
    try { readTextProperties(selection.editor, types()); return true; } catch { return false; }
  };
  const open = selection => {
    close(); if (!supported(selection)) throw new Error(t("textPropertyUnavailable"));
    const values = readTextProperties(selection.editor, types()); selected = selection; translate();
    textInput.value = values.text; textInput.maxLength = Math.max(100000, values.text.length);
    colorInput.value = values.color; sizeInput.value = String(values.fontSize);
    sizeInput.min = String(Math.min(1, values.fontSize)); sizeInput.max = String(Math.max(256, values.fontSize));
    popup.hidden = false;
    const rect = popup.getBoundingClientRect(), anchor = selection.editor.div.getBoundingClientRect();
    const x = Number.isFinite(selection.x) ? selection.x : anchor.left, y = Number.isFinite(selection.y) ? selection.y : anchor.bottom;
    popup.style.left = Math.max(8, Math.min(x, win.innerWidth - rect.width - 8)) + "px";
    popup.style.top = Math.max(8, Math.min(y, win.innerHeight - rect.height - 8)) + "px";
    textInput.focus({ preventScroll: true });
  };
  translate(); listen(cancel, "click", close);
  listen(popup, "submit", event => {
    event.preventDefault(); event.stopPropagation();
    try {
      if (!supported(selected)) throw new Error(t("textPropertyUnavailable"));
      if (beforeEdit?.() === false) return;
      const size = Number(sizeInput.value);
      if (!textInput.value.trim() || !sizeInput.value.trim() || !Number.isFinite(size) ||
        size < Number(sizeInput.min) || size > Number(sizeInput.max)) throw new Error(t("textPropertyInvalid"));
      const changed = commitTextProperties({ selection: selected, doc, types: types(), getApp,
        text: textInput.value, color: colorInput.value, fontSize: size, onChange });
      close(); if (changed) notify(t("textPropertyChanged"), 3000);
    } catch (error) {
      console.error("Text property action failed", error);
      notify(t("textPropertyFailed", { error: String(error?.message || error) }), 6000);
    }
  });
  listen(popup, "click", event => event.stopPropagation());
  listen(win, "pointerdown", event => { if (!popup.contains(event.target)) close(); }, true);
  listen(win, "keydown", event => {
    if (popup.hidden) return;
    if (popup.contains(event.target)) event.stopImmediatePropagation();
    // Escape closes the popover even when focus has moved outside it.
    if (event.key === "Escape") { event.preventDefault(); close(); }
  }, true);
  listen(doc, "scroll", close, true); listen(win, "resize", close);
  listen(win, "blur", () => { if (!selected || !live(selected, getApp)) close(); });
  const outer = globalThis.document; if (outer && outer !== doc) listen(outer, "pointerdown", close, true);
  const bus = getApp()?.eventBus;
  for (const name of ["pagesdestroy", "documentloaded", "scalechanging", "rotationchanging"]) {
    bus?.on(name, close); cleanups.push(() => bus?.off(name, close));
  }
  const unsubscribe = onLanguageChange(() => { close(); translate(); });
  const controller = { open, close, canEdit: supported, destroy() {
    if (destroyed) return; destroyed = true; close();
    if (typeof unsubscribe === "function") unsubscribe();
    for (const cleanup of cleanups.reverse()) cleanup();
    popup.remove(); delete doc.__pdfTextPropertyPopover;
  } };
  doc.__pdfTextPropertyPopover = controller;
  listen(win, "pagehide", () => controller.destroy(), { once: true }); return controller;
}
