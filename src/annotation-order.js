export function createAnnotationOrderLedger() {
  let sequence = 1000000;
  const values = new WeakMap();
  const manual = new WeakSet();
  return {
    get: object => values.get(object),
    isManual: object => manual.has(object),
    existing(object, order = 0) {
      if (!values.has(object)) values.set(object, order);
      return values.get(object);
    },
    created(object, preferred) {
      if (!values.has(object)) {
        const value = Number.isFinite(preferred) ? preferred : ++sequence;
        values.set(object, value);
        sequence = Math.max(sequence, value);
      }
      return values.get(object);
    },
    updateExisting(object, order) {
      if (!manual.has(object) && (values.get(object) ?? 0) <= 1000000) values.set(object, order);
      return values.get(object);
    },
    assign(object, order) {
      if (!Number.isFinite(order)) throw new TypeError("Invalid annotation order");
      values.set(object, order);
      manual.add(object);
      sequence = Math.max(sequence, order);
    },
  };
}

export function planImageOrder(items, editor, action) {
  if (!["front", "back", "forward", "backward"].includes(action)) {
    throw new Error("Unknown annotation layer action: " + action);
  }
  const ordered = items.slice().sort((a, b) => a.order - b.order);
  const index = ordered.findIndex(item => item.editor === editor);
  if (index < 0) return null;
  const destination = action === "front" ? ordered.length - 1
    : action === "back" ? 0
    : action === "forward" ? Math.min(ordered.length - 1, index + 1)
    : Math.max(0, index - 1);
  if (destination === index) return null;
  const before = ordered.map(item => [item.editor, item.order]);
  const [moving] = ordered.splice(index, 1);
  ordered.splice(destination, 0, moving);
  const after = ordered.map((item, position) => [item.editor, 1000001 + position]);
  return { before, after };
}
export const planAnnotationOrder = planImageOrder;

export function installAnnotationOrder({ doc, getApp, reportError = console.error }) {
  if (doc.__pdfAnnotationOrder) return doc.__pdfAnnotationOrder;
  const win = doc.defaultView;
  const viewer = doc.getElementById("viewer");
  if (!viewer || !win.DOMMatrix) throw new Error("Annotation ordering requires the PDF viewer and DOMMatrix.");
  let destroyed = false, frame = 0, documentRef = null, manager = null;
  let ledger = createAnnotationOrderLedger();
  let provisional = new WeakMap(), pages = new Map();
  const wrapped = new Map(), styled = new Map();
  const restorers = [], cleanups = [];

  if (!doc.getElementById("pdfImageDrawingStyles")) {
    const link = doc.createElement("link");
    link.id = "pdfImageDrawingStyles";
    link.rel = "stylesheet";
    link.href = new URL("./image-drawing.css", import.meta.url).href;
    doc.head.append(link);
  }
  const styleOrder = (element, order) => {
    if (!element) return;
    if (!styled.has(element)) styled.set(element, {
      attr: element.getAttribute("data-image-stack-order"),
      value: element.style.getPropertyValue("--image-stack-order"),
      priority: element.style.getPropertyPriority("--image-stack-order"),
    });
    if (element.style.getPropertyValue("--image-stack-order") !== String(order)) {
      element.style.setProperty("--image-stack-order", String(order));
    }
    element.setAttribute("data-image-stack-order", "");
  };
  const restoreDrawings = () => {
    for (const [root, record] of wrapped) {
      if (root.parentElement === record.wrapper && record.origin.isConnected) record.origin.append(root);
      record.wrapper.remove();
    }
    wrapped.clear();
    for (const [element, previous] of styled) {
      if (previous.attr === null) element.removeAttribute("data-image-stack-order");
      else element.setAttribute("data-image-stack-order", previous.attr);
      if (previous.value) element.style.setProperty("--image-stack-order", previous.value, previous.priority);
      else element.style.removeProperty("--image-stack-order");
    }
    styled.clear();
  };
  function schedule() {
    if (!destroyed && !doc.hidden && !frame) frame = win.requestAnimationFrame(sync);
  }
  const drawRoot = editor => Number.isInteger(editor?._drawId)
    ? doc.getElementById("path_" + editor._drawId)?.ownerSVGElement || null : null;
  const trackEditor = (editor, existing = false) => {
    if (!editor || !["ink", "highlight", "stamp"].includes(editor.editorType)) return;
    if (ledger.get(editor) !== undefined) return;
    if (existing || editor.annotationElementId) ledger.existing(editor);
    else ledger.created(editor, provisional.get(drawRoot(editor)));
  };
  const bindManager = next => {
    for (const restore of restorers.splice(0)) restore();
    manager = next;
    if (!manager) return;
    for (const name of ["addEditor", "rebuild"]) {
      const original = manager[name];
      if (typeof original !== "function") continue;
      const own = Object.hasOwn(manager, name), target = manager;
      const replacement = function (editor, ...args) {
        trackEditor(editor);
        const result = original.call(this, editor, ...args);
        schedule();
        return result;
      };
      target[name] = replacement;
      restorers.push(() => {
        if (target[name] !== replacement) return;
        if (own) target[name] = original;
        else delete target[name];
      });
    }
  };
  const pageData = (index, view) => {
    if (pages.has(index)) return pages.get(index);
    const data = { order: new Map(), loaded: false };
    pages.set(index, data);
    const expectedDocument = documentRef;
    const promise = view.pdfPage ? Promise.resolve(view.pdfPage) : expectedDocument.getPage(index + 1);
    promise.then(page => page.getAnnotations({ intent: "display" })).then(annotations => {
      if (destroyed || documentRef !== expectedDocument) return;
      annotations.forEach((annotation, position) => data.order.set(annotation.id, position + 1));
      data.loaded = true;
      schedule();
    }).catch(error => {
      if (!destroyed && documentRef === expectedDocument) reportError(error);
    });
    return data;
  };
  const setWrapperGeometry = (record, layer) => {
    const { wrapper, origin } = record;
    const transform = win.getComputedStyle(layer).transform;
    const inverse = new win.DOMMatrix(transform === "none" ? undefined : transform).inverse();
    const matrix = inverse.translate(origin.offsetLeft - layer.offsetLeft, origin.offsetTop - layer.offsetTop);
    for (const [key, value] of Object.entries({
      width: origin.clientWidth + "px", height: origin.clientHeight + "px", transform: matrix.toString(),
    })) {
      if (wrapper.style[key] !== value) wrapper.style[key] = value;
    }
  };
  function sync() {
    frame = 0;
    if (destroyed || doc.hidden) return;
    try {
      const app = getApp();
      if (!app?.pdfDocument) return;
      if (documentRef !== app.pdfDocument) {
        restoreDrawings(); bindManager(null);
        documentRef = app.pdfDocument;
        ledger = createAnnotationOrderLedger(); provisional = new WeakMap(); pages = new Map();
      }
      const next = app.pdfViewer?._layerProperties?.annotationEditorUIManager;
      if (manager !== next) bindManager(next);
      if (!manager?.getEditors) return;
      for (const origin of viewer.querySelectorAll(".page > .canvasWrapper")) {
        const page = origin.parentElement, index = Number(page.dataset.pageNumber) - 1;
        const view = app.pdfViewer.getPageView(index), layer = manager.getLayer(index)?.div;
        if (view?.div !== page || !layer?.isConnected) continue;
        const data = pageData(index, view), roots = new Map();
        for (const editor of manager.getEditors(index)) {
          trackEditor(editor, ledger.get(editor) === undefined);
          if (editor.annotationElementId && data.loaded) ledger.updateExisting(editor, data.order.get(editor.annotationElementId) ?? 0);
          const order = ledger.get(editor);
          if (order === undefined) continue;
          if (editor.editorType === "stamp") styleOrder(editor.div, order);
          const root = drawRoot(editor);
          if (root) roots.set(root, order);
        }
        const active = [...origin.children].filter(root => root.localName === "svg" &&
          (root.classList.contains("draw") || root.classList.contains("highlight")));
        for (const [root, record] of wrapped) {
          if (record.origin === origin && root.isConnected && root.parentElement === record.wrapper) active.push(root);
        }
        for (const root of new Set(active)) {
          let order = roots.get(root);
          if (order === undefined) {
            order = provisional.get(root);
            if (order === undefined) { order = ledger.created(root); provisional.set(root, order); }
          }
          let record = wrapped.get(root);
          if (!record || root.parentElement !== record.wrapper || record.wrapper.parentElement !== layer) {
            record?.wrapper.remove();
            const wrapper = doc.createElement("div");
            wrapper.className = "canvasWrapper customOrderedDrawing";
            wrapper.setAttribute("aria-hidden", "true");
            record = { wrapper, origin }; wrapped.set(root, record);
            layer.append(wrapper); wrapper.append(root);
          }
          styleOrder(record.wrapper, order); setWrapperGeometry(record, layer);
        }
      }
      for (const [root, record] of wrapped) {
        if (!root.isConnected || root.parentElement !== record.wrapper) {
          record.wrapper.remove(); styled.delete(record.wrapper); wrapped.delete(root);
        }
      }
    } catch (error) { reportError(error); }
  }

  const pageItems = editor => {
    const app = getApp();
    if (destroyed || app?.pdfDocument !== documentRef ||
      app?.pdfViewer?._layerProperties?.annotationEditorUIManager !== manager ||
      !["stamp", "ink"].includes(editor?.editorType) || editor.deleted || !editor.div?.isConnected ||
      !pages.get(editor.pageIndex)?.loaded) return null;
    const items = [...manager.getEditors(editor.pageIndex)]
      .filter(item => !item.deleted && ["ink", "highlight", "stamp"].includes(item.editorType))
      .map(item => ({ editor: item, order: ledger.get(item) ?? 0 }))
      .sort((a, b) => a.order - b.order);
    return items.some(item => item.editor === editor) ? items : null;
  };
  const unavailableState = () => ({ ready: false, front: false, back: false, forward: false, backward: false });
  const getAnnotationMoveState = editor => {
    const items = pageItems(editor);
    if (!items) return unavailableState();
    const index = items.findIndex(item => item.editor === editor);
    return { ready: true, front: index < items.length - 1, forward: index < items.length - 1,
      back: index > 0, backward: index > 0 };
  };
  const moveAnnotation = (editor, action) => {
    const items = pageItems(editor);
    if (!items || typeof manager.addCommands !== "function") return false;
    const plan = planAnnotationOrder(items, editor, action);
    if (!plan) return false;
    const expectedDocument = documentRef, expectedManager = manager;
    const apply = snapshot => {
      const app = getApp();
      if (destroyed || documentRef !== expectedDocument || app?.pdfDocument !== expectedDocument ||
        manager !== expectedManager || app?.pdfViewer?._layerProperties?.annotationEditorUIManager !== expectedManager) return;
      for (const [object, order] of snapshot) ledger.assign(object, order);
      schedule();
    };
    manager.addCommands({ cmd: () => apply(plan.after), undo: () => apply(plan.before), mustExec: true });
    return true;
  };
  const getImageMoveState = editor => editor?.editorType === "stamp"
    ? getAnnotationMoveState(editor) : unavailableState();
  const moveImage = (editor, action) => editor?.editorType === "stamp" ? moveAnnotation(editor, action) : false;
  const relevantNode = node => {
    if (node.nodeType !== 1 || node.localName === "span" || node.localName === "br") return false;
    const selector = ".page, .canvasWrapper, .annotationEditorLayer, .stampEditor, svg.draw, svg.highlight";
    return node.matches(selector) || !!node.querySelector(selector);
  };
  const observer = new win.MutationObserver(records => {
    if (records.some(record => record.type === "attributes"
      ? record.target.classList?.contains("annotationEditorLayer")
      : record.target.closest?.(".stampEditor") || [...record.addedNodes, ...record.removedNodes].some(relevantNode))) schedule();
  });
  observer.observe(viewer, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-main-rotation"] });
  const bus = getApp()?.eventBus;
  for (const name of ["pagerendered", "annotationeditorlayerrendered", "annotationeditorstateschanged", "editingstateschanged", "rotationchanging", "scalechanging", "documentloaded"]) {
    bus?.on(name, schedule); cleanups.push(() => bus?.off(name, schedule));
  }
  const visible = () => { if (!doc.hidden) schedule(); };
  doc.addEventListener("visibilitychange", visible); win.addEventListener("resize", schedule, { passive: true });
  cleanups.push(() => doc.removeEventListener("visibilitychange", visible));
  cleanups.push(() => win.removeEventListener("resize", schedule));
  const controller = {
    refresh: schedule,
    getImageMoveState, moveImage,
    getAnnotationMoveState, moveAnnotation,
    getSaveOrder(editor) {
      trackEditor(editor, ledger.get(editor) === undefined);
      return { order: ledger.get(editor), manual: ledger.isManual(editor) };
    },
    destroy() {
      if (destroyed) return;
      destroyed = true; win.cancelAnimationFrame(frame); observer.disconnect();
      for (const restore of restorers.splice(0)) restore();
      for (const cleanup of cleanups.reverse()) cleanup();
      restoreDrawings(); delete doc.__pdfAnnotationOrder;
    },
  };
  doc.__pdfAnnotationOrder = controller;
  const unload = () => controller.destroy();
  win.addEventListener("pagehide", unload, { once: true });
  cleanups.push(() => win.removeEventListener("pagehide", unload));
  schedule();
  return controller;
}
