import { t, onLanguageChange } from "./i18n.js";

const PDFJS_LICENSE_FILES = Object.freeze([
  "pdfjs/LICENSE",
  "pdfjs/web/cmaps/LICENSE",
  "pdfjs/web/iccs/LICENSE",
  "pdfjs/web/standard_fonts/LICENSE_FOXIT",
  "pdfjs/web/standard_fonts/LICENSE_LIBERATION",
  "pdfjs/web/wasm/LICENSE_JBIG2",
  "pdfjs/web/wasm/LICENSE_OPENJPEG",
  "pdfjs/web/wasm/LICENSE_PDFJS_JBIG2",
  "pdfjs/web/wasm/LICENSE_PDFJS_OPENJPEG",
  "pdfjs/web/wasm/LICENSE_PDFJS_QCMS",
  "pdfjs/web/wasm/LICENSE_PDFJS_QUICKJS",
  "pdfjs/web/wasm/LICENSE_QCMS",
  "pdfjs/web/wasm/LICENSE_QUICKJS",
]);

const PDFLIB_LICENSE_PATH = "licenses/pdf-lib/LICENSE.md";
const PDFLIB_BUNDLED_NOTICES_PATH = "licenses/pdf-lib/THIRD_PARTY_NOTICES.txt";

const PDFLIB_BUNDLED_NOTICE = `Microsoft Corporation

Copyright (c) Microsoft Corporation. All rights reserved.
Licensed under the Apache License, Version 2.0 (the "License"); you may not use
this file except in compliance with the License. You may obtain a copy of the
License at http://www.apache.org/licenses/LICENSE-2.0

THIS CODE IS PROVIDED ON AN *AS IS* BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
KIND, EITHER EXPRESS OR IMPLIED, INCLUDING WITHOUT LIMITATION ANY IMPLIED
WARRANTIES OR CONDITIONS OF TITLE, FITNESS FOR A PARTICULAR PURPOSE,
MERCHANTABLITY OR NON-INFRINGEMENT.

See the Apache Version 2.0 License for specific language governing permissions
and limitations under the License.`;

function ensureStyles(doc) {
  if (doc.getElementById("pdfThirdPartyLicensesStyles")) return;
  const link = doc.createElement("link");
  link.id = "pdfThirdPartyLicensesStyles";
  link.rel = "stylesheet";
  link.href = new URL("third-party-licenses.css", doc.baseURI).href;
  doc.head.append(link);
}

function createSection(doc, headingText) {
  const section = doc.createElement("section");
  section.className = "tplSection";
  const heading = doc.createElement("h3");
  heading.textContent = headingText;
  section.append(heading);
  return { section, heading };
}

function createNotice(doc, text, className = "tplNote") {
  const p = doc.createElement("p");
  p.className = className;
  p.textContent = text;
  return p;
}

function createDetailsItem(doc, summaryText) {
  const details = doc.createElement("details");
  details.className = "tplItem";
  const summary = doc.createElement("summary");
  summary.textContent = summaryText;
  details.append(summary);
  return { details, summary };
}

export function createThirdPartyLicensesDialog({
  doc = document,
  onReturn,
} = {}) {
  if (doc.__pdfThirdPartyLicenses) return doc.__pdfThirdPartyLicenses;

  ensureStyles(doc);

  const dialog = doc.createElement("dialog");
  dialog.id = "pdfThirdPartyLicenses";
  dialog.setAttribute("aria-labelledby", "pdfThirdPartyLicensesTitle");

  const header = doc.createElement("header");
  header.className = "tplHeader";
  const title = doc.createElement("h2");
  title.id = "pdfThirdPartyLicensesTitle";
  const closeButton = doc.createElement("button");
  closeButton.type = "button";
  closeButton.className = "settingsClose tplClose";
  closeButton.textContent = "×";
  header.append(title, closeButton);

  const content = doc.createElement("div");
  content.className = "tplContent";
  content.tabIndex = 0;

  const pdfjs = createSection(doc, "");
  const pdfjsList = doc.createElement("div");
  pdfjsList.className = "tplList";
  pdfjs.section.append(pdfjsList);

  const pdflib = createSection(doc, "");
  const pdflibBody = doc.createElement("div");
  pdflibBody.className = "tplTextBlock";
  pdflib.section.append(pdflibBody);

  content.append(pdfjs.section, pdflib.section);

  const footer = doc.createElement("footer");
  footer.className = "tplFooter";
  const footerBack = doc.createElement("button");
  footerBack.type = "button";
  footerBack.className = "tplBackSecondary";
  footer.append(footerBack);

  dialog.append(header, content, footer);
  doc.body.append(dialog);

  let loadPromise = null;
  let requestedReturn = false;
  let lastOpener = null;
  let pdfjsResults = null;
  let pdflibLicenseResult = null;
  let pdflibBundledNoticesResult = null;

  function updateTexts() {
    title.textContent = t("thirdPartyLicensesTitle");
    closeButton.setAttribute("aria-label", t("thirdPartyLicensesClose"));
    footerBack.textContent = t("thirdPartyLicensesBack");
    pdfjs.heading.textContent = t("thirdPartyLicensesPdfjsHeading");
    pdflib.heading.textContent = t("thirdPartyLicensesPdflibHeading");
    dialog.setAttribute("aria-label", t("thirdPartyLicensesTitle"));
  }

  function clearChildren(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function renderPdfjsDocuments() {
    clearChildren(pdfjsList);
    if (!pdfjsResults) {
      pdfjsList.append(createNotice(doc, t("thirdPartyLicensesLoading"), "tplNote tplLoading"));
      return;
    }
    const fontNote = createNotice(doc, t("thirdPartyLicensesPdfjsFontsNote"), "tplNote");
    pdfjsList.append(fontNote);
    for (const result of pdfjsResults) {
      const summaryLabel = result.ok
        ? result.path
        : t("thirdPartyLicensesFileLoadFailed", { path: result.path });
      const item = createDetailsItem(doc, summaryLabel);
      if (result.ok) {
        const pre = doc.createElement("pre");
        pre.className = "tplLicenseText";
        pre.textContent = result.text;
        item.details.append(pre);
      } else {
        const err = createNotice(doc, t("thirdPartyLicensesFileErrorDetail", {
          path: result.path,
          error: result.error,
        }), "tplError");
        item.details.append(err);
        item.details.open = true;
      }
      pdfjsList.append(item.details);
    }
  }

  function renderPdflibSection() {
    clearChildren(pdflibBody);

    const meta = doc.createElement("p");
    meta.className = "tplNote";
    meta.textContent = t("thirdPartyLicensesPdflibMeta");
    pdflibBody.append(meta);

    const licenseLabel = doc.createElement("p");
    licenseLabel.className = "tplNote";
    licenseLabel.textContent = t("thirdPartyLicensesPdflibLicenseLabel");
    pdflibBody.append(licenseLabel);

    const licenseDetails = createDetailsItem(doc, t("thirdPartyLicensesPdflibLicenseFull"));
    if (pdflibLicenseResult?.ok) {
      const pre = doc.createElement("pre");
      pre.className = "tplLicenseText";
      pre.textContent = pdflibLicenseResult.text;
      licenseDetails.details.append(pre);
      licenseDetails.details.open = true;
    } else if (pdflibLicenseResult && !pdflibLicenseResult.ok) {
      const err = createNotice(doc, t("thirdPartyLicensesFileErrorDetail", {
        path: PDFLIB_LICENSE_PATH,
        error: pdflibLicenseResult.error,
      }), "tplError");
      licenseDetails.details.append(err);
      licenseDetails.details.open = true;
    } else {
      licenseDetails.details.append(createNotice(doc, t("thirdPartyLicensesLoading"), "tplNote tplLoading"));
    }
    pdflibBody.append(licenseDetails.details);

    const noticesHeading = doc.createElement("p");
    noticesHeading.className = "tplNote";
    noticesHeading.textContent = t("thirdPartyLicensesPdflibBundledHeading");
    pdflibBody.append(noticesHeading);

    const noticeDetails = createDetailsItem(doc, t("thirdPartyLicensesPdflibBundledNoticeItem"));
    const noticePre = doc.createElement("pre");
    noticePre.className = "tplLicenseText";
    noticePre.textContent = PDFLIB_BUNDLED_NOTICE;
    noticeDetails.details.append(noticePre);
    pdflibBody.append(noticeDetails.details);

    const bundledNoticesDetails = createDetailsItem(doc, t("thirdPartyLicensesPdflibBundledNoticesFile"));
    if (pdflibBundledNoticesResult?.ok) {
      const pre = doc.createElement("pre");
      pre.className = "tplLicenseText";
      pre.textContent = pdflibBundledNoticesResult.text;
      bundledNoticesDetails.details.append(pre);
    } else if (pdflibBundledNoticesResult && !pdflibBundledNoticesResult.ok) {
      const err = createNotice(doc, t("thirdPartyLicensesFileErrorDetail", {
        path: PDFLIB_BUNDLED_NOTICES_PATH,
        error: pdflibBundledNoticesResult.error,
      }), "tplError");
      bundledNoticesDetails.details.append(err);
      bundledNoticesDetails.details.open = true;
    } else {
      bundledNoticesDetails.details.append(createNotice(doc, t("thirdPartyLicensesLoading"), "tplNote tplLoading"));
    }
    pdflibBody.append(bundledNoticesDetails.details);
  }

  async function fetchTextFile(path) {
    try {
      const url = new URL(path, doc.baseURI).href;
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(String(response.status || "fetch-failed"));
      }
      const text = await response.text();
      return { path, ok: true, text };
    } catch (error) {
      return { path, ok: false, error: String(error?.message || error) };
    }
  }

  async function loadDocuments() {
    clearChildren(pdfjsList);
    pdfjsList.append(createNotice(doc, t("thirdPartyLicensesLoading"), "tplNote tplLoading"));
    renderPdflibSection();

    const [pdfjsLoaded, pdflibLicenseLoaded, pdflibBundledNoticesLoaded] = await Promise.all([
      Promise.all(PDFJS_LICENSE_FILES.map(fetchTextFile)),
      fetchTextFile(PDFLIB_LICENSE_PATH),
      fetchTextFile(PDFLIB_BUNDLED_NOTICES_PATH),
    ]);
    pdfjsResults = pdfjsLoaded;
    pdflibLicenseResult = pdflibLicenseLoaded;
    pdflibBundledNoticesResult = pdflibBundledNoticesLoaded;
    renderPdfjsDocuments();
    renderPdflibSection();
  }

  async function ensureLoaded() {
    if (loadPromise) return loadPromise;
    loadPromise = loadDocuments().finally(() => {
      loadPromise = null;
    });
    return loadPromise;
  }

  function closeAndReturn() {
    requestedReturn = true;
    if (dialog.open) dialog.close();
    else {
      requestedReturn = false;
      onReturn?.(lastOpener);
    }
  }

  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeAndReturn();
  });
  dialog.addEventListener("close", () => {
    const shouldReturn = requestedReturn;
    requestedReturn = false;
    if (shouldReturn) {
      queueMicrotask(() => onReturn?.(lastOpener));
    }
  });
  dialog.addEventListener("click", (event) => {
    if (event.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) {
      closeAndReturn();
    }
  });
  for (const type of ["pointerdown", "click", "dblclick", "keydown"]) {
    dialog.addEventListener(type, (event) => event.stopPropagation());
  }
  footerBack.addEventListener("click", closeAndReturn);
  closeButton.addEventListener("click", closeAndReturn);

  const stopLanguageUpdates = onLanguageChange(() => {
    updateTexts();
    if (pdfjsResults) renderPdfjsDocuments();
    renderPdflibSection();
  });
  doc.defaultView?.addEventListener("pagehide", stopLanguageUpdates, { once: true });

  updateTexts();
  renderPdflibSection();

  const controller = {
    async open(opener = null) {
      lastOpener = opener;
      updateTexts();
      if (typeof dialog.showModal !== "function") {
        throw new Error(t("settingsDialogUnavailable"));
      }
      if (!dialog.open) dialog.showModal();
      try {
        await ensureLoaded();
      } catch (error) {
        if (!pdfjsResults) {
          clearChildren(pdfjsList);
          pdfjsList.append(createNotice(doc, t("thirdPartyLicensesLoadFailed", {
            error: String(error?.message || error),
          }), "tplError"));
        }
      }
      content.focus();
      return true;
    },
    close() {
      closeAndReturn();
    },
  };

  doc.__pdfThirdPartyLicenses = controller;
  return controller;
}
