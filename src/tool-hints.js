import { onLanguageChange } from "./i18n.js";

export function installToolHints({
  tools, paletteSwatches, paletteRecents, showHint, hideHint, doc = document,
}) {
  if (doc.__pdfToolHints) return doc.__pdfToolHints;
  const cleanups = [];
  let destroyed = false;
  const stylesheetId = "pdfToolHintsStyles";
  if (!doc.getElementById(stylesheetId)) {
    const link = doc.createElement("link");
    link.id = stylesheetId;
    link.rel = "stylesheet";
    link.href = new URL("./tool-hints.css", import.meta.url).href;
    doc.head.append(link);
  }
  const listen = (target, type, handler) => {
    target.addEventListener(type, handler);
    cleanups.push(() => target.removeEventListener(type, handler));
  };
  const labelFor = tool => String(
    (tool.dynLabel ? tool.dynLabel() : tool.label) ?? ""
  );
  for (const tool of tools) {
    const button = tool.el;
    if (!button) continue;
    const oldEnter = button.onmouseenter;
    const oldLeave = button.onmouseleave;
    const display = () => {
      if (destroyed || button.disabled) return;
      const label = labelFor(tool);
      button.removeAttribute("title");
      button.setAttribute("aria-label", label);
      showHint(label, 4000, button);
    };
    button.removeAttribute("title");
    button.onmouseenter = display;
    button.onmouseleave = hideHint;
    listen(button, "focus", display);
    listen(button, "blur", hideHint);
    cleanups.push(() => {
      button.onmouseenter = oldEnter;
      button.onmouseleave = oldLeave;
    });
  }
  const swatchButton = (target, root) => {
    const button = target?.closest?.("button[data-color]");
    return button && root.contains(button) ? button : null;
  };
  for (const root of [paletteSwatches, paletteRecents]) {
    if (!root) continue;
    const display = event => {
      const button = swatchButton(event.target, root);
      if (!button || button.contains(event.relatedTarget)) return;
      button.removeAttribute("title");
      const label = button.getAttribute("aria-label") || button.dataset.color;
      showHint(label, 4000, button);
    };
    const dismiss = event => {
      const button = swatchButton(event.target, root);
      if (button && !button.contains(event.relatedTarget)) hideHint();
    };
    listen(root, "pointerover", display);
    listen(root, "pointerout", dismiss);
    listen(root, "focusin", display);
    listen(root, "focusout", dismiss);
  }
  const unsubscribe = onLanguageChange(() => {
    queueMicrotask(() => {
      if (destroyed) return;
      for (const tool of tools) {
        if (!tool.el) continue;
        tool.el.removeAttribute("title");
        tool.el.setAttribute("aria-label", labelFor(tool));
      }
      const hovered = tools.find(tool => tool.el?.matches(":hover"));
      const focused = tools.find(tool => tool.el === doc.activeElement);
      const tool = hovered || focused;
      if (tool && !tool.el.disabled) showHint(labelFor(tool), 4000, tool.el);
    });
  });
  const controller = {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      unsubscribe();
      for (const cleanup of cleanups.reverse()) cleanup();
      delete doc.__pdfToolHints;
    },
  };
  doc.__pdfToolHints = controller;
  return controller;
}
