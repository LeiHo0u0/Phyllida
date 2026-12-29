import { t, onLanguageChange } from "./i18n.js";
import { createThirdPartyLicensesDialog } from "./third-party-licenses.js";

export function createAppSettings({getFrame,beforeOpen,onSidebarChanged,doc=document}) {
  if(doc.__pdfAppSettings)return doc.__pdfAppSettings;
  const KEY='pdfSidebarDocked.v1';
  if(!doc.getElementById('pdfAppSettingsStyles')){
    const link=doc.createElement('link');link.id='pdfAppSettingsStyles';link.rel='stylesheet';
    link.href=new URL('settings-window.css',doc.baseURI).href;doc.head.append(link);
  }
  const dialog=doc.createElement('dialog');dialog.id='pdfAppSettings';
  dialog.setAttribute('aria-labelledby','pdfAppSettingsTitle');
  const header=doc.createElement('header');
  const title=doc.createElement('h2');title.id='pdfAppSettingsTitle';title.textContent=t('settings');
  const closeButton=doc.createElement('button');closeButton.type='button';closeButton.className='settingsClose';
  closeButton.textContent='\u00D7';closeButton.setAttribute('aria-label',t('settingsClose'));header.append(title,closeButton);

  const SETTINGS_CATEGORIES = [
    { id: 'appearance', labelKey: 'settingsCategoryAppearance', icon: '\uE790' },
    { id: 'power', labelKey: 'settingsCategoryPower', icon: '\uEC0A' },
    { id: 'reading', labelKey: 'settingsCategoryReading', icon: '\uE736' },
    { id: 'files', labelKey: 'settingsCategoryFiles', icon: '\uE8B7' },
    { id: 'editing', labelKey: 'settingsCategoryEditing', icon: '\uE70F' },
    { id: 'language', labelKey: 'settingsCategoryLanguage', icon: '\uE774' },
  ];
  const SECTION_CATEGORY_BY_ID = {
    pdfColorModeSection: 'appearance',
    pdfGlassEffectSection: 'appearance',
    pdfAnimationSection: 'appearance',
    pdfPowerSavingSection: 'power',
    pdfQuickFlipSection: 'reading',
    pdfSidebarSection: 'reading',
    pdfOpenInNewWindowSection: 'files',
    pdfMultiWindowSection: 'files',
    pdfFileShortcutSection: 'files',
    pdfRecentFilesLimitSection: 'files',
    pdfAutoSaveSection: 'editing',
    pdfDeletePageWarningSection: 'editing',
    pdfLanguageSection: 'language',
    pdfFontSizeSection: 'language',
  };
  const CATEGORY_SECTION_ORDER = [
    'pdfColorModeSection', 'pdfGlassEffectSection', 'pdfAnimationSection',
    'pdfPowerSavingSection',
    'pdfQuickFlipSection', 'pdfSidebarSection',
'pdfRecentFilesLimitSection',
    'pdfAutoSaveSection', 'pdfDeletePageWarningSection',
    'pdfLanguageSection', 'pdfFontSizeSection',
  ];
  let activeSettingsCategory = SETTINGS_CATEGORIES[0].id;
  const tabsNav = doc.createElement('nav');
  tabsNav.className = 'settingsCategoryTabs';
  tabsNav.setAttribute('aria-label', t('settings'));
  const tabButtons = new Map();
  for (const cat of SETTINGS_CATEGORIES) {
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'settingsCategoryTab ico';
    btn.dataset.category = cat.id;
    btn.textContent = cat.icon;
    const categoryLabel = t(cat.labelKey);
    btn.setAttribute('aria-label', categoryLabel);
    btn.title = categoryLabel;
    btn.setAttribute('aria-pressed', String(cat.id === activeSettingsCategory));
    btn.addEventListener('click', () => setActiveSettingsCategory(cat.id));
    tabButtons.set(cat.id, btn);
    tabsNav.append(btn);
  }

  const section=doc.createElement('section');
  section.id='pdfSidebarSection';
  section.dataset.settingsCategory='reading';
  const row=doc.createElement('div');row.className='settingsCheckRow sidebarSwitchRow sidebarHeadingRow';
  const heading=doc.createElement('h3');heading.id='settingsSidebarDockedHeading';heading.textContent=t('sidebarOverview');
  const button=doc.createElement('button');button.type='button';button.id='settingsSidebarDocked';
  button.setAttribute('role','switch');button.setAttribute('aria-labelledby',heading.id);
  button.setAttribute('aria-checked','false');
  const thumb=doc.createElement('span');thumb.className='sidebarSwitchThumb';thumb.setAttribute('aria-hidden','true');button.append(thumb);
  row.append(heading,button);
  const sidebarHelp=doc.createElement('p');sidebarHelp.className='settingsHelp';sidebarHelp.textContent=t('sidebarDocked');
  section.append(row,sidebarHelp);
  const status=doc.createElement('p');status.className='settingsStatus';status.setAttribute('role','status');

  const qfSection=doc.createElement('section');
  qfSection.id='pdfQuickFlipSection';
  qfSection.dataset.settingsCategory='reading';
  const qfRow=doc.createElement('div');
  qfRow.className='settingsCheckRow quickFlipSwitchRow quickFlipHeadingRow';
  const qfLabel=doc.createElement('h3');
  qfLabel.id='settingsQuickFlipLabel';
  const qfButton=doc.createElement('button');
  qfButton.type='button';
  qfButton.id='settingsQuickFlipEnabled';
  qfButton.setAttribute('role','switch');
  qfButton.setAttribute('aria-labelledby',qfLabel.id);
  qfButton.setAttribute('aria-checked','false');
  const qfThumb=doc.createElement('span');
  qfThumb.className='quickFlipSwitchThumb';
  qfThumb.setAttribute('aria-hidden','true');
  qfButton.append(qfThumb);
  const qfStatus=doc.createElement('p');
  qfStatus.className='settingsHelp';
  qfRow.append(qfLabel,qfButton);
  qfSection.append(qfRow,qfStatus);

  const fsSection=doc.createElement('section');
  fsSection.id='pdfFileShortcutSection';
  fsSection.dataset.settingsCategory='files';
  const fsHeading=doc.createElement('h3');
  const fsRow=doc.createElement('div');
  fsRow.className='settingsCheckRow fileShortcutSwitchRow';
  const fsLabel=doc.createElement('span');
  fsLabel.id='settingsFileShortcutLabel';
  const fsButton=doc.createElement('button');
  fsButton.type='button';
  fsButton.id='settingsFileShortcutEnabled';
  fsButton.setAttribute('role','switch');
  fsButton.setAttribute('aria-labelledby',fsLabel.id);
  fsButton.setAttribute('aria-checked','true');
  const fsThumb=doc.createElement('span');
  fsThumb.className='fileShortcutSwitchThumb';
  fsThumb.setAttribute('aria-hidden','true');
  fsButton.append(fsThumb);
  const fsStatus=doc.createElement('p');
  fsStatus.className='settingsHelp';
  fsRow.append(fsLabel,fsButton);
  fsSection.append(fsHeading,fsRow,fsStatus);

  const asSection=doc.createElement('section');
  asSection.id='pdfAutoSaveSection';
  asSection.dataset.settingsCategory='editing';
  const asHeading=doc.createElement('h3');
  const asRow=doc.createElement('div');
  asRow.className='settingsCheckRow autoSaveSwitchRow';
  const asLabel=doc.createElement('span');
  asLabel.id='settingsAutoSaveLabel';
  const asButton=doc.createElement('button');
  asButton.type='button';
  asButton.id='settingsAutoSaveEnabled';
  asButton.setAttribute('role','switch');
  asButton.setAttribute('aria-labelledby',asLabel.id);
  asButton.setAttribute('aria-checked','false');
  const asThumb=doc.createElement('span');
  asThumb.className='autoSaveSwitchThumb';
  asThumb.setAttribute('aria-hidden','true');
  asButton.append(asThumb);
  asRow.append(asLabel,asButton);
  asSection.append(asHeading,asRow);

  const oinwSection=doc.createElement('section');
  oinwSection.id='pdfOpenInNewWindowSection';
  oinwSection.dataset.settingsCategory='files';
  const oinwHeading=doc.createElement('h3');
  const oinwRow=doc.createElement('div');
  oinwRow.className='settingsCheckRow openInNewWindowSwitchRow';
  const oinwLabel=doc.createElement('span');
  oinwLabel.id='settingsOpenInNewWindowLabel';
  const oinwButton=doc.createElement('button');
  oinwButton.type='button';
  oinwButton.id='settingsOpenInNewWindowEnabled';
  oinwButton.setAttribute('role','switch');
  oinwButton.setAttribute('aria-labelledby',oinwLabel.id);
  oinwButton.setAttribute('aria-checked','false');
  const oinwThumb=doc.createElement('span');
  oinwThumb.className='openInNewWindowSwitchThumb';
  oinwThumb.setAttribute('aria-hidden','true');
  oinwButton.append(oinwThumb);
  const oinwStatus=doc.createElement('p');
  oinwStatus.className='settingsHelp';
  oinwRow.append(oinwLabel,oinwButton);
  oinwSection.append(oinwHeading,oinwRow,oinwStatus);

  const mwSection=doc.createElement('section');
  mwSection.id='pdfMultiWindowSection';
  mwSection.dataset.settingsCategory='files';
  const mwHeading=doc.createElement('h3');
  const mwRow=doc.createElement('div');
  mwRow.className='settingsCheckRow multiWindowSwitchRow';
  const mwLabel=doc.createElement('span');
  mwLabel.id='settingsMultiWindowLabel';
  const mwButton=doc.createElement('button');
  mwButton.type='button';
  mwButton.id='settingsMultiWindowEnabled';
  mwButton.setAttribute('role','switch');
  mwButton.setAttribute('aria-labelledby',mwLabel.id);
  mwButton.setAttribute('aria-checked','false');
  const mwThumb=doc.createElement('span');
  mwThumb.className='multiWindowSwitchThumb';
  mwThumb.setAttribute('aria-hidden','true');
  mwButton.append(mwThumb);
  const mwStatus=doc.createElement('p');
  mwStatus.className='settingsHelp';
  mwRow.append(mwLabel,mwButton);
  mwSection.append(mwHeading,mwRow,mwStatus);

  const dpwSection=doc.createElement('section');
  dpwSection.id='pdfDeletePageWarningSection';
  dpwSection.dataset.settingsCategory='editing';
  const dpwHeading=doc.createElement('h3');
  const dpwRow=doc.createElement('div');
  dpwRow.className='settingsCheckRow deletePageWarningSwitchRow';
  const dpwLabel=doc.createElement('span');
  dpwLabel.id='settingsDeletePageWarningLabel';
  const dpwButton=doc.createElement('button');
  dpwButton.type='button';
  dpwButton.id='settingsDeletePageWarningEnabled';
  dpwButton.setAttribute('role','switch');
  dpwButton.setAttribute('aria-labelledby',dpwLabel.id);
  dpwButton.setAttribute('aria-checked','true');
  const dpwThumb=doc.createElement('span');
  dpwThumb.className='deletePageWarningSwitchThumb';
  dpwThumb.setAttribute('aria-hidden','true');
  dpwButton.append(dpwThumb);
  const dpwStatus=doc.createElement('p');
  dpwStatus.className='settingsHelp';
  dpwRow.append(dpwLabel,dpwButton);
  dpwSection.append(dpwHeading,dpwRow,dpwStatus);

  const recentLimitSection=doc.createElement('section');
  recentLimitSection.id='pdfRecentFilesLimitSection';
  recentLimitSection.dataset.settingsCategory='files';
  const recentLimitHeading=doc.createElement('h3');
  const recentLimitRow=doc.createElement('div');
  recentLimitRow.className='settingsCheckRow recentFilesLimitRow';
  const recentLimitLabel=doc.createElement('span');
  recentLimitLabel.id='settingsRecentFilesLimitLabel';
  const recentLimitInput=doc.createElement('input');
  recentLimitInput.type='number';
  recentLimitInput.id='settingsRecentFilesLimit';
  recentLimitInput.min='1';
  recentLimitInput.max='100';
  recentLimitInput.step='1';
  recentLimitInput.inputMode='numeric';
  recentLimitInput.className='settingsNumberInput';
  recentLimitRow.append(recentLimitLabel,recentLimitInput);
  const recentLimitStatus=doc.createElement('p');
  recentLimitStatus.className='settingsHelp';
  recentLimitSection.append(recentLimitHeading,recentLimitRow,recentLimitStatus);

  const licensesButton=doc.createElement('button');
  licensesButton.type='button';
  licensesButton.className='settingsTextButton';
  licensesButton.textContent=t('thirdPartyLicensesOpen');
  const resetButton=doc.createElement('button');
  resetButton.type='button';
  resetButton.className='settingsResetButton';
  resetButton.textContent=t('settingsReset');

  const footer=doc.createElement('footer');
  const footerStart=doc.createElement('div');
  footerStart.className='settingsFooterStart';
  footerStart.append(licensesButton);
  const footerEnd=doc.createElement('div');
  footerEnd.className='settingsFooterEnd';
  const done=doc.createElement('button');
  done.type='button';done.className='settingsDone';done.textContent=t('done');
  footerEnd.append(resetButton,done);
  footer.append(footerStart,footerEnd);
  dialog.append(header,tabsNav,section,qfSection,fsSection,asSection,oinwSection,mwSection,dpwSection,recentLimitSection,status,footer);doc.body.append(dialog);

  function applySettingsCategory(categoryId = activeSettingsCategory) {
    activeSettingsCategory = SETTINGS_CATEGORIES.some(c => c.id === categoryId)
      ? categoryId
      : SETTINGS_CATEGORIES[0].id;
    for (const id of CATEGORY_SECTION_ORDER) {
      const el = dialog.querySelector('#' + id);
      if (el) dialog.insertBefore(el, status);
    }
    for (const cat of SETTINGS_CATEGORIES) {
      const btn = tabButtons.get(cat.id);
      if (!btn) continue;
      const active = cat.id === activeSettingsCategory;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    const children = Array.from(dialog.children);
    for (const child of children) {
      if (!(child instanceof doc.defaultView.HTMLElement)) continue;
      if (child === header || child === tabsNav || child === status || child === footer) continue;
      const cat = child.dataset?.settingsCategory || SECTION_CATEGORY_BY_ID[child.id] || '';
      if (!cat) continue;
      child.hidden = cat !== activeSettingsCategory;
    }
  }

  function setActiveSettingsCategory(categoryId) {
    applySettingsCategory(categoryId);
  }

  const licensesDialog=createThirdPartyLicensesDialog({
    doc,
    onReturn:(opener)=>{
      controller.open();
      const target = opener || licensesButton;
      try { target?.focus?.(); } catch {}
    },
  });

  let settingsStatusKey = "";
  let settingsStatusValues = {};

  let qfEnabled = false;
  let qfDrag = null;
  let qfSuppressUntil = 0;
  const QF_KEY = "pdfQuickFlip.v1";
  try { qfEnabled = doc.defaultView.localStorage.getItem(QF_KEY) === "true"; } catch {}

  let fileShortcutEnabled = true;
  let fileShortcutDrag = null;
  let fileShortcutSuppressUntil = 0;
  const FILE_SHORTCUT_KEY = "pdfFileShortcut.v1";
  try { fileShortcutEnabled = doc.defaultView.localStorage.getItem(FILE_SHORTCUT_KEY) !== "false"; } catch {}

  const RECENT_LIMIT_KEY = "pdfRecentFilesLimit.v1";
  const DEFAULT_RECENT_LIMIT = 10;
  function getRecentLimitSetting() {
    try {
      const raw = doc.defaultView.localStorage.getItem(RECENT_LIMIT_KEY);
      const n = Number(raw);
      if (Number.isInteger(n) && n >= 1 && n <= 100) return n;
    } catch {}
    return DEFAULT_RECENT_LIMIT;
  }
  function refreshRecentLimitSetting() {
    recentLimitInput.value = String(getRecentLimitSetting());
  }

  let asEnabled = false;
  let asDrag = null;
  let asSuppressUntil = 0;
  const AS_KEY = "pdfAutoSave.v1";
  try { asEnabled = doc.defaultView.localStorage.getItem(AS_KEY) === "true"; } catch {}

  function renderSettingsLanguage() {
    title.textContent = t("settings");
    closeButton.setAttribute("aria-label", t("settingsClose"));
    heading.textContent = t("sidebarOverview");
    sidebarHelp.textContent = t("sidebarDocked");
    qfLabel.textContent = t("quickFlipEnable");
    qfStatus.textContent = t("quickFlipHelp");
    fsHeading.textContent = t("fileShortcutHeading");
    fsStatus.textContent = t("fileShortcutHelp");
    asHeading.textContent = t("autoSaveHeading");
    oinwHeading.textContent = t("openInNewWindowHeading");
    oinwStatus.textContent = t("openInNewWindowHelp");
    mwHeading.textContent = t("multiWindowHeading");
    mwStatus.textContent = t("multiWindowHelp");
    dpwHeading.textContent = t("deletePageWarningHeading");
    dpwStatus.textContent = t("deletePageWarningHelp");
    recentLimitHeading.textContent = t("recentFilesLimitHeading");
    recentLimitLabel.textContent = t("recentFilesLimitLabel");
    licensesButton.textContent = t("thirdPartyLicensesOpen");
    resetButton.textContent = t("settingsReset");
    done.textContent = t("done");
    for (const cat of SETTINGS_CATEGORIES) {
      const btn = tabButtons.get(cat.id);
      if (btn) {
        const categoryLabel = t(cat.labelKey);
        btn.setAttribute('aria-label', categoryLabel);
        btn.title = categoryLabel;
      }
    }
    tabsNav.setAttribute("aria-label", t("settings"));

    refreshFileShortcutState();
    refreshRecentLimitSetting();
    refreshAsState();
    refreshDpwState();
    refreshOinwState();

    status.textContent = t(
      settingsStatusKey,
      settingsStatusValues
    );
  }

  function setSettingsStatus(key, values = {}) {
    settingsStatusKey = key;
    settingsStatusValues = values;
    status.textContent = t(key, values);
  }

  function showQfState(next) {
    qfEnabled = !!next;
    qfButton.setAttribute("aria-checked", String(qfEnabled));
  }
  function refreshQfState() {
    try { showQfState(doc.defaultView.localStorage.getItem(QF_KEY) === "true"); }
    catch { showQfState(false); }
  }
  function applyQfState(next) {
    showQfState(next);
    try { doc.defaultView.localStorage.setItem(QF_KEY, String(qfEnabled)); } catch {}
    try { doc.defaultView.__pdfSetQuickFlipEnabled?.(qfEnabled); } catch {}
  }
  const clearQfDrag = () => {
    const previous = qfDrag; qfDrag = null;
    qfButton.style.removeProperty("--quickflip-thumb-x");
    if (previous) { try { qfButton.releasePointerCapture(previous.id); } catch {} }
  };

  function showFileShortcutState(next) {
    fileShortcutEnabled = !!next;
    fsButton.setAttribute("aria-checked", String(fileShortcutEnabled));
  }
  function refreshFileShortcutState() {
    try { showFileShortcutState(doc.defaultView.localStorage.getItem(FILE_SHORTCUT_KEY) !== "false"); }
    catch { showFileShortcutState(true); }
  }
  function applyFileShortcutState(next) {
    showFileShortcutState(next);
    try { doc.defaultView.localStorage.getItem(FILE_SHORTCUT_KEY, String(fileShortcutEnabled)); } catch {}
  }
  const clearFileShortcutDrag = () => {
    const previous = fileShortcutDrag; fileShortcutDrag = null;
    fsButton.style.removeProperty("--fileshortcut-thumb-x");
    if (previous) { try { fsButton.releasePointerCapture(previous.id); } catch {} }
  };

  const isAutoSaveForced = () => {
    try { if (doc.defaultView.localStorage.getItem("pdfMultiWindowEnabled.v1") === "true") return true; } catch {}
    return !!globalThis.__pdfMultiWindowInstalled?.isActive?.();
  };
  function showAsState(next) {
    const forced = isAutoSaveForced();
    asEnabled = forced ? true : !!next;
    asButton.setAttribute("aria-checked", String(asEnabled));
    asButton.disabled = forced;
    asButton.setAttribute("aria-disabled", String(forced));
    const reason = forced ? t("autoSaveForcedByMultiWindow") : "";
    if (asButton.title !== reason) asButton.title = reason;
    const row = asButton.closest(".autoSaveSwitchRow");
    if (row) {
      row.classList.toggle("is-setting-disabled", forced);
      if (row.title !== reason) row.title = reason;
    }
    const dimColor = forced ? "#98a2b3" : "";
    if (asLabel) asLabel.style.color = dimColor;
    if (asHeading) asHeading.style.color = dimColor;
  }
  function refreshAsState() {
    try { showAsState(doc.defaultView.localStorage.getItem(AS_KEY) === "true"); }
    catch { showAsState(isAutoSaveForced()); }
  }
  function applyAsState(next) {
    if (isAutoSaveForced()) {
      showAsState(true);
      return;
    }
    showAsState(next);
    try { doc.defaultView.localStorage.setItem(AS_KEY, String(asEnabled)); } catch {}
    try { doc.defaultView.__pdfSetAutoSaveEnabled?.(asEnabled); } catch {}
  }
  const clearAsDrag = () => {
    const previous = asDrag; asDrag = null;
    asButton.style.removeProperty("--autosave-thumb-x");
    if (previous) { try { asButton.releasePointerCapture(previous.id); } catch {} }
  };

  const DPW_KEY = "pdfDeletePageWarning.v1";
  let dpwEnabled = true;
  let dpwDrag = null;
  let dpwSuppressUntil = 0;
  try { dpwEnabled = doc.defaultView.localStorage.getItem(DPW_KEY) !== "false"; } catch {}
  function showDpwState(next) {
    dpwEnabled = !!next;
    dpwButton.setAttribute("aria-checked", String(dpwEnabled));
  }
  function refreshDpwState() {
    try { dpwEnabled = doc.defaultView.localStorage.getItem(DPW_KEY) !== "false"; } catch {}
    showDpwState(dpwEnabled);
  }
  function applyDpwState(next) {
    showDpwState(next);
    try { doc.defaultView.localStorage.setItem(DPW_KEY, String(dpwEnabled)); } catch {}
  }
  const clearDpwDrag = () => {
    const previous = dpwDrag; dpwDrag = null;
    dpwButton.style.removeProperty("--dpw-thumb-x");
    if (previous) { try { dpwButton.releasePointerCapture(previous.id); } catch {} }
  };

  const OINW_KEY = "pdfOpenInNewWindow.v1";
  let oinwEnabled = false;
  let oinwDrag = null;
  let oinwSuppressUntil = 0;
  try { oinwEnabled = doc.defaultView.localStorage.getItem(OINW_KEY) === "true"; } catch {}
  function showOinwState(next) {
    oinwEnabled = !!next;
    oinwButton.setAttribute("aria-checked", String(oinwEnabled));
  }
  function refreshOinwState() {
    try { oinwEnabled = doc.defaultView.localStorage.getItem(OINW_KEY) === "true"; } catch {}
    showOinwState(oinwEnabled);
  }
  function applyOinwState(next) {
    showOinwState(next);
    try { doc.defaultView.localStorage.setItem(OINW_KEY, String(oinwEnabled)); } catch {}
  }
  const clearOinwDrag = () => {
    const previous = oinwDrag; oinwDrag = null;
    oinwButton.style.removeProperty("--openinnewwindow-thumb-x");
    if (previous) { try { oinwButton.releasePointerCapture(previous.id); } catch {} }
  };

  const MW_KEY = "pdfMultiWindowEnabled.v1";
  let mwEnabled = false;
  let mwDrag = null;
  let mwSuppressUntil = 0;
  try { mwEnabled = doc.defaultView.localStorage.getItem(MW_KEY) === "true"; } catch {}
  function showMwState(next) {
    mwEnabled = !!next;
    mwButton.setAttribute("aria-checked", String(mwEnabled));
  }
  function refreshMwState() {
    try { mwEnabled = doc.defaultView.localStorage.getItem(MW_KEY) === "true"; } catch {}
    showMwState(mwEnabled);
  }
  async function applyMwState(next) {
    const want = !!next;
    try { doc.defaultView.localStorage.setItem(MW_KEY, String(want)); } catch {}
    if (want) {
      try { doc.defaultView.localStorage.setItem(AS_KEY, "true"); } catch {}
    }
    showMwState(want);
    refreshAsState();
    const active = !!globalThis.__pdfMultiWindowInstalled?.isActive?.();
    const toggle = globalThis.__pdfToggleMultiWindow || globalThis.__pdfToggleMultiMonitor || globalThis.__pdfMultiWindowInstalled?.toggleMultiWindow;
    if (typeof toggle !== "function") {
      refreshAsState();
      return;
    }
    try {
      if (want && !active) {
        await toggle({
          setStatus: (key, values) => {
            if (key === "multiWindowNoPdf") return; // pref saved; will open on next file open
            if (key === "multiWindowFailed") setSettingsStatus(key, values);
          },
        });
      } else if (!want && active) {
        await toggle({
          setStatus: (key, values) => {
            if (key === "multiWindowFailed") setSettingsStatus(key, values);
          },
        });
      }
    } catch (error) {
      console.error("Multi-window toggle failed", error);
      setSettingsStatus("multiWindowFailed", { error: String(error?.message || error) });
    }
    refreshAsState();
  }
  const clearMwDrag = () => {
    const previous = mwDrag; mwDrag = null;
    mwButton.style.removeProperty("--multimonitor-thumb-x");
    if (previous) { try { mwButton.releasePointerCapture(previous.id); } catch {} }
  };

  const stopSettingsLanguageUpdates = onLanguageChange(
    renderSettingsLanguage
  );

  doc.defaultView.addEventListener(
    "pagehide",
    stopSettingsLanguageUpdates,
    { once: true }
  );

  refreshQfState();
  refreshFileShortcutState();
  refreshRecentLimitSetting();
  refreshAsState();
  refreshDpwState();
  refreshOinwState();
  refreshMwState();
  renderSettingsLanguage();

  let value=false,drag=null,suppressUntil=0;
  const context=()=>{
    let frameDoc=null;try{frameDoc=getFrame()?.contentDocument||null;}catch{}
    return{target:frameDoc?.getElementById('customSidebarDocked')||null,
      view:frameDoc?.defaultView||doc.defaultView};
  };
  const showState=next=>{value=!!next;button.setAttribute('aria-checked',String(value));};
  const refresh=()=>{
    const{target,view}=context();
    if(target){showState(target.checked);return;}
    try{showState(view.localStorage.getItem(KEY)==='true');}catch{showState(false);}
  };
  const apply=next=>{
    const{target,view}=context();
    try{
      if(target){
        target.checked=next;target.dispatchEvent(new view.Event('change',{bubbles:true}));
        showState(target.checked);
        if (target.checked !== next) {
          throw new Error(t("sidebarChangeRejected"));
        }
      }else{view.localStorage.setItem(KEY,String(next));showState(next);}
      let remembered=false;try{remembered=view.localStorage.getItem(KEY)===String(next);}catch{}
      setSettingsStatus(
        target
          ? remembered
            ? "settingsAppliedSaved"
            : "settingsAppliedUnsaved"
          : "settingsSavedPending"
      );
      onSidebarChanged?.();
    } catch (error) {
      console.error("Settings change failed", error);
      refresh();

      setSettingsStatus("settingsChangeFailed", {
        error: String(error?.message || error),
      });
    }
  };
  const clearDrag=()=>{
    const previous=drag;drag=null;button.style.removeProperty('--sidebar-thumb-x');
    if(previous){try{button.releasePointerCapture(previous.id);}catch{}}
  };
  button.addEventListener('pointerdown',event=>{
    if(event.button!==0)return;
    drag={id:event.pointerId,x:event.clientX,moved:false};
    try{button.setPointerCapture(event.pointerId);}catch{}
  });
  button.addEventListener('pointermove',event=>{
    if(!drag||event.pointerId!==drag.id)return;
    const dx=event.clientX-drag.x;if(Math.abs(dx)>6)drag.moved=true;
    if(!drag.moved)return;
    if(event.cancelable)event.preventDefault();
    button.style.setProperty('--sidebar-thumb-x',Math.max(0,Math.min(22,(value?22:0)+dx))+'px');
  });
  button.addEventListener('pointerup',event=>{
    if(!drag||event.pointerId!==drag.id)return;
    const dx=event.clientX-drag.x,moved=drag.moved;clearDrag();
    if(moved){suppressUntil=Date.now()+450;apply(dx>=0);}
  });
  button.addEventListener('pointercancel',()=>{if(drag?.moved)suppressUntil=Date.now()+450;clearDrag();});
  button.addEventListener('lostpointercapture',()=>{if(drag)clearDrag();});
  button.addEventListener('click',event=>{
    if(event.detail>0&&Date.now()<suppressUntil){event.preventDefault();return;}
    apply(!value);
  });
  closeButton.addEventListener('click',()=>dialog.close());done.addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>{ clearDrag(); clearQfDrag(); clearFileShortcutDrag(); clearAsDrag(); clearOinwDrag(); clearMwDrag(); });
  qfButton.addEventListener('pointerdown',event=>{
    if(event.button!==0)return;
    qfDrag={id:event.pointerId,x:event.clientX,moved:false};
    try{qfButton.setPointerCapture(event.pointerId);}catch{}
  });
  qfButton.addEventListener('pointermove',event=>{
    if(!qfDrag||event.pointerId!==qfDrag.id)return;
    const dx=event.clientX-qfDrag.x;if(Math.abs(dx)>6)qfDrag.moved=true;
    if(!qfDrag.moved)return;
    if(event.cancelable)event.preventDefault();
    qfButton.style.setProperty('--quickflip-thumb-x',Math.max(0,Math.min(22,(qfEnabled?22:0)+dx))+'px');
  });
  qfButton.addEventListener('pointerup',event=>{
    if(!qfDrag||event.pointerId!==qfDrag.id)return;
    const dx=event.clientX-qfDrag.x,moved=qfDrag.moved;clearQfDrag();
    if(moved){qfSuppressUntil=Date.now()+450;applyQfState(dx>=0);}
  });
  qfButton.addEventListener('pointercancel',()=>{if(qfDrag?.moved)qfSuppressUntil=Date.now()+450;clearQfDrag();});
  qfButton.addEventListener('lostpointercapture',()=>{if(qfDrag)clearQfDrag();});
  qfButton.addEventListener('click',event=>{
    if(event.detail>0&&Date.now()<qfSuppressUntil){event.preventDefault();return;}
    applyQfState(!qfEnabled);
  });
  fsButton.addEventListener('pointerdown',event=>{
    if(event.button!==0)return;
    fileShortcutDrag={id:event.pointerId,x:event.clientX,moved:false};
    try{fsButton.setPointerCapture(event.pointerId);}catch{}
  });
  fsButton.addEventListener('pointermove',event=>{
    if(!fileShortcutDrag||event.pointerId!==fileShortcutDrag.id)return;
    const dx=event.clientX-fileShortcutDrag.x;if(Math.abs(dx)>6)fileShortcutDrag.moved=true;
    if(!fileShortcutDrag.moved)return;
    if(event.cancelable)event.preventDefault();
    fsButton.style.setProperty('--fileshortcut-thumb-x',Math.max(0,Math.min(22,(fileShortcutEnabled?22:0)+dx))+'px');
  });
  fsButton.addEventListener('pointerup',event=>{
    if(!fileShortcutDrag||event.pointerId!==fileShortcutDrag.id)return;
    const dx=event.clientX-fileShortcutDrag.x,moved=fileShortcutDrag.moved;clearFileShortcutDrag();
    if(moved){fileShortcutSuppressUntil=Date.now()+450;applyFileShortcutState(dx>=0);}
  });
  fsButton.addEventListener('pointercancel',()=>{if(fileShortcutDrag?.moved)fileShortcutSuppressUntil=Date.now()+450;clearFileShortcutDrag();});
  fsButton.addEventListener('lostpointercapture',()=>{if(fileShortcutDrag)clearFileShortcutDrag();});
  fsButton.addEventListener('click',event=>{
    if(event.detail>0&&Date.now()<fileShortcutSuppressUntil){event.preventDefault();return;}
    applyFileShortcutState(!fileShortcutEnabled);
  });

  asButton.addEventListener('pointerdown',event=>{
    if(isAutoSaveForced())return;
    if(event.button!==0)return;
    asDrag={id:event.pointerId,x:event.clientX,moved:false};
    try{asButton.setPointerCapture(event.pointerId);}catch{}
  });
  asButton.addEventListener('pointermove',event=>{
    if(!asDrag||event.pointerId!==asDrag.id)return;
    const dx=event.clientX-asDrag.x;if(Math.abs(dx)>6)asDrag.moved=true;
    if(!asDrag.moved)return;
    if(event.cancelable)event.preventDefault();
    asButton.style.setProperty('--autosave-thumb-x',Math.max(0,Math.min(22,(asEnabled?22:0)+dx))+'px');
  });
  asButton.addEventListener('pointerup',event=>{
    if(!asDrag||event.pointerId!==asDrag.id)return;
    const dx=event.clientX-asDrag.x,moved=asDrag.moved;clearAsDrag();
    if(moved){asSuppressUntil=Date.now()+450;applyAsState(dx>=0);}
  });
  asButton.addEventListener('pointercancel',()=>{if(asDrag?.moved)asSuppressUntil=Date.now()+450;clearAsDrag();});
  asButton.addEventListener('lostpointercapture',()=>{if(asDrag)clearAsDrag();});
  asButton.addEventListener('click',event=>{
    if(isAutoSaveForced()){event.preventDefault();return;}
    if(event.detail>0&&Date.now()<asSuppressUntil){event.preventDefault();return;}
    applyAsState(!asEnabled);
  });
  dpwButton.addEventListener('pointerdown',event=>{
    if(event.button!==0)return;
    dpwDrag={id:event.pointerId,x:event.clientX,moved:false};
    try{dpwButton.setPointerCapture(event.pointerId);}catch{}
  });
  dpwButton.addEventListener('pointermove',event=>{
    if(!dpwDrag||event.pointerId!==dpwDrag.id)return;
    const dx=event.clientX-dpwDrag.x;if(Math.abs(dx)>6)dpwDrag.moved=true;
    if(!dpwDrag.moved)return;
    if(event.cancelable)event.preventDefault();
    dpwButton.style.setProperty('--dpw-thumb-x',Math.max(0,Math.min(22,(dpwEnabled?22:0)+dx))+'px');
  });
  dpwButton.addEventListener('pointerup',event=>{
    if(!dpwDrag||event.pointerId!==dpwDrag.id)return;
    const dx=event.clientX-dpwDrag.x,moved=dpwDrag.moved;clearDpwDrag();
    if(moved){dpwSuppressUntil=Date.now()+450;applyDpwState(dx>=0);}
  });
  dpwButton.addEventListener('pointercancel',()=>{if(dpwDrag?.moved)dpwSuppressUntil=Date.now()+450;clearDpwDrag();});
  dpwButton.addEventListener('lostpointercapture',()=>{if(dpwDrag)clearDpwDrag();});
  dpwButton.addEventListener('click',event=>{
    if(event.detail>0&&Date.now()<dpwSuppressUntil){event.preventDefault();return;}
    applyDpwState(!dpwEnabled);
  });

  oinwButton.addEventListener('pointerdown',event=>{
    if(event.button!==0)return;
    oinwDrag={id:event.pointerId,x:event.clientX,moved:false};
    try{oinwButton.setPointerCapture(event.pointerId);}catch{}
  });
  oinwButton.addEventListener('pointermove',event=>{
    if(!oinwDrag||event.pointerId!==oinwDrag.id)return;
    const dx=event.clientX-oinwDrag.x;if(Math.abs(dx)>6)oinwDrag.moved=true;
    if(!oinwDrag.moved)return;
    if(event.cancelable)event.preventDefault();
    oinwButton.style.setProperty('--openinnewwindow-thumb-x',Math.max(0,Math.min(22,(oinwEnabled?22:0)+dx))+'px');
  });
  oinwButton.addEventListener('pointerup',event=>{
    if(!oinwDrag||event.pointerId!==oinwDrag.id)return;
    const dx=event.clientX-oinwDrag.x,moved=oinwDrag.moved;clearOinwDrag();
    if(moved){oinwSuppressUntil=Date.now()+450;applyOinwState(dx>=0);}
  });
  oinwButton.addEventListener('pointercancel',()=>{if(oinwDrag?.moved)oinwSuppressUntil=Date.now()+450;clearOinwDrag();});
  oinwButton.addEventListener('lostpointercapture',()=>{if(oinwDrag)clearOinwDrag();});
  oinwButton.addEventListener('click',event=>{
    if(event.detail>0&&Date.now()<oinwSuppressUntil){event.preventDefault();return;}
    applyOinwState(!oinwEnabled);
  });

  mwButton.addEventListener('pointerdown',event=>{
    if(event.button!==0)return;
    mwDrag={id:event.pointerId,x:event.clientX,moved:false};
    try{mwButton.setPointerCapture(event.pointerId);}catch{}
  });
  mwButton.addEventListener('pointermove',event=>{
    if(!mwDrag||event.pointerId!==mwDrag.id)return;
    const dx=event.clientX-mwDrag.x;if(Math.abs(dx)>6)mwDrag.moved=true;
    if(!mwDrag.moved)return;
    if(event.cancelable)event.preventDefault();
    mwButton.style.setProperty('--multimonitor-thumb-x',Math.max(0,Math.min(22,(mwEnabled?22:0)+dx))+'px');
  });
  mwButton.addEventListener('pointerup',event=>{
    if(!mwDrag||event.pointerId!==mwDrag.id)return;
    const dx=event.clientX-mwDrag.x,moved=mwDrag.moved;clearMwDrag();
    if(moved){mwSuppressUntil=Date.now()+450;void applyMwState(dx>=0);} else { /* click handled by click */ }
  });
  mwButton.addEventListener('pointercancel',()=>{if(mwDrag?.moved)mwSuppressUntil=Date.now()+450;clearMwDrag();});
  mwButton.addEventListener('lostpointercapture',()=>{if(mwDrag)clearMwDrag();});
  mwButton.addEventListener('click',event=>{
    if(event.detail>0&&Date.now()<mwSuppressUntil){event.preventDefault();return;}
    void applyMwState(!mwEnabled);
  });

  recentLimitInput.addEventListener('change', () => {
    const n = Math.max(1, Math.min(100, Math.floor(Number(recentLimitInput.value) || DEFAULT_RECENT_LIMIT)));
    recentLimitInput.value = String(n);
    try { doc.defaultView.localStorage.setItem(RECENT_LIMIT_KEY, String(n)); } catch {}
  });
  licensesButton.addEventListener('click', async () => {
    try {
      dialog.close();
      await licensesDialog.open(licensesButton);
    } catch (error) {
      console.error("Third-party licenses dialog failed", error);
      controller.open();
      try { licensesButton.focus(); } catch {}
      setSettingsStatus("thirdPartyLicensesOpenFailed", {
        error: String(error?.message || error),
      });
    }
  });
  resetButton.addEventListener('click', () => {
    const win = doc.defaultView;
    const keysToReset = [
      "pdfAppAnimations.v1",
      "pdfAppColorMode.v1",
      "pdfAppFontSize.v1",
      "pdfAppGlassButtons.v1",
      "pdfAppPowerSaving.v1",
      "pdfAutoSave.v1",
      "pdfDeletePageWarning.v1",
      "pdfFileShortcut.v1",
      "pdfMultiWindowEnabled.v1",
      "pdfOpenInNewWindow.v1",
      "pdfQuickFlip.v1",
      "pdfRecentFilesLimit.v1",
      "pdfSidebarDocked.v1",
      "pdfMultiMonitorEnabled.v1",
    ];
    try {
      const storage = win?.localStorage;
      if (storage) for (const k of keysToReset) storage.removeItem(k);
    } catch {}
    try { win?.dispatchEvent(new Event("pdf:settings-reset")); } catch {}
    try { applyQfState(false); } catch {}
    try { applyFileShortcutState(true); } catch {}
    try { applyAsState(false); } catch {}
    try { applyDpwState(true); } catch {}
    try { applyOinwState(false); } catch {}
    try { void applyMwState(false); } catch {}
    try { refreshRecentLimitSetting(); } catch {}
    try { renderSettingsLanguage(); } catch {}
  });
  dialog.addEventListener('click',event=>{
    if(event.target!==dialog)return;
    const r=dialog.getBoundingClientRect();
    if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();
  });
  for(const type of ['pointerdown','click','dblclick','keydown'])dialog.addEventListener(type,event=>event.stopPropagation());
  const controller = {
    open() {
      if (beforeOpen?.() === false) return false;

      const licensesEl = doc.getElementById("pdfThirdPartyLicenses");
      if (licensesEl?.open) licensesEl.close();

      clearDrag();
      clearQfDrag();
      clearAsDrag();
      refresh();
      refreshQfState();
      refreshRecentLimitSetting();
      refreshAsState();
      refreshDpwState();

      renderSettingsLanguage();
      applySettingsCategory(activeSettingsCategory);

      if (typeof dialog.showModal !== "function") {
        throw new Error(t("settingsDialogUnavailable"));
      }

      if (!dialog.open) {
        dialog.showModal();
      }

      return true;
    },

    close() {
      if (dialog.open) {
        dialog.close();
      }
    },
  };
  doc.__pdfAppSettings=controller;
  return controller;
}
