import { t, onLanguageChange } from "./i18n.js";

export function installButtonGlass({getFrame,doc=document}) {
  if(doc.__pdfButtonGlass)return doc.__pdfButtonGlass;
  const KEY='pdfAppGlassButtons.v1',win=doc.defaultView;
  const href=new URL('button-glass.css',doc.baseURI).href;
  let enabled=true,watchedFrame=null,drag=null,suppressUntil=0;
  try{enabled=win.localStorage.getItem(KEY)!=='false';}catch{}

  const isPowerSavingActive=()=>doc.documentElement.getAttribute('data-power-saving')==='on';
  const getEffectiveEnabled=()=>enabled && !isPowerSavingActive();

  const applyDoc=target=>{
    if(!target?.documentElement)return;
    const value=getEffectiveEnabled()?'on':'off';
    if(target.documentElement.getAttribute('data-ui-glass')!==value)
      target.documentElement.setAttribute('data-ui-glass',value);
    if(target.head&&!target.getElementById('pdfButtonGlassStyles')){
      const link=target.createElement('link');link.id='pdfButtonGlassStyles';link.rel='stylesheet';link.href=href;
      target.head.append(link);
    }
  };
  const frameLoad=()=>{try{applyDoc(getFrame()?.contentDocument);}catch(error){console.warn('Failed to apply button glass styles',error);}};
  const bindFrame=()=>{
    const frame=getFrame();
    if(frame!==watchedFrame){
      watchedFrame?.removeEventListener('load',frameLoad);
      watchedFrame=frame;watchedFrame?.addEventListener('load',frameLoad);
    }
    frameLoad();
  };

  const sync = () => {
    const section = doc.getElementById("pdfGlassEffectSection");

    const heading = section?.querySelector("h3");
    const button = doc.getElementById("pdfGlassEffectSwitch");

    const setText = (element, key) => {
      if (!element) return;
      const value = t(key);
      if (element.textContent !== value) element.textContent = value;
    };

    setText(heading, "effectsHeading");

    if (button) {
      const forcedOff=isPowerSavingActive();
      const checked = String(getEffectiveEnabled());
      if (button.getAttribute("aria-checked") !== checked) button.setAttribute("aria-checked", checked);
      button.disabled = forcedOff;
      button.setAttribute("aria-disabled", String(forcedOff));
      const reason = forcedOff ? t("settingDisabledByPowerSaving") : "";
      if (button.title !== reason) button.title = reason;
      const row = button.closest(".glassEffectRow");
      if (row) {
        row.classList.toggle("is-setting-disabled", forcedOff);
        if (row.title !== reason) row.title = reason;
      }
      if (heading) heading.style.color = forcedOff ? "#98a2b3" : "";
    }

  };

  const setEnabled=value=>{
    if(isPowerSavingActive())return;
    enabled=!!value;applyDoc(doc);bindFrame();sync();
    try{win.localStorage.setItem(KEY,String(enabled));}catch{}
  };
  const mount=()=>{
    bindFrame();
    const dialog=doc.getElementById('pdfAppSettings');if(!dialog)return;
    if(doc.getElementById('pdfGlassEffectSection')){sync();return;}
    const section=doc.createElement('section');section.id='pdfGlassEffectSection';section.dataset.settingsCategory='appearance';
    const row=doc.createElement('div');row.className='glassEffectRow glassEffectHeadingRow';
    const heading=doc.createElement('h3');heading.id='pdfGlassEffectHeading';heading.textContent=t('effectsHeading');
    const button=doc.createElement('button');button.id='pdfGlassEffectSwitch';button.type='button';
    button.setAttribute('role','switch');button.setAttribute('aria-labelledby',heading.id);
    const thumb=doc.createElement('span');thumb.className='glassEffectThumb';thumb.setAttribute('aria-hidden','true');
    button.append(thumb);row.append(heading,button);
    section.append(row);
    const footer=dialog.querySelector('footer');
    if(footer)dialog.insertBefore(section,footer);else dialog.append(section);
    const clear=()=>{
      const previous=drag;drag=null;button.style.removeProperty('--glass-thumb-x');
      if(previous){try{button.releasePointerCapture(previous.id);}catch{}}
    };
    button.addEventListener('pointerdown',event=>{
      if(event.button!==0||isPowerSavingActive())return;
      drag={id:event.pointerId,x:event.clientX,moved:false};
      try{button.setPointerCapture(event.pointerId);}catch{}
    });
    button.addEventListener('pointermove',event=>{
      if(!drag||event.pointerId!==drag.id)return;
      const dx=event.clientX-drag.x;if(Math.abs(dx)>6)drag.moved=true;
      if(!drag.moved)return;
      if(event.cancelable)event.preventDefault();
      button.style.setProperty('--glass-thumb-x',Math.max(0,Math.min(22,(getEffectiveEnabled()?22:0)+dx))+'px');
    });
    button.addEventListener('pointerup',event=>{
      if(!drag||event.pointerId!==drag.id)return;
      const dx=event.clientX-drag.x,moved=drag.moved;clear();
      if(moved){suppressUntil=Date.now()+450;setEnabled(dx>=0);}
    });
    button.addEventListener('pointercancel',()=>{if(drag?.moved)suppressUntil=Date.now()+450;clear();});
    button.addEventListener('lostpointercapture',()=>{if(drag)clear();});
    button.addEventListener('click',event=>{
      if(isPowerSavingActive()){event.preventDefault();return;}
      if(event.detail>0&&Date.now()<suppressUntil){event.preventDefault();return;}
      setEnabled(!enabled);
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
    enabled = true;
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

  doc.__pdfButtonGlass = controller;
  return controller;
}
