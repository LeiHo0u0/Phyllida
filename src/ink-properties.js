import { getLanguage, onLanguageChange } from "./i18n.js";
import cantonese from "./locales/yue-Hant.js";
import writtenChinese from "./locales/zh-Hant.js";
import english from "./locales/en.js";
const dictionaries = {
  "yue-Hant": cantonese["object-menu"],
  "zh-Hant": writtenChinese["object-menu"],
  en: english["object-menu"],
};
const t=(key,values={})=>(dictionaries[getLanguage()]||cantonese)[key]
  .replace(/\{(\w+)\}/g,(match,key)=>Object.hasOwn(values,key)?String(values[key]):match);
const managerFor=app=>app?.pdfViewer?._layerProperties?.annotationEditorUIManager;
const live=(selection,getApp)=>!!selection&&!!selection.manager&&selection.document===getApp()?.pdfDocument&&
  selection.manager===managerFor(getApp())&&selection.editor?.editorType==="ink"&&!selection.editor.deleted&&
  !!selection.editor.parent&&!!selection.editor.div?.isConnected;
export function readInkProperties(editor,types){
  if(editor?.editorType!=="ink"||types?.INK_COLOR===undefined||types?.INK_THICKNESS===undefined||
    typeof editor.updateParams!=="function"||typeof editor.addCommands!=="function"||typeof editor.addToAnnotationStorage!=="function")
    throw new Error("INK_PROPERTY_INTERFACE");
  const values=new Map(editor.propertiesToUpdate||[]);let color=values.get(types.INK_COLOR);
  if(typeof color==="string"&&/^#[\da-f]{3}$/i.test(color))color="#"+[...color.slice(1)].map(c=>c+c).join("");
  const thickness=values.get(types.INK_THICKNESS);
  if(typeof color!=="string"||!/^#[\da-f]{6}$/i.test(color)||!Number.isFinite(thickness)||thickness<=0)throw new Error("INK_PROPERTY_VALUE");
  return {color:color.toLowerCase(),thickness,colorType:types.INK_COLOR,sizeType:types.INK_THICKNESS};
}
export function commitInkProperties({selection,types,getApp,color,thickness,onChange}){
  if(!live(selection,getApp))throw new Error("INK_PROPERTY_STALE");
  const editor=selection.editor,before=readInkProperties(editor,types);
  if(typeof color!=="string"||!/^#[\da-f]{6}$/i.test(color)||!Number.isFinite(thickness)||thickness<=0||
    thickness>Math.max(30,before.thickness))throw new Error("INK_PROPERTY_INVALID");
  color=color.toLowerCase();const changes=[];
  if(color!==before.color)changes.push([before.colorType,color]);
  if(Math.abs(thickness-before.thickness)>1e-8)changes.push([before.sizeType,thickness]);
  if(!changes.length)return false;
  if(typeof selection.manager.addCommands!=="function")throw new Error("INK_PROPERTY_UNDO");
  const descriptor=Object.getOwnPropertyDescriptor(editor,"addCommands"),commands=[];
  try{
    editor.addCommands=options=>{
      if(typeof options?.cmd!=="function"||typeof options.undo!=="function")throw new Error("INK_PROPERTY_COMMAND");
      commands.push(options);
    };
    for(const [type,value]of changes){const count=commands.length;editor.updateParams(type,value);
      if(commands.length!==count+1)throw new Error("INK_PROPERTY_COMMAND_COUNT");}
  }finally{if(descriptor)Object.defineProperty(editor,"addCommands",descriptor);else delete editor.addCommands;}
  const update=()=>{editor.addToAnnotationStorage();for(const command of commands)command.post?.();onChange?.();};
  const undo=()=>{if(!live(selection,getApp))return;for(const command of commands.slice().reverse())command.undo();update();};
  const cmd=()=>{
    if(!live(selection,getApp))return;let attempted=0;
    try{for(const command of commands){attempted++;command.cmd();}update();}
    catch(error){for(const command of commands.slice(0,attempted).reverse()){
      try{command.undo();}catch(rollback){console.error("Ink property rollback failed",rollback);}}
      try{editor.addToAnnotationStorage();}catch(storageError){console.error(storageError);}throw error;}
  };
  selection.manager.addCommands({cmd,undo,mustExec:true});return true;
}
export function installInkPropertyPopover({doc,getApp,canEdit,beforeEdit,notify,onChange}){
  if(doc.__pdfInkPropertyPopover)return doc.__pdfInkPropertyPopover;
  const win=doc.defaultView,cleanups=[];let selected=null,destroyed=false;
  const types=()=>win.pdfjsLib?.AnnotationEditorParamsType;
  const listen=(where,name,callback,options)=>{where.addEventListener(name,callback,options);cleanups.push(()=>where.removeEventListener(name,callback,options));};
  if(!doc.getElementById("pdfInkPropertyStyles")){
    const link=doc.createElement("link");link.id="pdfInkPropertyStyles";link.rel="stylesheet";
    link.href=new URL("./ink-properties.css",import.meta.url).href;doc.head.append(link);
  }
  const popup=doc.createElement("form");popup.id="pdfInkPropertyPopover";popup.hidden=true;
  popup.setAttribute("role","dialog");popup.setAttribute("aria-modal","false");
  const title=doc.createElement("h3");title.id="pdfInkPropertyTitle";popup.setAttribute("aria-labelledby",title.id);
  const colorLabel=doc.createElement("label"),sizeLabel=doc.createElement("label");
  const colorName=doc.createElement("span"),sizeName=doc.createElement("span");
  const colorInput=doc.createElement("input");colorInput.type="color";
  const sizeInput=doc.createElement("input");sizeInput.id="pdfInkPropertyThickness";sizeInput.type="range";sizeInput.step="any";
  const sizeValue=doc.createElement("output");sizeValue.setAttribute("for",sizeInput.id);sizeValue.setAttribute("aria-hidden","true");sizeValue.className="inkPropertySizeValue";
  const sizeControls=doc.createElement("span");sizeControls.className="inkPropertySizeControls";sizeControls.append(sizeInput,sizeValue);
  colorLabel.append(colorName,colorInput);sizeLabel.append(sizeName,sizeControls);
  const actions=doc.createElement("div"),apply=doc.createElement("button"),cancel=doc.createElement("button");
  apply.type="submit";cancel.type="button";actions.append(apply,cancel);
  popup.append(title,colorLabel,sizeLabel,actions);doc.body.append(popup);
  const showSize=()=>{sizeValue.textContent=sizeInput.value;sizeInput.setAttribute("aria-valuetext",sizeInput.value);};
  listen(sizeInput,"input",()=>{
    const value=Number(sizeInput.value);
    if(Number.isFinite(value)){
      const min=Number(sizeInput.min),max=Number(sizeInput.max);
      const snapped=value<=min+1e-8||value>=max-1e-8?value:Math.round(value*10)/10;
      sizeInput.value=String(Math.max(min,Math.min(max,snapped)));
    }
    showSize();
  });
  const translate=()=>{
    title.textContent=t("propertyTitle");colorName.textContent=t("propertyColor");sizeName.textContent=t("propertyThickness");
    colorInput.setAttribute("aria-label",t("propertyColor"));sizeInput.setAttribute("aria-label",t("propertyThickness"));
    apply.textContent=t("propertyApply");cancel.textContent=t("propertyCancel");
  };
  const close=()=>{popup.hidden=true;selected=null;};
  const supported=selection=>{
    if(destroyed||!canEdit()||!live(selection,getApp))return false;
    try{readInkProperties(selection.editor,types());return true;}catch{return false;}
  };
  const open=selection=>{
    close();if(!supported(selection))throw new Error(t("propertyUnavailable"));
    const values=readInkProperties(selection.editor,types());selected=selection;translate();colorInput.value=values.color;
    // Set bounds before value so the range control does not clamp an existing value to its default maximum.
    sizeInput.min=String(Math.min(.1,values.thickness));sizeInput.max=String(Math.max(30,values.thickness));
    sizeInput.value=String(values.thickness);showSize();popup.hidden=false;
    const box=popup.getBoundingClientRect(),anchor=selection.editor.div.getBoundingClientRect();
    const x=Number.isFinite(selection.x)?selection.x:anchor.left,y=Number.isFinite(selection.y)?selection.y:anchor.bottom;
    popup.style.left=Math.max(8,Math.min(x,win.innerWidth-box.width-8))+"px";
    popup.style.top=Math.max(8,Math.min(y,win.innerHeight-box.height-8))+"px";
    colorInput.focus({preventScroll:true});
  };
  translate();listen(cancel,"click",close);
  listen(popup,"submit",event=>{
    event.preventDefault();event.stopPropagation();
    try{
      if(!supported(selected))throw new Error(t("propertyUnavailable"));
      if(beforeEdit?.()===false)return;
      const size=Number(sizeInput.value);
      if(!sizeInput.value.trim()||!Number.isFinite(size)||size<Number(sizeInput.min)||size>Number(sizeInput.max))throw new Error(t("propertyInvalid"));
      const changed=commitInkProperties({selection:selected,types:types(),getApp,color:colorInput.value,thickness:size,onChange});
      close();if(changed)notify(t("propertyChanged"),3000);
    }catch(error){console.error("Ink property action failed",error);notify(t("propertyFailed",{error:String(error?.message||error)}),6000);}
  });
  listen(popup,"click",event=>event.stopPropagation());
  listen(win,"pointerdown",event=>{if(!popup.contains(event.target))close();},true);
  listen(win,"keydown",event=>{
    if(popup.hidden)return;
    if(popup.contains(event.target))event.stopImmediatePropagation();
    // Escape closes the popover even when focus has moved outside it.
    if(event.key==="Escape"){event.preventDefault();close();}
  },true);
  listen(doc,"scroll",close,true);listen(win,"resize",close);
  listen(win,"blur",()=>{if(!selected||!live(selected,getApp))close();});
  const outer=globalThis.document;if(outer&&outer!==doc)listen(outer,"pointerdown",close,true);
  const bus=getApp()?.eventBus;
  for(const name of ["pagesdestroy","documentloaded","scalechanging","rotationchanging"]){bus?.on(name,close);cleanups.push(()=>bus?.off(name,close));}
  const unsubscribe=onLanguageChange(()=>{close();translate();});
  const controller={open,close,canEdit:supported,destroy(){
    if(destroyed)return;destroyed=true;close();if(typeof unsubscribe==="function")unsubscribe();
    for(const cleanup of cleanups.reverse())cleanup();popup.remove();delete doc.__pdfInkPropertyPopover;
  }};
  doc.__pdfInkPropertyPopover=controller;listen(win,"pagehide",()=>controller.destroy(),{once:true});return controller;
}
