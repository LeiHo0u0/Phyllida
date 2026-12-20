import { t, onLanguageChange } from "./i18n.js";

const previousSibling = (id) => () =>
  document.getElementById(id)?.previousElementSibling ?? null;

const ENTRIES = [
  { find: "#fab", attr: "title", key: "menu" },
  { find: "#fab", attr: "aria-label", key: "menu" },
  { find: "#layoutedit", attr: "aria-label", key: "pageLayoutTools" },

  { find: "#findinput", attr: "placeholder", key: "findPlaceholder" },
  { find: "#findinput", attr: "aria-label", key: "findPlaceholder" },
  { find: "#findprev", attr: "aria-label", key: "findPrevious" },
  { find: "#findnext", attr: "aria-label", key: "findNext" },
  { find: "#findclose", attr: "aria-label", key: "findClose" },


  { find: "#brushpalette", attr: "aria-label", key: "paletteTitle" },
  { find: "#brushpalette .palette-heading > span", key: "paletteTitle" },
  { find: "#paletteclose", attr: "aria-label", key: "paletteClose" },
  { find: previousSibling("paletteswatches"), key: "paletteDefaultColors" },
  { find: previousSibling("paletterecents"), key: "paletteRecentColors" },
  { find: "#paletterecentempty", key: "paletteRecentEmpty" },
  { find: "#paletteeyedropper", key: "screenPickerButton" },
  { find: "#paletteeyedropper", attr: "title", key: "screenPickerLabel" },
  { find: 'label[for="palettepicker"]', key: "paletteFreePick" },
  { find: "#palettepicker", attr: "aria-label", key: "paletteFreePick" },
  { find: 'label[for="palettehex"]', key: "paletteHexShort" },
  { find: "#palettehex", attr: "aria-label", key: "paletteHexLabel" },
  { find: '#paletteform button[type="submit"]', key: "apply" },
];

function resolve(entry) {
  return typeof entry.find === "function"
    ? entry.find()
    : document.querySelector(entry.find);
}

function applyStaticText() {
  for (const entry of ENTRIES) {
    const element = resolve(entry);
    if (!element) continue;

    const value = t(entry.key);

    if (entry.attr) {
      if (element.getAttribute(entry.attr) !== value) {
        element.setAttribute(entry.attr, value);
      }
    } else if (element.textContent !== value) {
      element.textContent = value;
    }
  }
}

applyStaticText();
onLanguageChange(applyStaticText);