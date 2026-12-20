import {
  LANGUAGES, getLanguage, setLanguage, onLanguageChange, t,
} from "./i18n.js";

export function installLanguageSettings({ doc = document } = {}) {
  if (doc.__pdfLanguageSettings) return doc.__pdfLanguageSettings;

  let ui = null;
  let statusKey = null;

  const refresh = () => {
    doc.documentElement.lang = getLanguage();
    if (!ui) return;
    const texts = [
      [ui.heading, t("languageTitle")],
      [ui.label, t("languageLabel")],
      [ui.status, statusKey ? t(statusKey) : ""],
    ];
    for (const [element, value] of texts) {
      if (element.textContent !== value) element.textContent = value;
    }
    if (ui.select.value !== getLanguage()) {
      ui.select.value = getLanguage();
    }
  };

  const mount = () => {
    const dialog = doc.getElementById("pdfAppSettings");
    if (!dialog) return;
    if (ui?.section.isConnected) {
      refresh();
      return;
    }
    const section = doc.createElement("section");
    section.id = "pdfLanguageSection";
    section.dataset.settingsCategory = "language";
    const heading = doc.createElement("h3");
    const row = doc.createElement("div");
    row.className = "languageSettingsRow";
    const label = doc.createElement("label");
    label.htmlFor = "pdfLanguageSelect";
    const select = doc.createElement("select");
    select.id = "pdfLanguageSelect";
    for (const language of LANGUAGES) {
      const option = doc.createElement("option");
      option.value = language.code;
      option.textContent = language.label;
      select.append(option);
    }
    const status = doc.createElement("p");
    status.className = "settingsHelp";
    status.setAttribute("role", "status");
    row.append(label, select);
    section.append(heading, row, status);
    dialog.insertBefore(
      section,
      dialog.querySelector("section") || dialog.querySelector("footer") || null
    );
    ui = { section, heading, label, select, status };
    select.addEventListener("change", () => {
      const result = setLanguage(select.value);
      statusKey = result.saved ? "languageSaved" : "languageNotSaved";
      refresh();
    });
    refresh();
  };

  const unsubscribe = onLanguageChange(() => {
    statusKey = null;
    refresh();
  });
  const controller = {
    mount,
    refresh,
    destroy() {
      unsubscribe();
      ui?.section.remove();
      ui = null;
      delete doc.__pdfLanguageSettings;
    },
  };
  doc.__pdfLanguageSettings = controller;
  refresh();
  return controller;
}