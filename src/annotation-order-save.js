const TYPES = Object.freeze({ ink: "Ink", highlight: "Highlight", stamp: "Stamp" });

export function annotationRefKey(id) {
  const match = typeof id === "string" && /^(\d+)R(\d+)?$/.exec(id);
  return match ? `${Number(match[1])} ${Number(match[2] || 0)} R` : null;
}
const fail = (code, detail) => { throw new Error(`ORDER_SAVE_${code}: ${detail}`); };
const numbers = value => value ? Array.from(value, Number) : null;
const closeNumbers = (a, b, tolerance = 0.05) => Array.isArray(a) && Array.isArray(b) &&
  a.length === b.length && a.every((value, index) => Number.isFinite(value) &&
    Number.isFinite(b[index]) && Math.abs(value - b[index]) <= tolerance);

export function matchNewAnnotation(items, entries, used, originalRefs) {
  const pending = items.slice();
  const result = new Map();
  while (pending.length) {
    let progress = false;
    for (let i = pending.length - 1; i >= 0; i--) {
      const item = pending[i];
      let matches = entries.filter(entry => entry.key && !used.has(entry.key) &&
        !originalRefs.has(entry.key) && entry.subtype === TYPES[item.type] &&
        closeNumbers(entry.rect, item.rect));
      if (matches.length > 1 && item.colorBytes?.length === 3) {
        const rgb = item.colorBytes.map(value => value / 255);
        matches = matches.filter(entry => closeNumbers(entry.color, rgb, 0.005));
      }
      if (matches.length > 1 && Number.isFinite(item.opacity)) {
        matches = matches.filter(entry => Math.abs(entry.opacity - item.opacity) <= 0.005);
      }
      if (matches.length > 1 && Number.isFinite(item.thickness)) {
        matches = matches.filter(entry => Number.isFinite(entry.thickness) &&
          Math.abs(entry.thickness - item.thickness) <= 0.05);
      }
      if (matches.length === 1) {
        result.set(item.editorId, matches[0]); used.add(matches[0].key);
        pending.splice(i, 1); progress = true;
      }
    }
    if (!progress) fail("AMBIGUOUS", "Could not uniquely identify new annotation(s): " +
      pending.map(item => item.editorId).join(", "));
  }
  return result;
}

export async function reorderExportedAnnotations({ bytes, plan, pdfLib }) {
  if (!plan.pages.length) return bytes;
  const { PDFDocument, PDFName, PDFArray, PDFDict, PDFRef, PDFNumber } = pdfLib || {};
  if (![PDFDocument, PDFName, PDFArray, PDFDict, PDFRef, PDFNumber].every(Boolean)) {
    fail("PDF_LIB", "The required pdf-lib low-level APIs are unavailable.");
  }
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  // Full rewrites can invalidate digital signatures; do not silently do that.
  for (const [, object] of pdf.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFDict)) continue;
    const type = object.lookupMaybe(PDFName.of("Type"), PDFName)?.decodeText();
    const fieldType = object.lookupMaybe(PDFName.of("FT"), PDFName)?.decodeText();
    if (type === "Sig" || fieldType === "Sig") {
      fail("SIGNATURE", "Layer-order rewriting is disabled for PDFs containing signature fields.");
    }
  }
  const readArray = (dict, name) => {
    const array = dict.lookupMaybe(PDFName.of(name), PDFArray);
    if (!array) return null;
    return Array.from({ length: array.size() }, (_, i) => array.lookup(i, PDFNumber).asNumber());
  };
  let changed = false;
  for (const pagePlan of plan.pages) {
    if (!Number.isInteger(pagePlan.pageIndex) || pagePlan.pageIndex < 0 ||
      pagePlan.pageIndex >= pdf.getPageCount()) fail("PAGE", "Invalid page index.");
    const page = pdf.getPage(pagePlan.pageIndex);
    const annots = page.node.lookupMaybe(PDFName.of("Annots"), PDFArray);
    if (!annots) fail("MISSING", `Page ${pagePlan.pageIndex + 1} has no annotation array.`);
    const entries = Array.from({ length: annots.size() }, (_, index) => {
      const ref = annots.get(index);
      const dict = pdf.context.lookup(ref);
      if (!(dict instanceof PDFDict)) fail("DICTIONARY", "Invalid annotation dictionary.");
      const opacity = dict.lookupMaybe(PDFName.of("CA"), PDFNumber)?.asNumber() ?? 1;
      const border = dict.lookupMaybe(PDFName.of("BS"), PDFDict);
      return {
        index, ref, key: ref instanceof PDFRef ? ref.toString() : null,
        subtype: dict.lookupMaybe(PDFName.of("Subtype"), PDFName)?.decodeText(),
        rect: readArray(dict, "Rect"), color: readArray(dict, "C"), opacity,
        thickness: border?.lookupMaybe(PDFName.of("W"), PDFNumber)?.asNumber(),
      };
    });
    const matched = new Map(), used = new Set();
    const originalRefs = new Set(pagePlan.originalRefs);
    for (const item of pagePlan.items.filter(item => item.nativeAnnotationId)) {
      const key = annotationRefKey(item.nativeAnnotationId);
      if (!key) fail("REFERENCE", "Unsupported annotation ID: " + item.nativeAnnotationId);
      const found = entries.filter(entry => entry.key === key && entry.subtype === TYPES[item.type]);
      if (found.length !== 1 || used.has(key)) fail("REFERENCE", "Missing or duplicate annotation: " + key);
      matched.set(item.editorId, found[0]); used.add(key);
    }
    const newMatches = matchNewAnnotation(
      pagePlan.items.filter(item => !item.nativeAnnotationId), entries, used, originalRefs
    );
    for (const [key, value] of newMatches) matched.set(key, value);
    const desired = pagePlan.items.slice().sort((a, b) => a.order - b.order)
      .map(item => matched.get(item.editorId));
    if (desired.some(entry => !entry)) fail("MISSING", "Incomplete annotation mapping.");
    const slots = desired.map(entry => entry.index).sort((a, b) => a - b);
    const refs = entries.map(entry => entry.ref);
    let pageChanged = false;
    slots.forEach((slot, i) => {
      if (refs[slot] !== desired[i].ref) pageChanged = true;
      refs[slot] = desired[i].ref;
    });
    if (pageChanged) {
      // Keep unrelated link/widget/popup slots and all appearance objects intact.
      page.node.set(PDFName.of("Annots"), pdf.context.obj(refs));
      changed = true;
    }
  }
  if (!changed) return bytes;
  return pdf.save({ updateFieldAppearances: false });
}

function capture(app, ordering) {
  const manager = app.pdfViewer?._layerProperties?.annotationEditorUIManager;
  if (!manager?.getEditors || typeof ordering?.getSaveOrder !== "function") {
    fail("API", "Update annotation-order.js with getSaveOrder/isManual before using this save path.");
  }
  const pages = [];
  for (let pageIndex = 0; pageIndex < app.pdfDocument.numPages; pageIndex++) {
    const editors = [...manager.getEditors(pageIndex)]
      .filter(editor => !editor.deleted && TYPES[editor.editorType]);
    const states = editors.map(editor => ordering.getSaveOrder(editor));
    if (!states.some(state => state?.manual)) continue;
    const items = editors.map((editor, index) => {
      const state = states[index];
      if (!Number.isFinite(state?.order)) fail("ORDER", "Missing order for " + editor.id);
      const serialized = editor.annotationElementId ? null : editor.serialize();
      if (!editor.annotationElementId && (!serialized || serialized.deleted)) {
        fail("PENDING", "Finish the annotation before saving: " + editor.id);
      }
      return {
        editorId: editor.id, type: editor.editorType,
        nativeAnnotationId: editor.annotationElementId || null, order: state.order,
        rect: numbers(serialized?.rect || editor.getPDFRect?.()),
        colorBytes: numbers(serialized?.color), opacity: serialized?.opacity,
        thickness: serialized?.thickness,
      };
    });
    if (new Set(items.map(item => item.editorId)).size !== items.length) fail("ID", "Duplicate editor ID.");
    pages.push({ pageIndex, items });
  }
  return { document: app.pdfDocument, pages };
}

export async function saveDocumentWithLayerOrder({ app, ordering, pdfLib }) {
  const manager = app?.pdfViewer?._layerProperties?.annotationEditorUIManager;
  if (!app?.pdfDocument) fail("DOCUMENT", "Open a PDF first.");
  manager?.currentLayer?.endDrawingSession?.();
  manager?.commitOrRemove?.();
  const plan = capture(app, ordering);
  const fingerprint = JSON.stringify(plan.pages);
  for (const pagePlan of plan.pages) {
    const page = await plan.document.getPage(pagePlan.pageIndex + 1);
    const annotations = await page.getAnnotations({ intent: "display" });
    pagePlan.originalRefs = annotations.map(annotation => annotationRefKey(annotation.id)).filter(Boolean);
  }
  const bytes = new Uint8Array(
    await plan.document.saveDocument()
  );
  const verify = () => {
    if (app.pdfDocument !== plan.document || JSON.stringify(capture(app, ordering).pages) !== fingerprint) {
      fail("CHANGED", "The document or annotation order changed during saving. Try again after finishing edits.");
    }
  };
  verify();
  const output = await reorderExportedAnnotations({ bytes, plan, pdfLib });
  verify();
  return output;
}
