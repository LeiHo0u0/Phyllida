// Sidebar overlay/docked toggle for the supplied PDF.js views manager.
import { t, onLanguageChange } from "./i18n.js";

export function installSidebarLayoutToggle({doc,app,onLayoutChange,onBeforeChange}) {
  if(doc.__sidebarLayoutToggle)return doc.__sidebarLayoutToggle;
  const win=doc.defaultView,root=doc.documentElement;
  const outer=doc.getElementById('outerContainer');
  const container=doc.getElementById('viewerContainer');
  const sidebar=app.viewsManager?.sidebarContainer||doc.getElementById('viewsManager')||doc.getElementById('sidebarContainer');
  if(!outer||!container||!sidebar)throw new Error(t("sidebarContainerMissing"));
  const KEY='pdfSidebarDocked.v1';
  let docked=false;
  try{docked=win.localStorage.getItem(KEY)==='true';}catch{}
  const label=doc.createElement('label');
  label.id='customSidebarLayoutOption';
  const checkbox=doc.createElement('input');
  checkbox.id='customSidebarDocked';checkbox.type='checkbox';checkbox.checked=docked;
  checkbox.setAttribute("aria-label", t("sidebarDockedAria"));
  const caption=doc.createElement('span');caption.textContent = t("sidebarDockedShort");
  label.append(checkbox,caption);sidebar.append(label);
  label.title = t("sidebarDockedTitle");
  root.classList.add('custom-sidebar-layout');
  let frame=0,resizeTimer=null,destroyed=false,previousOffset=null;
  let previousOpen=null,previousDocked=null;
  const opened=()=>!!(app.viewsManager||app.pdfSidebar)?.isOpen||
    /\b(viewsManagerOpen|sidebarOpen)\b/.test(outer.className);
  const dispatchResize=()=>{
    if(destroyed)return;
    app.eventBus?.dispatch('resize',{source:controller});
  };
  const update=()=>{
    frame=0;if(destroyed)return;
    const open=opened();
    const width=Math.max(0,Math.round(sidebar.getBoundingClientRect().width||sidebar.offsetWidth||0));
    const offset=docked&&open?width:0;
    if(previousOffset===offset&&previousOpen===open&&previousDocked===docked)return;
    previousOffset=offset;previousOpen=open;previousDocked=docked;
    checkbox.checked=docked;
    root.classList.toggle('custom-sidebar-docked',docked);
    root.style.setProperty('--custom-sidebar-offset',offset+'px');
    // Sidebar animation in the user's skin lasts 300ms; dispatch again after layout settles.
    clearTimeout(resizeTimer);resizeTimer=win.setTimeout(dispatchResize,360);
    win.requestAnimationFrame(dispatchResize);
    onLayoutChange?.({docked,open,width,offset});
  };
  const schedule=()=>{if(!destroyed&&!frame)frame=win.requestAnimationFrame(update);};
  const change=()=>{
    const next=checkbox.checked;
    try{onBeforeChange?.();}
    catch(error){checkbox.checked=docked;console.error('Failed to toggle sidebar layout', error);return;}
    docked=next;
    try{win.localStorage.setItem(KEY,String(docked));}catch{}
    update();
  };
  checkbox.addEventListener('change',change);
  for(const type of ['pointerdown','click','dblclick'])label.addEventListener(type,event=>event.stopPropagation());
  const mutation=new win.MutationObserver(schedule);
  mutation.observe(outer,{attributes:true,attributeFilter:['class']});
  mutation.observe(sidebar,{attributes:true,attributeFilter:['class','style','hidden']});
  const observer=new win.ResizeObserver(entries=>{
    if(entries.some(entry=>entry.target===sidebar))schedule();
    // Fit-to-width needs the final, reduced container width, not only its initial width.
    if(entries.some(entry=>entry.target===container)){
      clearTimeout(resizeTimer);resizeTimer=win.setTimeout(dispatchResize,90);
    }
  });
  observer.observe(sidebar);observer.observe(container);
  win.addEventListener('resize',schedule);
  const busHandler=()=>schedule();
  app.eventBus?.on('sidebarviewchanged',busHandler);

  const renderLanguage = () => {
    checkbox.setAttribute("aria-label", t("sidebarDockedAria"));
    caption.textContent = t("sidebarDockedShort");
    label.title = t("sidebarDockedTitle");
  };

  const stopLanguageUpdates = onLanguageChange(renderLanguage);

  const controller={
    update:schedule,
    get docked(){return docked;},
    destroy(){
      if(destroyed)return;
      destroyed=true;
      if(frame)win.cancelAnimationFrame(frame);
      clearTimeout(resizeTimer);mutation.disconnect();observer.disconnect();
      win.removeEventListener('resize',schedule);
      app.eventBus?.off('sidebarviewchanged',busHandler);
      stopLanguageUpdates();
      label.remove();root.classList.remove('custom-sidebar-layout','custom-sidebar-docked');
      root.style.removeProperty('--custom-sidebar-offset');
      delete doc.__sidebarLayoutToggle;
    },
  };
  doc.__sidebarLayoutToggle=controller;
  win.addEventListener('unload',()=>controller.destroy(),{once:true});
  update();return controller;
}
