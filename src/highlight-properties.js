import { getLanguage, onLanguageChange } from "./i18n.js";
import { measureEditorDistance } from "./editor-hit-test.js";
import { ensureHighlightSerialization } from "./highlight-move.js";
import cantonese from "./locales/yue-Hant.js";
import writtenChinese from "./locales/zh-Hant.js";
import english from "./locales/en.js";
const dictionaries = {
  "yue-Hant": cantonese["highlight-properties"],
  "zh-Hant": writtenChinese["highlight-properties"],
  en: english["highlight-properties"],
};
const t=(key,values={})=>(dictionaries[getLanguage()]||cantonese)[key]
 .replace(/\{(\w+)\}/g,(match,key)=>Object.hasOwn(values,key)?String(values[key]):match);
const managerFor=app=>app?.pdfViewer?._layerProperties?.annotationEditorUIManager;
const live=(selection,getApp)=>!!selection?.manager&&selection.document===getApp()?.pdfDocument&&
 selection.manager===managerFor(getApp())&&selection.editor?.editorType==="highlight"&&
 !selection.editor.deleted&&!!selection.editor.parent&&!!selection.editor.div?.isConnected;
// PDF.js 6.5.438 supports CA/fill-opacity from 0 to 1 and uses 8-24 for free highlights.
export const HIGHLIGHT_OPACITY_RANGE=Object.freeze({min:.1,max:1,step:.05});
export const HIGHLIGHT_THICKNESS_RANGE=Object.freeze({min:8,max:24,step:1});
const normalizeColor=color=>typeof color==="string"&&/^#[\da-f]{3}$/i.test(color)?
 "#"+[...color.slice(1)].map(c=>c+c).join(""):color;
export function readHighlightProperties(editor,types){
 if(editor?.editorType!=="highlight"||types?.HIGHLIGHT_COLOR===undefined||
   typeof editor._updateColorAndOpacity!=="function"||typeof editor.updateParams!=="function"||
   typeof editor._drawOutlines?.updateProperty!=="function"||
   typeof editor.addCommands!=="function"||typeof editor.addToAnnotationStorage!=="function")
  throw new Error("HIGHLIGHT_PROPERTY_INTERFACE");
 const isFree=editor._drawOutlines?.isFree===true;
 if(isFree&&types.HIGHLIGHT_THICKNESS===undefined)throw new Error("HIGHLIGHT_PROPERTY_INTERFACE");
 let color,opacity,thickness;
 try{color=normalizeColor(editor.color);opacity=editor.opacity;thickness=editor._drawingOptions?.thickness;}
 catch{throw new Error("HIGHLIGHT_PROPERTY_VALUE");}
 if(typeof color!=="string"||!/^#[\da-f]{6}$/i.test(color)||!Number.isFinite(opacity)||opacity<0||opacity>1||
   (isFree&&(!Number.isFinite(thickness)||thickness<=0)))throw new Error("HIGHLIGHT_PROPERTY_VALUE");
 return{color:color.toLowerCase(),opacity,thickness,isFree,
  type:types.HIGHLIGHT_COLOR,thicknessType:types.HIGHLIGHT_THICKNESS};
}
export function commitHighlightProperties({selection,getApp,types,color,opacity,thickness,onChange}){
 if(!live(selection,getApp))throw new Error("HIGHLIGHT_PROPERTY_STALE");
 const editor=selection.editor,before=readHighlightProperties(editor,types);
 if(typeof color!=="string"||!/^#[\da-f]{6}$/i.test(color))throw new Error("HIGHLIGHT_PROPERTY_COLOR");
 color=color.toLowerCase();
 // Keep out-of-range existing values usable without accepting new ones.
 const opacityMin=Math.min(HIGHLIGHT_OPACITY_RANGE.min,before.opacity);
 if(!Number.isFinite(opacity)||opacity<opacityMin||opacity>1)throw new Error("HIGHLIGHT_PROPERTY_OPACITY");
 if(before.isFree){
  const thicknessMin=Math.min(HIGHLIGHT_THICKNESS_RANGE.min,before.thickness);
  if(!Number.isFinite(thickness)||thickness<thicknessMin||
    thickness>Math.max(HIGHLIGHT_THICKNESS_RANGE.max,before.thickness))
   throw new Error("HIGHLIGHT_PROPERTY_THICKNESS");
 }
 const colorChanged=color!==before.color,opacityChanged=Math.abs(opacity-before.opacity)>1e-8;
 const thicknessChanged=before.isFree&&Math.abs(thickness-before.thickness)>1e-8;
 if(!colorChanged&&!opacityChanged&&!thicknessChanged)return false;
 if(typeof selection.manager.addCommands!=="function")throw new Error("HIGHLIGHT_PROPERTY_UNDO");
 if(opacityChanged||thicknessChanged)ensureHighlightSerialization(editor,"HIGHLIGHT_PROPERTY");
 const descriptor=Object.getOwnPropertyDescriptor(editor,"addCommands"),commands=[];
 try{
  editor.addCommands=command=>{
   if(typeof command?.cmd!=="function"||typeof command.undo!=="function")
    throw new Error("HIGHLIGHT_PROPERTY_COMMAND");
   commands.push(command);
  };
  if(colorChanged||opacityChanged){
   const count=commands.length;
   // updateParams(HIGHLIGHT_COLOR) resets opacity in this bundle. Preserve it explicitly.
   editor._updateColorAndOpacity(color,opacity,before.type);
   if(commands.length!==count+1)throw new Error("HIGHLIGHT_PROPERTY_COMMAND_COUNT");
  }
  if(thicknessChanged){
   const count=commands.length;
   editor.updateParams(before.thicknessType,thickness);
   if(commands.length!==count+1)throw new Error("HIGHLIGHT_PROPERTY_COMMAND_COUNT");
  }
 }finally{if(descriptor)Object.defineProperty(editor,"addCommands",descriptor);else delete editor.addCommands;}
 const update=()=>{editor.addToAnnotationStorage();for(const command of commands)command.post?.();onChange?.();};
 const undo=()=>{if(!live(selection,getApp))return;
  for(const command of commands.slice().reverse())command.undo();update();};
 const cmd=()=>{
  if(!live(selection,getApp))return;let attempted=0;
  try{for(const command of commands){attempted++;command.cmd();}update();}
  catch(error){
   for(const command of commands.slice(0,attempted).reverse()){
    try{command.undo();}catch(rollback){console.error("Highlight property rollback failed",rollback);}
   }
   try{editor.addToAnnotationStorage();}catch(storageError){console.error(storageError);}
   throw error;
  }
 };
 try{selection.manager.addCommands({cmd,undo,mustExec:true});}
 catch(error){try{undo();}catch(rollback){console.error("Highlight history rollback failed",rollback);}throw error;}
 return true;
}
export function chooseHighlightContextTarget(candidates){
 const result=candidates.filter(item=>Number.isFinite(item.distance)&&item.distance<=item.tolerance)
  .sort((a,b)=>b.order-a.order||a.distance-b.distance||b.index-a.index)[0];
 return result?.editor.editorType==="highlight"?result.editor:null;
}
export function installHighlightProperties({doc,getApp,canEdit,beforeEdit,notify,onChange,autoOpenOnContextMenu=true}){
 if(doc.__pdfHighlightProperties)return doc.__pdfHighlightProperties;
 const win=doc.defaultView,cleanups=[];let selected=null,currentValues=null,destroyed=false;
 const types=()=>win.pdfjsLib?.AnnotationEditorParamsType;
 const listen=(where,name,callback,options)=>{
  where.addEventListener(name,callback,options);cleanups.push(()=>where.removeEventListener(name,callback,options));
 };
 if(!doc.getElementById("pdfHighlightPropertyStyles")){
  const link=doc.createElement("link");link.id="pdfHighlightPropertyStyles";link.rel="stylesheet";
  link.href=new URL("./highlight-properties.css",import.meta.url).href;doc.head.append(link);
 }
 const popup=doc.createElement("form");popup.id="pdfHighlightPropertyPopover";popup.hidden=true;
 popup.setAttribute("role","dialog");popup.setAttribute("aria-modal","false");
 const title=doc.createElement("h3");title.id="pdfHighlightPropertyTitle";popup.setAttribute("aria-labelledby",title.id);
 const colorLabel=doc.createElement("label"),colorName=doc.createElement("span"),input=doc.createElement("input");
 input.type="color";colorLabel.append(colorName,input);
 const opacityLabel=doc.createElement("label"),opacityName=doc.createElement("span");
 const opacityInput=doc.createElement("input");opacityInput.type="range";opacityInput.id="pdfHighlightPropertyOpacity";
 const opacityValue=doc.createElement("output");opacityValue.setAttribute("for",opacityInput.id);
 opacityValue.setAttribute("aria-hidden","true");opacityValue.className="highlightPropertyValue";
 const opacityControls=doc.createElement("span");opacityControls.className="highlightPropertyControls";
 opacityControls.append(opacityInput,opacityValue);opacityLabel.append(opacityName,opacityControls);
 const thicknessLabel=doc.createElement("label"),thicknessName=doc.createElement("span");
 const thicknessInput=doc.createElement("input");thicknessInput.type="range";thicknessInput.id="pdfHighlightPropertyThickness";
 const thicknessValue=doc.createElement("output");thicknessValue.setAttribute("for",thicknessInput.id);
 thicknessValue.setAttribute("aria-hidden","true");thicknessValue.className="highlightPropertyValue";
 const thicknessControls=doc.createElement("span");thicknessControls.className="highlightPropertyControls";
 thicknessControls.append(thicknessInput,thicknessValue);thicknessLabel.append(thicknessName,thicknessControls);
 const note=doc.createElement("p"),actions=doc.createElement("div"),apply=doc.createElement("button"),cancel=doc.createElement("button");
 apply.type="submit";cancel.type="button";actions.append(apply,cancel);
 popup.append(title,colorLabel,opacityLabel,thicknessLabel,note,actions);doc.body.append(popup);
 const showOpacity=()=>{
  const value=Number(opacityInput.value),text=Number.isFinite(value)?Math.round(value*100)+"%":"";
  opacityValue.textContent=text;opacityInput.setAttribute("aria-valuetext",text);
 };
 const showThickness=()=>{
  const value=Number(thicknessInput.value);
  const text=Number.isFinite(value)?String(Math.round(value*10)/10):"";
  thicknessValue.textContent=text;thicknessInput.setAttribute("aria-valuetext",text);
 };
 listen(opacityInput,"input",()=>{
  const value=Number(opacityInput.value);
  if(Number.isFinite(value)){
   const min=Number(opacityInput.min),max=Number(opacityInput.max);
   const step=HIGHLIGHT_OPACITY_RANGE.step;
   const snapped=value<=min+1e-8||value>=max-1e-8?value:Math.round(value/step)*step;
   opacityInput.value=String(Math.max(min,Math.min(max,snapped)));
  }
  showOpacity();
 });
 listen(thicknessInput,"input",()=>{
  const value=Number(thicknessInput.value);
  if(Number.isFinite(value)){
   const min=Number(thicknessInput.min),max=Number(thicknessInput.max);
   const step=HIGHLIGHT_THICKNESS_RANGE.step;
   const snapped=value<=min+1e-8||value>=max-1e-8?value:Math.round(value/step)*step;
   thicknessInput.value=String(Math.max(min,Math.min(max,snapped)));
  }
  showThickness();
 });
 const close=()=>{popup.hidden=true;selected=null;currentValues=null;};
 const translate=()=>{
  title.textContent=t("title");colorName.textContent=t("color");input.setAttribute("aria-label",t("color"));
  opacityName.textContent=t("opacity");opacityInput.setAttribute("aria-label",t("opacity"));
  thicknessName.textContent=t("thickness");thicknessInput.setAttribute("aria-label",t("thickness"));
  note.textContent=currentValues?.isFree?t("noteFree"):t("note");
  apply.textContent=t("apply");cancel.textContent=t("cancel");
 };
 const fail=error=>{console.error("Highlight property action failed",error);notify(t("failed",{error:String(error?.message||error)}),6000);};
 const supported=selection=>{
  if(destroyed||!canEdit()||!live(selection,getApp))return false;
  try{readHighlightProperties(selection.editor,types());return true;}catch{return false;}
 };
 const open=selection=>{
  close();if(!supported(selection))throw new Error(t("unavailable"));
  const values=readHighlightProperties(selection.editor,types());
  selected=selection;currentValues=values;translate();
  input.value=values.color;
  // Leave existing out-of-range values reachable instead of snapping them on open.
  opacityInput.min=String(Math.min(HIGHLIGHT_OPACITY_RANGE.min,values.opacity));
  opacityInput.max=String(HIGHLIGHT_OPACITY_RANGE.max);
  opacityInput.step="any";opacityInput.value=String(values.opacity);showOpacity();
  thicknessLabel.hidden=!values.isFree;
  if(values.isFree){
   thicknessInput.min=String(Math.min(HIGHLIGHT_THICKNESS_RANGE.min,values.thickness));
   thicknessInput.max=String(Math.max(HIGHLIGHT_THICKNESS_RANGE.max,values.thickness));
   thicknessInput.step="any";
   thicknessInput.value=String(values.thickness);showThickness();
  }
  popup.hidden=false;
  const rect=popup.getBoundingClientRect(),anchor=selection.editor.div.getBoundingClientRect();
  const x=Number.isFinite(selection.x)?selection.x:anchor.left,y=Number.isFinite(selection.y)?selection.y:anchor.bottom;
  popup.style.left=Math.max(8,Math.min(x,win.innerWidth-rect.width-8))+"px";
  popup.style.top=Math.max(8,Math.min(y,win.innerHeight-rect.height-8))+"px";
  input.focus({preventScroll:true});
 };
 const hit=event=>{
  const page=event.target?.closest?.(".page");if(!page)return null;
  const app=getApp(),manager=managerFor(app),index=Number(page.dataset.pageNumber)-1;
  const view=Number.isInteger(index)&&index>=0?app?.pdfViewer?.getPageView(index):null;
  if(!app?.pdfDocument||!manager||view?.div!==page)return null;
  const editors=[...manager.getEditors(index)].filter(editor=>
   ["ink","highlight","stamp","freetext"].includes(editor.editorType)&&!editor.deleted&&editor.parent&&editor.div?.isConnected);
  if(editors.some(editor=>editor.editorType==="freetext"&&editor.isInEditMode?.()&&editor.div.contains(event.target)))return null;
  if(event.button===0&&event.clientX===0&&event.clientY===0){
   const div=event.target?.closest?.(".highlightEditor");
   const editor=editors.find(item=>item.editorType==="highlight"&&item.div===div);
   if(editor){const r=div.getBoundingClientRect();return{editor,manager,document:app.pdfDocument,x:r.left+r.width/2,y:r.top+r.height/2};}
  }
  const candidates=[];
  // Touch and pen need a wider target than a mouse cursor.
  const touch=event.pointerType==="touch";
  for(const [position,editor]of editors.entries()){
   const r=editor.div.getBoundingClientRect();
   const distanceToBox=Math.hypot(Math.max(r.left-event.clientX,0,event.clientX-r.right),Math.max(r.top-event.clientY,0,event.clientY-r.bottom));
   const tolerance=editor.editorType==="highlight"?(touch?9:3):editor.editorType==="ink"?(touch?11:5):(touch?4:0);
   if(!(r.width>0&&r.height>0)||distanceToBox>tolerance+4)continue;
   let distance=distanceToBox;
   if(editor.editorType==="ink"||editor.editorType==="highlight"){
    try{distance=measureEditorDistance(editor,view,event.clientX,event.clientY).distance;}
    catch(error){console.warn("Highlight menu: skipped geometry",editor.id,error);continue;}
   }
   const order=doc.__pdfAnnotationOrder?.getSaveOrder?.(editor)?.order;
   candidates.push({editor,distance,tolerance,index:position,
    order:Number.isFinite(order)?order:Number(win.getComputedStyle(editor.div).zIndex)||0});
  }
  const editor=chooseHighlightContextTarget(candidates);
  return editor?{editor,manager,document:app.pdfDocument,x:event.clientX,y:event.clientY}:null;
 };
 translate();listen(cancel,"click",close);
 if(autoOpenOnContextMenu){
  listen(win,"contextmenu",event=>{
   if(destroyed||!canEdit())return;
   try{
    const selection=hit(event);if(!selection)return;
    event.preventDefault();event.stopImmediatePropagation();
    if(beforeEdit?.()===false)return;
    doc.__pdfImageContextMenu?.close?.();doc.__pdfInkPropertyPopover?.close?.();doc.__pdfTextPropertyPopover?.close?.();
    open(selection);
   }catch(error){close();fail(error);}
  },{capture:true,passive:false});
 }
 listen(popup,"submit",event=>{
  event.preventDefault();event.stopPropagation();
  try{
   if(!supported(selected))throw new Error(t("unavailable"));
   if(beforeEdit?.()===false)return;
   const values=readHighlightProperties(selected.editor,types());
   const opacity=Number(opacityInput.value),thickness=Number(thicknessInput.value);
   if(!opacityInput.value.trim()||!Number.isFinite(opacity)||
     opacity<Number(opacityInput.min)||opacity>Number(opacityInput.max)||
     (values.isFree&&(!thicknessInput.value.trim()||!Number.isFinite(thickness)||
       thickness<Number(thicknessInput.min)||thickness>Number(thicknessInput.max))))
    throw new Error(t("invalid"));
   const changed=commitHighlightProperties({selection:selected,getApp,types:types(),
    color:input.value,opacity,thickness:values.isFree?thickness:undefined,onChange});
   close();if(changed)notify(t("changed"),3000);
  }catch(error){fail(error);}
 });
 listen(popup,"click",event=>event.stopPropagation());
 listen(win,"pointerdown",event=>{if(!popup.contains(event.target))close();},true);
 listen(win,"keydown",event=>{
  if(popup.hidden)return;
  if(popup.contains(event.target))event.stopImmediatePropagation();
  // Escape closes the popover even if focus has left it.
  if(event.key==="Escape"){event.preventDefault();close();}
 },true);
 listen(doc,"scroll",event=>{if(!popup.contains(event.target))close();},true);
 listen(win,"resize",close);listen(win,"blur",()=>{if(!selected||!live(selected,getApp))close();});
 const outer=globalThis.document;if(outer&&outer!==doc)listen(outer,"pointerdown",close,true);
 const bus=getApp()?.eventBus;
 for(const name of ["pagesdestroy","documentloaded","scalechanging","rotationchanging"]){bus?.on(name,close);cleanups.push(()=>bus?.off(name,close));}
 const unsubscribe=onLanguageChange(()=>{close();translate();});
 const controller={open,close,canEdit:supported,destroy(){
  if(destroyed)return;destroyed=true;close();if(typeof unsubscribe==="function")unsubscribe();
  for(const cleanup of cleanups.reverse())cleanup();popup.remove();delete doc.__pdfHighlightProperties;
 }};
 doc.__pdfHighlightProperties=controller;listen(win,"pagehide",()=>controller.destroy(),{once:true});return controller;
}
