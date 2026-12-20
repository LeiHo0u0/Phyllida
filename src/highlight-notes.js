import { getLanguage, onLanguageChange } from "./i18n.js";
import cantonese from "./locales/yue-Hant.js";
import writtenChinese from "./locales/zh-Hant.js";
import english from "./locales/en.js";
const noteMessages = {
  "yue-Hant": cantonese["highlight-note"],
  "zh-Hant": writtenChinese["highlight-note"],
  en: english["highlight-note"],
};
const t = key => (noteMessages[getLanguage()] || cantonese)[key];

// Highlight note cards for the bundled PDF.js 6.5.438.
export function installHighlightNotes({ doc, getApp, canInteract, reportError, onChange }) {
  const win = doc.defaultView;
  const root = doc.documentElement;
  root.classList.add('custom-highlight-notes');
  const card = doc.createElement('section');
  card.id = 'customHighlightNote';
  card.hidden = true;
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', t("noteTitle"));
  const header = doc.createElement('div');
  header.className = 'noteHeading';
  const title = doc.createElement('strong');
  title.textContent = t("noteTitle");
  const closeButton = doc.createElement('button');
  closeButton.type = 'button';
  closeButton.textContent = '×';
  closeButton.setAttribute('aria-label', t("noteCloseApply"));
  header.append(title, closeButton);
  const input = doc.createElement('textarea');
  input.setAttribute('aria-label', t("noteContent"));
  input.placeholder = t("notePlaceholder");
  input.rows = 5;
  const status = doc.createElement('p');
  status.className = 'noteStatus';
  status.setAttribute('aria-live', 'polite');
  card.append(header, input, status);
  doc.body.append(card);
  let current = null, pinned = false, baseline = '', documentRef = null;
  let suppressedKey = null, pending = null, down = null, hideTimer = null;
  let lastHover = null, hoverFrame = 0;
  let noteStatusKey = null, destroyed = false;
  const cleanups = [];
  const listen = (target, type, fn, options) => {
    if (!target?.addEventListener) return;
    target.addEventListener(type, fn, options);
    cleanups.push(() => target.removeEventListener(type, fn, options));
  };
  const noteColors = installHighlightNoteColors({ doc, card });
  const setNoteStatus = key => { noteStatusKey = key; status.textContent = key ? t(key) : ""; };
  function renderNoteLanguage() {
    if (destroyed) return;
    card.setAttribute("aria-label", t("noteTitle"));
    title.textContent = t("noteTitle");
    closeButton.setAttribute("aria-label", t("noteCloseApply"));
    input.setAttribute("aria-label", t("noteContent"));
    input.placeholder = t(pinned ? "notePlaceholder" : "noteClickAdd");
    setNoteStatus(noteStatusKey || (pinned ? "noteEditingHelp" : input.value ? "noteClickEdit" : "noteClickAdd"));
    if (current && !card.hidden) { noteColors.refresh(current, app()); position(current); }
  }

  const app = () => getApp();
  const manager = () => app()?.pdfViewer?._layerProperties?.annotationEditorUIManager;
  const fail = error => { if (!destroyed) reportError(error); };
  const text = target => {
    if (target.editor) {
      const value = target.editor.comment;
      return value && !value.deleted ? value.text || '' : '';
    }
    const storage = app().pdfDocument.annotationStorage;
    const editor = storage.getEditor(target.annotation.data.id);
    if (editor) {
      const value = editor.comment;
      return value && !value.deleted ? value.text || '' : '';
    }
    const raw = storage.getRawValue('pdfjs_internal_editor_' + target.annotation.data.id);
    if (raw?.popup) return raw.popup.deleted ? '' : raw.popup.contents || '';
    return target.annotation.commentText || '';
  };
  const write = (target, value) => {
    if (target.editor) {
      target.editor.comment = value || null;
      target.editor.addToAnnotationStorage();
    } else {
      target.annotation.commentText = value;
    }
  };
  const flush = () => {
    if (destroyed || !current || !pinned || input.value === baseline) return true;
    if (documentRef !== app()?.pdfDocument) {
      throw new Error(t("noteDocumentChanged"));
    }
    const target = current;
    const before = text(target), after = input.value;
    const m = manager();
    if (!m?.addCommands) throw new Error(t("noteUndoUnavailable"));
    const previousComment = target.editor?.comment;
    const updateStatus = () => {
      if (destroyed) return;
      if (current?.key === target.key) {
        input.value = baseline = text(target);
        setNoteStatus("noteApplied");
      }
      onChange?.();
    };
    const cmd = () => { write(target, after); updateStatus(); };
    const undo = () => {
      if (
        target.editor &&
        previousComment &&
        !previousComment.deleted
      ) {
        target.editor.comment = previousComment;
        target.editor.addToAnnotationStorage();
      } else {
        write(target, before);
      }

      updateStatus();
    };
    if (before !== after) m.addCommands({ cmd, undo, mustExec: true });
    baseline = input.value = after;
    setNoteStatus("noteApplied");
    return true;
  };
  const close = (commit = true, suppress = false) => {
    clearTimeout(hideTimer);
    hideTimer = null;
    if (commit) {
      try { flush(); } catch (error) { fail(error); return false; }
    }
    if (suppress && current) suppressedKey = current.key;
    current = null; pinned = false; baseline = ''; documentRef = null;
    card.hidden = true; noteStatusKey = null;
    return true;
  };
  const position = target => {
    const anchor = target.anchor();
    const box = card.getBoundingClientRect();
    const margin = 10;
    let x = anchor.right + 10;
    if (x + box.width > win.innerWidth - margin) x = anchor.left - box.width - 10;
    x = Math.max(margin, Math.min(x, win.innerWidth - box.width - margin));
    const y = Math.max(margin, Math.min(anchor.top, win.innerHeight - box.height - margin));
    card.style.left = Math.round(x) + 'px';
    card.style.top = Math.round(y) + 'px';
  };
  const open = (target, pin) => {
    if (destroyed) return;
    clearTimeout(hideTimer);
    if (current?.key !== target.key && !close()) return;
    if (current?.key === target.key && pinned && !pin) return;
    const changed = current?.key !== target.key;
    current = target; pinned = pin;
    documentRef = app().pdfDocument;
    if (changed || input.readOnly) input.value = baseline = text(target);
    input.readOnly = !pin;
    input.placeholder = pin ? t("notePlaceholder") : t("noteClickAdd");
    setNoteStatus(pin ? "noteEditingHelp" : input.value ? "noteClickEdit" : "noteClickAdd");
    noteColors.refresh(target, app());
    card.hidden = false;
    card.classList.toggle('pinned', pin);
    position(target);
    if (pin) input.focus({ preventScroll: true });
  };
  const inPolygon = (x, y, points) => {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [xi, yi] = points[i], [xj, yj] = points[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  const geometryHit = (data, pageView, page, x, y) => {
    const r = page.getBoundingClientRect(), vp = pageView.viewport;
    const sx = page.clientWidth / vp.width, sy = page.clientHeight / vp.height;
    const point = vp.convertToPdfPoint(
      (x - r.left - page.clientLeft) / sx,
      (y - r.top - page.clientTop) / sy
    );
    let shapes = 0;
    const quads = data.quadPoints || [];
    for (let i = 0; i + 7 < quads.length; i += 8) {
      shapes++;
      if (inPolygon(...point, [[quads[i], quads[i+1]], [quads[i+2], quads[i+3]],
          [quads[i+6], quads[i+7]], [quads[i+4], quads[i+5]]])) return true;
    }
    for (const path of data.outlines?.points || []) {
      if (!path || path.length < 6) continue;
      const points = [];
      for (let i = 0; i + 1 < path.length; i += 2) points.push([path[i], path[i+1]]);
      shapes++;
      if (inPolygon(...point, points)) return true;
    }
    if (shapes) return false;
    const rect = data.rect;
    return !!rect && point[0] >= Math.min(rect[0], rect[2]) &&
      point[0] <= Math.max(rect[0], rect[2]) &&
      point[1] >= Math.min(rect[1], rect[3]) && point[1] <= Math.max(rect[1], rect[3]);
  };
  const hit = (x, y, element) => {
    const page = element?.closest?.('.page');
    if (!page || !app()?.pdfDocument) return null;
    if (element.closest?.('a, input, textarea, button, select, [contenteditable="true"]')) return null;
    const index = Number(page.dataset.pageNumber) - 1;
    const view = app().pdfViewer.getPageView(index);
    if (!view?.viewport) return null;
    const storage = app().pdfDocument.annotationStorage;
    const ids = new Set(), targets = [];
    const anchorFromData = data => {
      const pageRect = page.getBoundingClientRect();
      const vp = view.viewport;
      const rect = data.rect;

      if (!rect || rect.length < 4) {
        throw new Error(t("noteInvalidBounds"));
      }

      // This build supports point conversion, not rectangle conversion.
      // Convert the four corners, then compute the on-screen bounding box.
      const corners = [
        vp.convertToViewportPoint(rect[0], rect[1]),
        vp.convertToViewportPoint(rect[2], rect[1]),
        vp.convertToViewportPoint(rect[2], rect[3]),
        vp.convertToViewportPoint(rect[0], rect[3]),
      ];

      const xs = corners.map(point => point[0]);
      const ys = corners.map(point => point[1]);

      const scaleX = page.clientWidth / vp.width;
      const scaleY = page.clientHeight / vp.height;

      const originX = pageRect.left + page.clientLeft;
      const originY = pageRect.top + page.clientTop;

      return {
        left: originX + Math.min(...xs) * scaleX,
        right: originX + Math.max(...xs) * scaleX,
        top: originY + Math.min(...ys) * scaleY,
        bottom: originY + Math.max(...ys) * scaleY,
      };
    };
    const addEditor = editor => {
      if (!editor || editor.deleted || editor.editorType !== 'highlight' || ids.has(editor.id)) return;
      ids.add(editor.id);
      if (editor.annotationElementId) ids.add(editor.annotationElementId);
      // HighlightEditor.serialize(true) deliberately returns null in this build.
      const data = editor.serialize() || { rect: editor.getPDFRect() };
      if (!data?.rect) return;
      targets.push({ key: 'editor:' + editor.id, editor, data,
        order: Number(editor.div?.style.zIndex) || 0,
        anchor: () => anchorFromData({ rect: editor.getPDFRect() }) });
    };
    for (const editor of manager()?.getEditors(index) || []) addEditor(editor);
    const layer = view.annotationLayer?.annotationLayer;
    for (const annotation of layer?.getEditableAnnotations?.() || []) {
      if (annotation.editor) { addEditor(annotation.editor); continue; }
      const data = annotation.data;
      if (annotation.annotationEditorType !== win.pdfjsLib.AnnotationEditorType.HIGHLIGHT ||
          ids.has(data.id) || manager()?.isDeletedAnnotationElement?.(data.id)) continue;
      const editor = storage.getEditor(data.id);
      if (editor && !editor.deleted) { addEditor(editor); continue; }
      targets.push({ key: 'annotation:' + data.id, annotation, data, order: 0,
        anchor: () => anchorFromData(data) });
    }
    targets.sort((a,b) => b.order - a.order);
    return targets.find(target => geometryHit(target.data, view, page, x, y)) || null;
  };
  const consume = event => { event.preventDefault(); event.stopImmediatePropagation(); };
  const scheduleHide = () => {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { if (!destroyed && !pinned && !card.matches(':hover')) close(); }, 220);
  };
  listen(doc, 'pointermove', event => {
    if (destroyed || event.buttons || event.pointerType === 'touch') return;
    if (card.contains(event.target)) { clearTimeout(hideTimer); return; }
    lastHover = { x: event.clientX, y: event.clientY, target: event.target };
    if (hoverFrame) return;
    hoverFrame = win.requestAnimationFrame(() => {
      hoverFrame = 0;
      if (destroyed) return;
      if (!canInteract()) { close(); return; }
      if (pinned || !lastHover) return;
      try {
        const item = hit(lastHover.x, lastHover.y, lastHover.target);
        if (suppressedKey && item?.key !== suppressedKey) suppressedKey = null;
        if (!item || item.key === suppressedKey) { scheduleHide(); return; }
        if (current?.key !== item.key) open(item, false);
        else clearTimeout(hideTimer);
      } catch (error) { fail(error); }
    });
  }, { capture: true, passive: true });
  listen(doc, 'pointerdown', event => {
    if (destroyed || card.contains(event.target)) return;
    if (!canInteract() || event.button !== 0) return;
    pending = null; down = null;
    try {
      const item = hit(event.clientX, event.clientY, event.target);
      if (!item) { close(true, true); return; }
      // Keep normal text-selection and pan gestures: only an unmoved click opens a note.
      down = { item, x: event.clientX, y: event.clientY, pointerId: event.pointerId };
    } catch (error) { fail(error); }
  }, true);
  listen(doc, 'pointerup', event => {
    if (destroyed || !down || event.pointerId !== down.pointerId) return;
    const started = down; down = null;
    if (!canInteract() || Math.hypot(event.clientX-started.x, event.clientY-started.y) > 5) return;
    try {
      const item = hit(event.clientX, event.clientY, event.target);
      if (!item || item.key !== started.item.key) return;
      pending = { item, until: performance.now() + 500 };
    } catch (error) { fail(error); }
  }, true);
  listen(doc, 'pointercancel', () => { down = null; pending = null; }, true);
  listen(doc, 'click', event => {
    if (destroyed || card.contains(event.target)) return;
    if (!canInteract()) return;

    const click = pending;
    pending = null;

    if (!click || performance.now() > click.until) return;

    consume(event);

    try {
      const item = click.item;

      if (pinned && current?.key === item.key) {
        close(true, true);
      } else {
        suppressedKey = null;
        open(item, true);
      }
    } catch (error) {
      fail(error);
    }
  }, {
    capture: true,
    passive: false,
  });
  listen(doc, 'dblclick', event => {
    if (destroyed || !canInteract() || card.contains(event.target)) return;
    try { if (hit(event.clientX, event.clientY, event.target)) consume(event); }
    catch (error) { fail(error); }
  }, { capture: true, passive: false });
  listen(closeButton, 'click', () => close(true, true));
  listen(card, 'pointerenter', () => clearTimeout(hideTimer));
  listen(card, 'pointerleave', () => { if (!pinned) scheduleHide(); });
  for (const name of ['pointerdown', 'pointerup', 'mousedown', 'click', 'dblclick']) {
    listen(card, name, event => event.stopPropagation());
  }
  listen(card, 'keydown', event => {
    event.stopPropagation();
    if (event.key === 'Escape') { event.preventDefault(); close(true, true); }
    else if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      try { flush(); } catch (error) { fail(error); }
    }
  });
  listen(input, 'input', () => {
    setNoteStatus("noteModified");
  });
  listen(doc, 'keydown', event => {
    if (destroyed) return;
    if (event.key === 'Escape' && current) { consume(event); close(true, true); }
  }, true);
  listen(doc, 'scroll', event => {
    if (destroyed || !current || card.contains(event.target)) return;
    close();
  }, true);
  listen(doc, 'pointerleave', () => { if (!destroyed && !pinned) scheduleHide(); });
  listen(win, 'keydown', event => {
    if (destroyed) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      try { flush(); } catch (error) { consume(event); fail(error); }
    }
  }, true);
  listen(win, 'resize', () => { if (!destroyed && current) position(current); });
  const outerDown = () => { if (!destroyed) close(true, true); };
  listen(window, 'pointerdown', outerDown, true);
  const stopNoteLanguageUpdates = onLanguageChange(renderNoteLanguage);
  listen(win, "pagehide", () => {
    if (typeof stopNoteLanguageUpdates === "function") stopNoteLanguageUpdates();
  }, { once: true });
  const bus = app().eventBus;
  const busCleanups = [];
  const onBus = (name, fn) => {
    bus?.on(name, fn);
    busCleanups.push(() => bus?.off(name, fn));
  };
  onBus('pagesdestroy', () => close(false));
  onBus('documentloaded', () => { close(false); suppressedKey = null; });
  onBus('scalechanging', () => close());
  onBus('rotationchanging', () => close());
  const destroy = () => {
    if (destroyed) return;
    try { close(false, false); } catch {}
    destroyed = true;
    clearTimeout(hideTimer); hideTimer = null;
    if (hoverFrame) { try { win.cancelAnimationFrame(hoverFrame); } catch {} hoverFrame = 0; }
    if (typeof stopNoteLanguageUpdates === "function") {
      try { stopNoteLanguageUpdates(); } catch {}
    }
    for (const cleanup of busCleanups.splice(0).reverse()) { try { cleanup(); } catch {} }
    for (const cleanup of cleanups.splice(0).reverse()) { try { cleanup(); } catch {} }
    try { noteColors?.destroy?.(); } catch {}
    root.classList.remove('custom-highlight-notes');
    card.remove();
  };
  return {
    flush,
    close: () => close(),
    destroy,
    sync: () => {
      if (destroyed) return;
      if (!canInteract() && current) close();
      if (documentRef && documentRef !== app()?.pdfDocument) close(false);
      if (current && !card.hidden) noteColors.refresh(current, app());
    },
  };
}

export const NOTE_COLOR_REVISION="note-frost-v3";
export function normalizeNoteColor(value){
 if(Array.isArray(value)||ArrayBuffer.isView(value)){
  const rgb=Array.from(value).slice(0,3);
  if(rgb.length!==3||rgb.some(v=>!Number.isFinite(v)||v<0||v>255))return null;
  return "#"+rgb.map(v=>Math.round(v).toString(16).padStart(2,"0")).join("");
 }
 if(typeof value!=="string")return null;value=value.trim().toLowerCase();
 if(/^#[0-9a-f]{3}$/.test(value))return "#"+[...value.slice(1)].map(c=>c+c).join("");
 if(/^#[0-9a-f]{6}$/.test(value))return value;
 const rgb=/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/.exec(value);
 return rgb?normalizeNoteColor(rgb.slice(1).map(Number)):null;
}
const channels=color=>[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
const hex=rgb=>"#"+rgb.map(v=>Math.round(v).toString(16).padStart(2,"0")).join("");
export function noteColorLuminance(color){
 const rgb=channels(color).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});
 return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
}
export function makeHighlightNotePalette(value){
 const original=normalizeNoteColor(value)||"#fff066",rgb=channels(original);
 const light=hex(rgb.map(v=>v*.35+255*.65)),dark=hex(rgb.map(v=>v*.28));
 const ink=background=>{const l=noteColorLuminance(background);return(l+.05)/.05>=1.05/(l+.05)?"#000000":"#ffffff";};
 return{light,dark,lightText:ink(light),darkText:ink(dark),
  lightBorder:hex(channels(light).map(v=>v*.75)),darkBorder:hex(channels(dark).map(v=>v*.8+255*.2)),
  lightRGB:channels(light).join(", "),darkRGB:channels(dark).join(", ")};
}
export function resolveHighlightNoteColor(target,app){
 let editor=target?.editor;
 if(!editor&&target?.annotation?.data?.id){try{editor=app?.pdfDocument?.annotationStorage?.getEditor?.(target.annotation.data.id);}catch{}}
 if(editor){let color=editor.color;try{color=editor._uiManager?.getNonHCMColor?.(color)||color;}catch{}
  const result=normalizeNoteColor(color);if(result)return result;}
 return normalizeNoteColor(target?.annotation?.data?.color)||normalizeNoteColor(target?.data?.color)||"#fff066";
}
const controllers=new WeakMap();
export function installHighlightNoteColors({doc,card}){
 if(controllers.has(card))return controllers.get(card);
 const win=doc.defaultView,root=doc.documentElement;
 const href=new URL("./highlight-note-colors.css",import.meta.url);href.searchParams.set("v",NOTE_COLOR_REVISION);
 let link=doc.getElementById("pdfHighlightNoteColorStyles");
 if(!link){link=doc.createElement("link");link.id="pdfHighlightNoteColorStyles";link.rel="stylesheet";doc.head.append(link);}
 if(link.href!==href.href)link.href=href.href;
 card.setAttribute("data-note-colors-revision",NOTE_COLOR_REVISION);
 let last=null,destroyed=false;
 const syncState=()=>{
  if(destroyed)return;
  const theme=root?.getAttribute("data-app-theme")==="dark"?"dark":"light";
  const glass=root?.getAttribute("data-ui-glass")==="on"?"on":"off";
  for(const [key,value]of [["data-note-theme",theme],["data-note-glass",glass]])
   if(card.getAttribute(key)!==value)card.setAttribute(key,value);
 };
 syncState();
 const observer=new win.MutationObserver(syncState);
 observer.observe(root,{attributes:true,attributeFilter:["data-app-theme","data-ui-glass"]});
 const destroy=()=>{if(destroyed)return;destroyed=true;observer.disconnect();win.removeEventListener("pagehide",destroy);controllers.delete(card);};
 const controller={refresh(target,app){
  if(destroyed)return;syncState();const color=resolveHighlightNoteColor(target,app);if(color===last)return;
  const p=makeHighlightNotePalette(color);last=color;
  const fields={"--note-highlight-light":p.light,"--note-highlight-dark":p.dark,
   "--note-highlight-light-text":p.lightText,"--note-highlight-dark-text":p.darkText,
   "--note-highlight-light-border":p.lightBorder,"--note-highlight-dark-border":p.darkBorder,
   "--note-highlight-light-rgb":p.lightRGB,"--note-highlight-dark-rgb":p.darkRGB};
  for(const [name,value]of Object.entries(fields))card.style.setProperty(name,value);
 },destroy};
 controllers.set(card,controller);win.addEventListener("pagehide",destroy,{once:true});return controller;
}
