import { t as appText, getLanguage, onLanguageChange } from "./i18n.js";
import { measureEditorDistance } from "./editor-hit-test.js";
import { installInkPropertyPopover } from "./ink-properties.js";
import { installTextPropertyPopover } from "./text-properties.js";
import { installHighlightProperties } from "./highlight-properties.js";
import cantonese from "./locales/yue-Hant.js";
import writtenChinese from "./locales/zh-Hant.js";
import english from "./locales/en.js";
const messages = {
  "yue-Hant": cantonese["object-menu"],
  "zh-Hant": writtenChinese["object-menu"],
  en: english["object-menu"],
};
const t = (key, values = {}) => {
  const dictionary = messages[getLanguage()] || cantonese;
  if (!Object.hasOwn(dictionary, key)) return appText(key, values);
  return dictionary[key].replace(/\{(\w+)\}/g, (match, field) => Object.hasOwn(values, field) ? String(values[field]) : match);
};
export function chooseContextAnnotation(candidates) {
  return candidates.filter(item => ["ink", "stamp", "freetext", "highlight"].includes(item.editor?.editorType) &&
    Number.isFinite(item.distance) && item.distance <= item.tolerance)
    .sort((a, b) => b.order - a.order || a.distance - b.distance || b.index - a.index)[0]?.editor || null;
}
export function installImageContextMenu({ doc, getApp, canDelete, beforeDelete, notify, onChange }) {
  if (doc.__pdfImageContextMenu) return doc.__pdfImageContextMenu;
  const win = doc.defaultView, cleanups = [];
  let target = null, destroyed = false;
  if (!doc.getElementById("pdfImageMenuStyles")) {
    const link = doc.createElement("link"); link.id = "pdfImageMenuStyles"; link.rel = "stylesheet";
    link.href = new URL("./image-context-menu.css", import.meta.url).href; doc.head.append(link);
  }
  const menu = doc.createElement("div"); menu.id = "pdfImageContextMenu"; menu.hidden = true; menu.setAttribute("role", "menu");
  const actions = ["front", "forward", "backward", "back", "properties", "highlightProperties", "textProperties", "delete"], buttons = new Map();
  for (const action of actions) {
    const button = doc.createElement("button"); button.type = "button"; button.setAttribute("role", "menuitem"); button.dataset.action = action;
    if (action === "delete") button.className = "imageMenuDelete";
    buttons.set(action, button); menu.append(button);
  }
  doc.body.append(menu);
  const managerFor = app => app?.pdfViewer?._layerProperties?.annotationEditorUIManager;
  const close = () => { menu.hidden = true; target = null; };
  const translate = () => {
    for (const action of actions) buttons.get(action).textContent = t(action);
    const type = target?.editor.editorType;
    menu.setAttribute("aria-label", t(
      type === "ink" ? "inkTitle" :
      type === "highlight" ? "highlightTitle" :
      type === "freetext" ? "textTitle" : "imageTitle"
    ));
  };
  const propertyOptions = { doc, getApp, canEdit: canDelete, beforeEdit: beforeDelete, notify, onChange };
  const properties = installInkPropertyPopover(propertyOptions),
    highlightProperties = installHighlightProperties({ ...propertyOptions, autoOpenOnContextMenu: false }),
    textProperties = installTextPropertyPopover(propertyOptions);
  cleanups.push(() => properties.destroy(), () => highlightProperties.destroy(), () => textProperties.destroy());
  translate();
  const unsubscribe = onLanguageChange(() => { translate(); close(); });
  const listen = (where, type, fn, options) => {
    where.addEventListener(type, fn, options); cleanups.push(() => where.removeEventListener(type, fn, options));
  };
  const validSelection = selected => {
    const app = getApp();
    return !!selected && app?.pdfDocument === selected.document && managerFor(app) === selected.manager &&
      !selected.editor.deleted && !!selected.editor.parent && !!selected.editor.div?.isConnected;
  };
  const findEditor = event => {
    const page = event.target?.closest?.(".page"); if (!page) return null;
    const app = getApp(), manager = managerFor(app), index = Number(page.dataset.pageNumber) - 1;
    const view = Number.isInteger(index) && index >= 0 ? app?.pdfViewer?.getPageView(index) : null;
    if (!app?.pdfDocument || !manager || view?.div !== page) return null;
    const editors = [...manager.getEditors(index)].filter(editor =>
      ["ink", "stamp", "freetext", "highlight"].includes(editor.editorType) && !editor.deleted && editor.parent && editor.div?.isConnected);
    if (editors.some(editor => editor.editorType === "freetext" && editor.isInEditMode?.() && editor.div.contains(event.target))) return null;
    if (event.button === 0 && event.clientX === 0 && event.clientY === 0) {
      const div = event.target?.closest?.(".stampEditor, .inkEditor, .freeTextEditor, .highlightEditor"), editor = editors.find(item => item.div === div);
      if (editor) { const r = editor.div.getBoundingClientRect();
        return { editor, manager, document: app.pdfDocument, x: r.left+r.width/2, y: r.top+r.height/2 }; }
    }
    const candidates = [];
    // Touch and pen need a wider target than a mouse cursor.
    const touch = event.pointerType === "touch";
    for (const [position, editor] of editors.entries()) {
      if (editor.editorType === "freetext" && editor.isInEditMode?.()) continue;
      const r = editor.div.getBoundingClientRect();
      const boxDistance = Math.hypot(Math.max(r.left-event.clientX,0,event.clientX-r.right), Math.max(r.top-event.clientY,0,event.clientY-r.bottom));
      const tolerance = editor.editorType === "highlight"
        ? (touch ? 9 : 4)
        : editor.editorType === "ink"
        ? (touch ? 11 : 5)
        : (touch ? 4 : 0);
      const boxMargin = editor.editorType === "highlight" ? 12 : 4;
      const boxOk = r.width>0 && r.height>0 && boxDistance<=tolerance+boxMargin;
      let distance = boxDistance;
      if (editor.editorType === "ink" || editor.editorType === "highlight") {
        try {
          const measured = measureEditorDistance(editor,view,event.clientX,event.clientY).distance;
          if (Number.isFinite(measured)) {
            distance = editor.editorType === "highlight"
              ? Math.min(distance, measured)
              : measured;
          }
        }
        catch (error) { console.warn("Object menu: could not measure object",editor.id,error); }
      }
      if (!boxOk && distance > tolerance) continue;
      const value = doc.__pdfAnnotationOrder?.getSaveOrder?.(editor)?.order;
      candidates.push({editor,distance,tolerance,index:position,
        order:Number.isFinite(value)?value:Number(win.getComputedStyle(editor.div).zIndex)||0});
    }
    const editor = chooseContextAnnotation(candidates);
    return editor ? {editor,manager,document:app.pdfDocument,x:event.clientX,y:event.clientY} : null;
  };
  const moveState = editor => {
    const order = doc.__pdfAnnotationOrder;
    if (typeof order?.getAnnotationMoveState === "function") return order.getAnnotationMoveState(editor);
    return editor.editorType === "stamp" ? order?.getImageMoveState?.(editor) : null;
  };
  const updateButtons = () => {
    if (!validSelection(target)) {close();return;}
    const type = target.editor.editorType;
    const allowed=canDelete(), isText=type==="freetext", state=isText?null:moveState(target.editor);
    for (const [action,button] of buttons) {
      if (action==="properties") {
        button.hidden=type!=="ink";button.disabled=!allowed||!properties.canEdit(target);
      } else if (action==="highlightProperties") {
        button.hidden=type!=="highlight";button.disabled=!allowed||!highlightProperties.canEdit(target);
      } else if (action==="textProperties") {
        button.hidden=!isText;button.disabled=!allowed||!textProperties.canEdit(target);
      } else {
        button.hidden=isText&&action!=="delete";
        button.disabled=action==="delete"?!allowed:!allowed||!state?.ready||!state[action];
      }
      button.setAttribute("aria-disabled",String(button.disabled));
    }
  };
  listen(doc,"contextmenu",event=>{
    close();if(destroyed||!canDelete())return;
    try {
      const match=findEditor(event);if(!match)return;
      event.preventDefault();event.stopImmediatePropagation();
      if(match.editor.editorType==="highlight"){
        properties.close();highlightProperties.close();textProperties.close();
        if(beforeDelete?.()===false)return;
        highlightProperties.open(match);
        return;
      }
      properties.close();highlightProperties.close();textProperties.close();
      target=match;translate();updateButtons();if(!target)return;
      menu.hidden=false;const rect=menu.getBoundingClientRect();
      menu.style.left=Math.max(8,Math.min(match.x,win.innerWidth-rect.width-8))+"px";
      menu.style.top=Math.max(8,Math.min(match.y,win.innerHeight-rect.height-8))+"px";
      [...buttons.values()].find(button=>!button.hidden&&!button.disabled)?.focus({preventScroll:true});
    } catch(error) {close();console.error("Object menu open failed",error);notify(t("openFailed",{error:String(error?.message||error)}),6000);}
  },true);
  for(const [action,button] of buttons)listen(button,"click",event=>{
    event.preventDefault();event.stopPropagation();if(button.disabled||button.hidden)return;
    const selected=target;close();if(!selected||!canDelete())return;
    try {
      if(beforeDelete?.()===false)return;
      if(!validSelection(selected))throw new Error(t("unavailable"));
      const {editor,manager}=selected;
      if(action==="properties"){properties.open(selected);return;}
      if(action==="highlightProperties"){highlightProperties.open(selected);return;}
      if(action==="textProperties"){textProperties.open(selected);return;}
      if(action!=="delete"){
        const order=doc.__pdfAnnotationOrder;
        const move=typeof order?.moveAnnotation==="function"?order.moveAnnotation:editor.editorType==="stamp"?order?.moveImage:null;
        if(typeof move!=="function")throw new Error(t("orderUnavailable"));
        if(move.call(order,editor,action)){onChange?.();notify(t("reordered"),3000);}return;
      }
      if(typeof manager.addCommands!=="function"||typeof manager.rebuild!=="function"||typeof editor.remove!=="function")throw new Error(t("unavailable"));
      const current=()=>getApp()?.pdfDocument===selected.document&&managerFor(getApp())===manager;
      const undo=()=>{if(current())manager.rebuild(editor);};
      const cmd=()=>{if(!current())return;try{editor.remove();}catch(error){try{undo();}catch(rollback){console.error(rollback);}throw error;}};
      manager.addCommands({cmd,undo,mustExec:true});onChange?.();notify(t("deleted"),3000);
    } catch(error){
      console.error("Object menu action failed",error);
      const key=action==="textProperties"?"textPropertyFailed":action==="highlightProperties"?"highlightPropertyFailed":action==="properties"?"propertyFailed":action==="delete"?"failed":"orderFailed";
      notify(t(key,{error:String(error?.message||error)}),6000);
    }
  });
  listen(win,"pointerdown",event=>{if(!menu.contains(event.target))close();},true);
  listen(doc,"scroll",close,true);listen(win,"resize",close);listen(win,"blur",close);
  listen(win,"keydown",event=>{
    if(menu.hidden)return;
    if(event.key==="Escape"){event.preventDefault();event.stopImmediatePropagation();close();return;}
    if(!menu.contains(event.target))return;
    event.stopImmediatePropagation();
    if(event.key==="Tab"){close();return;}
    if(["Delete","Backspace"].includes(event.key)){event.preventDefault();return;}
    if(!["ArrowDown","ArrowUp","Home","End"].includes(event.key))return;event.preventDefault();
    const enabled=[...buttons.values()].filter(button=>!button.hidden&&!button.disabled);if(!enabled.length)return;
    const index=enabled.indexOf(doc.activeElement);
    const next=event.key==="Home"?0:event.key==="End"?enabled.length-1:event.key==="ArrowDown"?(index+1)%enabled.length:(index-1+enabled.length)%enabled.length;
    enabled[next].focus({preventScroll:true});
  },true);
  const bus=getApp()?.eventBus;
  for(const name of ["pagesdestroy","documentloaded","scalechanging","rotationchanging"]){bus?.on(name,close);cleanups.push(()=>bus?.off(name,close));}
  for(const name of ["annotationeditorstateschanged","editingstateschanged"]){const update=()=>{if(!menu.hidden)updateButtons();};bus?.on(name,update);cleanups.push(()=>bus?.off(name,update));}
  const outerDoc=globalThis.document;if(outerDoc&&outerDoc!==doc)listen(outerDoc,"pointerdown",close,true);
  const controller={close,destroy(){if(destroyed)return;destroyed=true;close();if(typeof unsubscribe==="function")unsubscribe();for(const cleanup of cleanups.reverse())cleanup();menu.remove();delete doc.__pdfImageContextMenu;}};
  doc.__pdfImageContextMenu=controller;listen(win,"pagehide",()=>controller.destroy(),{once:true});return controller;
}
