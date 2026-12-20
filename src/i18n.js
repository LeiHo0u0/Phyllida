import cantonese from "./locales/yue-Hant.js";
import traditionalChinese from "./locales/zh-Hant.js";
import english from "./locales/en.js";

const STORAGE_KEY = "pdfAppLanguage.v1";
const DEFAULT_LANGUAGE = "yue-Hant";
const dictionaries = Object.freeze({
  "yue-Hant": Object.freeze({ ...cantonese.main, ...cantonese.tools }),
  "zh-Hant": Object.freeze({ ...traditionalChinese.main, ...traditionalChinese.tools }),
  en: Object.freeze({ ...english.main, ...english.tools }),
});
export const LANGUAGES = Object.freeze([
  Object.freeze({ code: "yue-Hant", label: "粵語" }),
  Object.freeze({ code: "zh-Hant", label: "繁體中文" }),
  Object.freeze({ code: "en", label: "English" }),
]);
function supported(value) {
  return typeof value === "string" && Object.hasOwn(dictionaries, value);
}
let language = DEFAULT_LANGUAGE;
try {
  const saved = window.localStorage.getItem(STORAGE_KEY);
  if (supported(saved)) language = saved;
} catch {
  // Storage may be unavailable; keep the session default.
}
const listeners = new Set();
export function getLanguage() { return language; }
function lookup(dictionary, key) {
  return Object.hasOwn(dictionary, key) && typeof dictionary[key] === "string"
    ? dictionary[key] : undefined;
}
export function t(key, values = {}) {
  const name = String(key);
  const template = lookup(dictionaries[language], name)
    ?? lookup(dictionaries[DEFAULT_LANGUAGE], name) ?? name;
  const replacements = values ?? {};
  return template.replace(/\{(\w+)\}/g, (match, field) =>
    Object.hasOwn(replacements, field) ? String(replacements[field]) : match
  );
}
export function onLanguageChange(listener) {
  if (typeof listener !== "function") {
    throw new TypeError("Language listener must be a function");
  }
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function setLanguage(next) {
  if (!supported(next)) throw new Error("Unsupported interface language: " + next);
  const changed = language !== next;
  language = next;
  let saved = false;
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
    saved = window.localStorage.getItem(STORAGE_KEY) === next;
  } catch {
    // Apply to this session even if persistence fails.
  }
  document.documentElement.lang = language;
  if (changed) {
    for (const listener of [...listeners]) {
      try { listener(language); }
      catch (error) { console.error("Language update failed", error); }
    }
  }
  return { language, saved };
}
document.documentElement.lang = language;