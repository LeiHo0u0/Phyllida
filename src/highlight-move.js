// highlight-move.js
// Move support for existing highlight editors (text-range and free).
//
// PDF.js moves the draw layer through AnnotationEditor#translate(), but an
// existing highlight is only serialized when its color or comment changed.
// prepareHighlightMove() installs the forced-serialization guard, keeps text
// QuadPoints aligned with the moved outline, and resyncs outline boxes so
// rebuilds and thickness edits do not snap the highlight back.


const outlineSyncs = new WeakMap();

// Text-range outlines live in page space (`HighlightEditor._drawRotation` is 0),
// but keep the mapping explicit for non-zero rotations of free outlines.
const drawSpaceDelta = (rotation, dx, dy) => {
  switch (((rotation % 360) + 360) % 360) {
    case 90: return [-dy, dx];
    case 180: return [-dx, -dy];
    case 270: return [dy, -dx];
    default: return [dx, dy];
  }
};

const shiftPoint = (point, dx, dy) => {
  if (!point || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) return;
  point[0] += dx;
  point[1] += dy;
};

const shiftOutline = (outline, dx, dy) => {
  const box = outline?.box;
  if (!box || box.length !== 4 || !Number.isFinite(box[0]) || !Number.isFinite(box[1])) return;
  box[0] += dx;
  box[1] += dy;
  shiftPoint(outline.firstPoint, dx, dy);
  shiftPoint(outline.lastPoint, dx, dy);
};

// Both outline flavours inherit the no-op getPathTranslatedSVGProperties(), so
// their box stays where it was drawn while x/y move. rebuild() and thickness
// updates rebuild from that box, which is why it has to follow the drag.
function syncOutline(editor, record) {
  const outline = editor._drawOutlines;
  if (!outline) return;
  const dx = editor.x - record.x, dy = editor.y - record.y;
  if (!Number.isFinite(dx) || !Number.isFinite(dy) ||
      (Math.abs(dx) <= 1e-12 && Math.abs(dy) <= 1e-12)) {
    return;
  }
  record.x = editor.x;
  record.y = editor.y;
  const [sx, sy] = drawSpaceDelta(editor._drawRotation, dx, dy);
  shiftOutline(outline, sx, sy);
  shiftOutline(outline.focusOutline, sx, sy);
}

function ensureOutlineSync(editor) {
  if (outlineSyncs.has(editor)) return;
  const outline = editor._drawOutlines;
  if (!outline || !outline.box ||
      typeof editor.translationDone !== "function") {
    return;
  }
  const record = { x: editor.x, y: editor.y };
  const native = editor.translationDone;
  editor.translationDone = function (...args) {
    const result = native.apply(this, args);
    try { syncOutline(this, record); }
    catch (error) { console.error("Highlight move sync failed", error); }
    return result;
  };
  outlineSyncs.set(editor, record);
}

export function canMoveHighlight(editor) {
  try {
    return editor?.editorType === "highlight" && !editor.deleted &&
      !!editor.parent && !!editor.div?.isConnected &&
      Array.isArray(editor.pageDimensions) &&
      editor.pageDimensions.length === 2 &&
      editor.pageDimensions.every(value => Number.isFinite(value) && value > 0) &&
      [editor.x, editor.y, editor.width, editor.height].every(Number.isFinite) &&
      typeof editor.getPDFRect === "function" &&
      typeof editor.translate === "function" &&
      typeof editor._onTranslating === "function" &&
      typeof editor.fixAndSetPosition === "function" &&
      typeof editor.translationDone === "function" &&
      typeof editor.addToAnnotationStorage === "function";
  } catch {
    return false;
  }
}

// Call once before the first translate() of a drag. Returns the starting x/y so
// the caller can build its own undo command; geometry is tracked by the live
// rect, so preview, cancel, undo, and redo all stay consistent.
export function prepareHighlightMove(editor) {
  if (!canMoveHighlight(editor)) throw new Error("HIGHLIGHT_MOVE_UNAVAILABLE");
  ensureHighlightSerialization(editor, "HIGHLIGHT_MOVE");
  ensureHighlightQuadAdapter(editor);
  ensureOutlineSync(editor);
  return Object.freeze({ x: editor.x, y: editor.y });
}

// Serialization guard for existing highlight editors.
// PDF.js 6.5.438 only serializes an existing highlight when its color or
// comment changed (HighlightEditor#hasElementChanged). Hide the annotation id
// while serializing so appearance and geometry edits reach the save path, then
// restore it. Also keep text-range QuadPoints in sync after a geometry move:
// HighlightOutline#serializeQuadPoints uses a private stale box list, so its
// output is shifted by the live outline-box delta instead.

const guards = new WeakMap();
const quadAdapters = new WeakMap();

const finiteNumbers = (values, length) =>
  Array.isArray(values) && values.length === length && values.every(Number.isFinite);

// Compare normalized page geometry: it is unaffected by page rotation, so a
// viewer rotation alone never forces a rewrite of an untouched annotation.
const stateOf = editor => {
  const geometry = [editor.x, editor.y, editor.width, editor.height];
  if (!finiteNumbers(geometry, 4)) return null;
  const opacity = editor.opacity;
  const thickness = editor._drawingOptions?.thickness;
  if (!Number.isFinite(opacity) || !Number.isFinite(thickness)) return null;
  return { geometry, opacity, thickness };
};

const stateDiffers = (state, baseline) => !!state && !!baseline &&
  (state.geometry.some((value, index) => Math.abs(value - baseline.geometry[index]) > 1e-9) ||
    Math.abs(state.opacity - baseline.opacity) > 1e-8 ||
    Math.abs(state.thickness - baseline.thickness) > 1e-8);

export function ensureHighlightSerialization(editor, prefix = "HIGHLIGHT_SERIALIZE") {
  if (guards.has(editor)) return;
  if (typeof editor?.serialize !== "function") throw new Error(prefix + "_INTERFACE");
  const baseline = stateOf(editor);
  if (!baseline) throw new Error(prefix + "_STATE");
  const native = editor.serialize;
  guards.set(editor, { baseline, native });
  editor.serialize = function (isForCopying = false, ...rest) {
    if (isForCopying || this.deleted || !this.annotationElementId ||
        !stateDiffers(stateOf(this), baseline)) {
      return native.call(this, isForCopying, ...rest);
    }
    const id = this.annotationElementId;
    this.annotationElementId = null;
    try {
      const serialized = native.call(this, isForCopying, ...rest);
      if (serialized) serialized.id = id;
      return serialized;
    } finally {
      this.annotationElementId = id;
    }
  };
}

// The private box list and the outline box share one normalized space, so the
// public box delta is exactly what the native serializer is missing.
export function ensureHighlightQuadAdapter(editor) {
  const outline = editor?._drawOutlines;
  if (!outline || outline.isFree === true || quadAdapters.has(outline)) return;
  if (typeof outline.serializeQuadPoints !== "function") {
    throw new Error("HIGHLIGHT_QUAD_INTERFACE");
  }
  if (!finiteNumbers([outline.box?.[0], outline.box?.[1]], 2)) {
    throw new Error("HIGHLIGHT_QUAD_STATE");
  }
  const origin = [outline.box[0], outline.box[1]];
  const native = outline.serializeQuadPoints;
  const descriptor = Object.getOwnPropertyDescriptor(outline, "serializeQuadPoints");
  if (descriptor?.configurable === false ||
      (!descriptor && !Object.isExtensible(outline))) {
    throw new Error("HIGHLIGHT_QUAD_INTERFACE");
  }
  const wrapped = function (pageTranslation, pageDimensions) {
    const source = native.call(this, pageTranslation, pageDimensions);
    if (!source?.length) return source;
    const box = this.box;
    if (!finiteNumbers([box?.[0], box?.[1]], 2) ||
        !finiteNumbers([pageDimensions?.[0], pageDimensions?.[1]], 2)) {
      return source;
    }
    const dx = box[0] - origin[0], dy = box[1] - origin[1];
    if (!Number.isFinite(dx) || !Number.isFinite(dy) ||
        (Math.abs(dx) <= 1e-9 && Math.abs(dy) <= 1e-9)) {
      return source;
    }
    const shiftX = dx * pageDimensions[0], shiftY = -dy * pageDimensions[1];
    const result = new Float32Array(source.length);
    for (let i = 0; i < source.length; i += 2) {
      result[i] = source[i] + shiftX;
      result[i + 1] = source[i + 1] + shiftY;
    }
    return result;
  };
  Object.defineProperty(outline, "serializeQuadPoints", {
    configurable: true,
    writable: true,
    enumerable: descriptor?.enumerable ?? false,
    value: wrapped,
  });
  quadAdapters.set(outline, { native, wrapped, origin });
}
