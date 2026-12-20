# AGENTS.md

Windows 11 offline PDF reader/editor: Tauri 2 shell + vendored PDF.js viewer + vanilla ES modules. Run commands from the project root (`C:\PDF-READER-CREATION`).

## Commands (from project root)

- Setup: `npm install` if `node_modules/` is missing.
- Dev: `npm run tauri dev` — build and run the desktop app.
- Build: `npm run tauri build` — release bundle (LTO/strip enabled; slow).
- Test: `cargo test --manifest-path src-tauri/Cargo.toml`; single test: `cargo test --manifest-path src-tauri/Cargo.toml colorref_to_hex`.
- Lint: none configured for JS or Rust.
- There is no JS bundler, typechecker, or JS test suite. Verify frontend changes in the running app; `index.html` fails in a plain browser because `main.js` requires `window.__TAURI__`.

## Structure

- `src/index.html` + `main.js` — outer app shell and main controller.
- `src/pdfjs/` — vendored PDF.js 6.5.438 viewer, loaded in the `#viewer` iframe. This is not an npm `pdfjs-dist` dependency; do not hand-edit, replace, or upgrade it. Wrapper modules isolate its private APIs.
- `src/pdf-lib.min.js` — vendored pdf-lib, exposed as `window.PDFLib`.
- `src-tauri/` — Rust shell. The only app command is `pick_screen_color`; dialog/fs are plugins.
- Do not edit generated/archive content: `src-tauri/target/`, `src-tauri/gen/`, `node_modules/`, `OfflinePDF_v0.1.0.zip`.
- Do not introduce a bundler or additional framework. Confirm before adding any dependency.

## Frontend conventions

- No bundler: all ES module imports must be relative URLs. Use `window.__TAURI__.dialog/fs/...` globals, never `import ... from "@tauri-apps/api"`.
- Two documents are in play. `main.js` reaches PDF.js through `frame.contentDocument` / `frame.contentWindow.PDFViewerApplication`. Popovers and overlays that align with PDF pages are mounted in the iframe document; the toolbar shell, settings dialog, and some object-mode UI use the outer document. Check the call site's `doc`/`uiDoc`/`frameDoc` parameters instead of assuming.
- Feature modules follow an install/controller pattern: return a controller with `destroy()` or feature-specific cleanup, guard repeated installation with a `doc.__pdfXxx` flag when needed, and register cleanup on `pagehide`/`unload`.
- Injected iframe CSS: create a `<link>` with `new URL("./feature.css", import.meta.url)`. Viewer overrides belong in `viewer-skin.css`. `styles.css` is not loaded; main-shell CSS is inline in `index.html`.
- All UI text is localized; avoid hardcoded literals. Positional key arrays in `installMainTranslations()` bind labels to `TOOLS`/`LTOOLS`/`ZTOOLS`/`CATS`, so inserting or reordering a tool requires updating the matching key array.
- Controls use the floating `#panel` dropdown above the `#fab` button, with vertical full-width rows; the solar-style submenu was rejected. The bottom-left `#pageinfo` button toggles the PDF.js page overview/sidebar; page operations live in the `layoutedit` dock.

## Object move/resize

- `existing-object-transform.js` wraps annotation move/resize. Use `createObjectTransform()` with session methods `begin(selection, kind)`, `move(dx, dy)`, `scale(factor)`, `finish()`, and `cancel()`.
- `canMoveObject` allows ink/stamp/freetext; `canResizeObject` allows ink/stamp only when `editor.isResizable`.
- Resizing is center-anchored; `scaledObjectState()` handles 0/90/180/270 rotations. Keep the `1e-8` snapshot threshold and only push an undo command when state actually differs.
- Every mutation checks the `live()` guard and validates required editor methods before use. Object-transform errors use `OBJECT_*` codes; save/order errors use `ORDER_SAVE_*`. Keep the prefix of the module being changed.

## i18n

- Languages: `yue-Hant` (default), `zh-Hant`, `en`; persisted in localStorage key `pdfAppLanguage.v1`. Missing keys fall back to Cantonese, so add every key to all three files.
- Localization lives in three files only: `src/locales/{yue-Hant,zh-Hant,en}.js`. Each file exports `main`, `tools`, and feature namespaces (for example `existing-objects`, `highlight-note`, `highlight-properties`, `image-layers`, `object-menu`, `object-mode-ui`). `i18n.js` composes the main UI dictionary from `main` + `tools`; feature modules import the same per-language file and read their own namespace. Static DOM labels also need an entry in `static-text.js`.
- To add or change localized text, update the key in all three language files under the correct section (and keep placeholder names consistent). Add a new namespace as a same-named section in every language file and map feature modules to it.

## PDF/annotation constraints

- Tightly coupled to PDF.js 6.5.438 internals: `pdfViewer._layerProperties.annotationEditorUIManager`, `viewsManager`, `pdfDocument.saveDocument()`, and editor hooks `_onResizing`/`_onResized`/`_onTranslating`. Check these exist before use and fail with named errors.
- Text editing targets app-added FreeText annotations only; never rewrite original PDF page text or interfere with PDF.js text selection/search.
- Text-range highlights and freehand highlights are different editors; verify supported opacity/thickness per type before changing properties.
- Save path is `saveDocumentWithLayerOrder()` in `annotation-order-save.js`; it rewrites annotation z-order after PDF.js export and refuses PDFs with signature fields when reordering is needed.
- Custom mutations must use the PDF.js command manager (`addCommands({ cmd, undo, mustExec })`) to integrate with native undo/redo.

## Tauri

- `app.withGlobalTauri` must remain `true`.
- New native APIs need a Rust plugin/command plus a permission in `src-tauri/capabilities/default.json` (currently dialog, fs read/write, and window fullscreen). Do not pre-expand permissions.
- Do not bump dependencies or edit `package-lock.json`. `pick_screen_color` uses Win32 APIs and runs on a blocking thread; it only works on Windows.
- Before release, verify the production build and offline operation.

## Current scope and handoff

Confirmed working: unified select/move mode; image/ink drag and wheel resize; image/ink context-menu layer actions; editing existing ink color/thickness; existing text annotations (content, size, color, drag, undo/redo, save/reopen); highlights (color/opacity/thickness where supported — text-range: color/opacity only, freehand: also thickness; note preservation; move for text-range and free; save/reopen, undo/redo, delete/restore). User confirmed no bugs in current situation.

Highlight move implementation: `highlight-serialization.js` hides `annotationElementId` while the native `serialize()` runs so rect/opacity/thickness edits are not swallowed by `HighlightEditor#hasElementChanged`, and wraps text `serializeQuadPoints` to shift its stale private boxes by the live outline-box delta. `highlight-move.js` exposes `canMoveHighlight()`/`prepareHighlightMove()`, installs both helpers, and wraps `translationDone()` to shift `outline.box`/`firstPoint`/`lastPoint` (plus `focusOutline`) by the incremental draw-space delta — both `HighlightOutline` and `FreeHighlightOutline` inherit the no-op `getPathTranslatedSVGProperties()`, so `rebuild()`/`updateThickness()` would otherwise snap back. The unified Move button drives `existingObjects`; `canMoveObject` includes `highlight`, and the legacy stroke-move path calls `prepareHighlightMove()` too. Resize stays unsupported for highlights (PDF.js `isResizable === false`).

Static checks: locale key parity (namespaced + main window, including placeholders) and JS syntax checks pass; Rust tests pass (`cargo test --manifest-path src-tauri/Cargo.toml`).

Remaining: cleanup must keep APIs still used by `main.js` or the save path and diff against latest tested files; performance changes require measurements (no unmeasured claims); before release verify production build and offline operation.

- Interaction pass (changes landed, app re-check pending): hit-testing is annotation-order aware (`editor-hit-test.js` sorts by `__pdfAnnotationOrder.getSaveOrder` before distance/z-index) so overlapping ink/highlight/text pick the top object consistently; context-menu hit tolerance widens for `pointerType === "touch"` in `image-context-menu.js` and `highlight-properties.js`; property popovers (`ink-properties.js`, `highlight-properties.js`, `text-properties.js`) and the object context menu close on Escape even when focus has left them. Text scaling decision: freetext scales font size (`FREETEXT_SIZE`) via wheel/pinch, ink scales box width/height; both Move mode (`stroke-scale.js`) and object selection follow this. Pinch-to-zoom is optional.
- Keep the top-center mode hint; do not restore the old bottom-right persistent panel.
- Highlight move is supported for text-range and free highlights; resize is not (`isResizable === false`). Moving a text-range highlight detaches its quads from the original text, which is inherent to the feature; the saved QuadPoints follow the moved rect.
- Wishlist/addon (later): multi-select, group move, and cross-page drag for annotations/objects; optional, not required for basic editing.
- Wishlist/addon (later): stylus/pen pressure-sensitive ink with per-point variable thickness along a stroke. Forwarded pointer events already carry `pressure/pointerType/tilt`, but bundled PDF.js 6.5.438 ink pipeline (`DrawingEditor`/`InkDrawOutliner`/`InkEditor`) ignores pressure and uses a single `INK_THICKNESS` with Ink serialization that has no per-point width; real support would require a custom/monkey-patched variable-width outline + compatible save/reopen/undo/eraser/move/hit-test strategy.
- Wishlist/addon (later): right-click context menu layer ordering (front/forward/backward/back) for added freetext annotations. Currently `image-context-menu.js` hides layer actions for freetext and `annotation-order.js` tracks/orders only `ink`/`highlight`/`stamp`; adding freetext requires including it in ordering state/page items, applying correct editor stacking in the viewer, and verifying save/reopen/undo-redo interactions.
- Wishlist/addon (later): replace the page-overview thumbnail hover "x of x" hint (currently native `title` tooltip, e.g. `3 of 10` / `第 3 頁，共 10 頁`, set via `applyPdfjsOverviewLocale` for `pdfjs-thumb-page-title1`) with a custom DOM tooltip so glass effect can be applied; native browser tooltips cannot be styled with CSS/backdrop-filter.
- Cleanup must keep APIs still used by `main.js` or the save path, and must diff against the latest tested files.
- Performance changes require measurements; do not claim savings from refactoring alone.
- After each batch, verify save/reopen for edited ink/text/highlights, layer order, undo/redo, delete/restore, page operations, and cancel/failure/document-switch isolation.
- Localization check: yue-Hant/zh-Hant/en stay separate; menus, hints, errors, and accessibility labels are complete; no hardcoded strings; verify language switching, narrow windows, dark mode, glass effects, and keyboard focus.
