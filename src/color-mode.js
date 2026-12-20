import { t, onLanguageChange } from "./i18n.js";

export function installColorMode({getFrame,doc=document}) {
  if(doc.__pdfAppColorMode)return doc.__pdfAppColorMode;
  const KEY='pdfAppColorMode.v1',win=doc.defaultView;
  const href=new URL('color-mode.css',doc.baseURI).href;
  let theme='light',watchedFrame=null,drag=null,suppressUntil=0;
  try{const saved=win.localStorage.getItem(KEY);if(saved==='dark'||saved==='light')theme=saved;}catch{}

  const isPowerSavingActive=()=>doc.documentElement.getAttribute('data-power-saving')==='on';
  const getEffectiveTheme=()=>isPowerSavingActive()?'dark':theme;

  const ensureStyles=target=>{
    if(!target?.head||target.getElementById('pdfAppColorModeStyles'))return;
    const link=target.createElement('link');link.id='pdfAppColorModeStyles';link.rel='stylesheet';link.href=href;
    target.head.append(link);
  };
  const applyDoc=target=>{
    if(!target?.documentElement)return;
    const effective=getEffectiveTheme();
    if(target.documentElement.getAttribute('data-app-theme')!==effective)
      target.documentElement.setAttribute('data-app-theme',effective);
    ensureStyles(target);
  };
  const frameLoad=()=>{
    try{applyDoc(getFrame()?.contentDocument);}catch(error){console.warn('Failed to apply PDF UI color mode',error);}
  };
  const bindFrame=()=>{
    const frame=getFrame();
    if(frame!==watchedFrame){
      watchedFrame?.removeEventListener('load',frameLoad);
      watchedFrame=frame;watchedFrame?.addEventListener('load',frameLoad);
    }
    frameLoad();
  };

  const sync = () => {
    const section = doc.getElementById("pdfColorModeSection");
    const heading = section?.querySelector("h3");
    const button = doc.getElementById("pdfColorModeSwitch");

    const setText = (element, key) => {
      if (!element) return;
      const value = t(key);
      if (element.textContent !== value) element.textContent = value;
    };

    setText(heading, "appearanceHeading");

    if (button) {
      const forcedDark=isPowerSavingActive();
      const effective=getEffectiveTheme();
      const checked = String(effective === "dark");
      if (button.getAttribute("aria-checked") !== checked) button.setAttribute("aria-checked", checked);
      button.disabled = forcedDark;
      button.setAttribute("aria-disabled", String(forcedDark));
      const reason = forcedDark ? t("settingDisabledByPowerSaving") : "";
      if (button.title !== reason) button.title = reason;
      const row = button.closest(".colorModeRow");
      if (row) {
        row.classList.toggle("is-setting-disabled", forcedDark);
        if (row.title !== reason) row.title = reason;
      }
      if (heading) heading.style.color = forcedDark ? "#98a2b3" : "";
    }
  };

  const setTheme=value=>{
    if(value!=='dark'&&value!=='light')return;
    if(isPowerSavingActive())return;
    theme=value;applyDoc(doc);bindFrame();sync();
    try{win.localStorage.setItem(KEY,theme);}catch{}
  };
  const mount=()=>{
    bindFrame();
    const dialog=doc.getElementById('pdfAppSettings');
    if(!dialog)return;
    if(doc.getElementById('pdfColorModeSection')){sync();return;}
    const section=doc.createElement('section');section.id='pdfColorModeSection';section.dataset.settingsCategory='appearance';
    const row=doc.createElement('div');row.className='colorModeRow colorModeHeadingRow';
    const heading=doc.createElement('h3');heading.id='pdfColorModeHeading';
    const button=doc.createElement('button');button.id='pdfColorModeSwitch';button.type='button';
    button.setAttribute('role','switch');button.setAttribute('aria-labelledby',heading.id);
    const thumb=doc.createElement('span');thumb.className='colorModeThumb';thumb.setAttribute('aria-hidden','true');
    button.append(thumb);row.append(heading,button);
    section.append(row);
    const first=dialog.querySelector('section');
    if(first)dialog.insertBefore(section,first);else dialog.append(section);
    const clearDrag=()=>{
      const previous=drag;drag=null;
      button.style.removeProperty('--theme-thumb-x');
      if(previous){try{button.releasePointerCapture(previous.id);}catch{}}
    };
    button.addEventListener('pointerdown',event=>{
      if(event.button!==0||isPowerSavingActive())return;
      drag={id:event.pointerId,x:event.clientX,moved:false};
      try{button.setPointerCapture(event.pointerId);}catch{}
    });
    button.addEventListener('pointermove',event=>{
      if(!drag||event.pointerId!==drag.id)return;
      const delta=event.clientX-drag.x;
      if(Math.abs(delta)>6)drag.moved=true;
      if(!drag.moved)return;
      if(event.cancelable)event.preventDefault();
      const start=getEffectiveTheme()==='dark'?22:0;
      button.style.setProperty('--theme-thumb-x',Math.max(0,Math.min(22,start+delta))+'px');
    });
    button.addEventListener('pointerup',event=>{
      if(!drag||event.pointerId!==drag.id)return;
      const delta=event.clientX-drag.x,moved=drag.moved;
      clearDrag();
      if(moved){
        suppressUntil=Date.now()+450;
        setTheme(delta>=0?'dark':'light');
      }
    });
    button.addEventListener('pointercancel',()=>{
      if(drag?.moved)suppressUntil=Date.now()+450;
      clearDrag();
    });
    button.addEventListener('lostpointercapture',()=>{if(drag)clearDrag();});
    button.addEventListener('click',event=>{
      if(isPowerSavingActive()){event.preventDefault();return;}
      if(event.detail>0&&Date.now()<suppressUntil){event.preventDefault();return;}
      setTheme(theme==='dark'?'light':'dark');
    });
    sync();
  };

  const stopLanguageUpdates = onLanguageChange(sync);

  win.addEventListener(
    "pagehide",
    stopLanguageUpdates,
    { once: true }
  );

  if(doc.documentElement){
    new MutationObserver(()=>{
      applyDoc(doc);bindFrame();sync();
    }).observe(doc.documentElement,{attributes:true,attributeFilter:['data-power-saving']});
  }

  applyDoc(doc);
  bindFrame();
  mount();

  win.addEventListener("pdf:settings-reset", () => {
    theme = "light";
    try { win.localStorage.removeItem(KEY); } catch {}
    applyDoc(doc);
    bindFrame();
    sync();
  });

  const controller = {
    get theme() {
      return theme;
    },
    setTheme,
    mount,
  };

  doc.__pdfAppColorMode = controller;
  return controller;
}
