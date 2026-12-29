# Changelog

All notable changes to this project will be documented in this file.

The format is based on Keep a Changelog, and this project follows Semantic Versioning when tagged releases begin.

## [Unreleased]

## [0.2.0] - 2026-12-29

### Added
- Add a Home page (`home.html`) with open/create PDF entry, favorites/recent file lists, tutorial, and settings access (v0.1.0 opened directly into the viewer).
- Add multi-window support (`multi-monitor.js`) for opening/using PDF windows across displays, including window sync and quick-swap related flows.
- Add shared window-opening helper (`open-window.js`) and home storage module (`home-storage.js`).
- Add UI font-size and power-saving settings modules (`font-size.*`, `power-saving.*`).
- Add creator info in the Home tutorial, including a GitHub button/link to `https://github.com/LeiHo0u0`.

### Changed
- Rename/rebrand the app from **Offline PDF Reader** to **Phyllida** (window titles, Tauri/product identifiers, package/Cargo metadata, docs/UI labels).
- Change app identifier from `com.offlinepdf.reader` to `com.phyllida.reader`; existing local settings/favorites from v0.1.0 may not carry over on Windows (verify after upgrade).
- Show the opened PDF filename in the main window title; reset the title to `Phyllida` when returning to Home.
- Force auto-save on in multi-window mode, and show the forced/disabled state in settings.
- Keep page-by-page scroll mode (`scrollMode 3`) in multi-window + quick-flip scenarios to avoid unintended vertical-scroll switching.
- Update Home favorites/recent UI behavior (grid/list handling and truncation fix so trailing files are not hidden).
- Update localized UI strings (`yue-Hant`, `zh-Hant`, `en`) for new home/multi-window/creator/settings behaviors.

### Fixed
- Fix multi-window save sync: after auto/manual save, other windows reload the same saved file from disk (when there are no local unsaved edits), preserve page position, and clear stale dirty/layout state.
- Fix multi-window conflict handling: when the other window has local unsaved edits, show a conflict hint and block unsafe auto-save overwrite.
- Fix missing auto-save trigger after layout/page-operations tool actions (LTOOLS panel actions).
- Fix quick-swap window title synchronization.
- Fix return-home from a secondary window when the primary window is already closed/unreachable (fallback to Home instead of incorrect close/promote behavior).
- Fix zoom/view-tools panel open state (ZTOOLS) being overridden by remote multi-window UI sync.
- Fix settings auto-save heading alignment/disabled-state display.

### Security
- Add Tauri command `open_external_url` with a strict allowlist (only `https://github.com/LeiHo0u0`) for opening the creator GitHub page in the default browser.

### Removed
- Remove the bundled default demo PDF and the viewer iframe demo-file reference that caused a demo flash before the actual file opened. Startup now uses a small same-origin blank placeholder PDF (`src/assets/blank.pdf`) to avoid the PDF.js default demo fallback and satisfy PDF.js file-origin validation.

### Technical
- Add required Tauri window title capability (`core:window:allow-set-title`).
- Consolidate/rename related modules from the v0.1.0 layout (e.g. highlight note/color/serialization/move helpers into current modules).
- Harden `.gitignore` with defensive secret/credential ignore patterns (`.env*`, key/cert/keystore files, SSH private key names).

## [0.1.0] - 2026-11-16
- Initial pre-release baseline.
