# Changelog

All notable changes to this project will be documented in this file.

The format is based on Keep a Changelog, and this project follows Semantic Versioning when tagged releases begin.

## [Unreleased]

### Changed
- Prepared repository metadata for GitHub release readiness (Tauri/package metadata placeholders, README, ignore rules, sanitized local config example).
- Continued Step 6/7 cleanup and pre-release checklist updates (lifecycle/teardown improvements, locale cleanup, static checks).

### Fixed
- Various UI, localization, and lifecycle cleanup issues documented during development iterations (see project history/checklists).

## [0.2.0] - 2026-12-20
### Added
- Home Tutorial dialog with localized labels and creator information (name, GitHub link, version `v0.2.0`).
- Shared `openInNewViewerWindow` helper module (`src/open-window.js`) used by Home and the main viewer.

### Changed
- Home Favorites/Recent now default to grid view and keep the chosen view mode across navigation and language changes.
- Viewer layout preferences (fit/scale, spread, scroll mode, cursor tool) persist globally and per file.
- Merged related modules: home favorite/recent storage (`src/home-storage.js`), highlight serialization/move (`src/highlight-move.js`), and highlight note colors (`src/highlight-notes.js`).
- Removed unused locale keys and dead code; cleaned duplicate `.gitignore` entries.
- Updated app metadata and versions to `0.2.0`.

### Removed
- `Reload document view` tool button and implementation (reverted manual workaround).

## [0.1.0] - TBD
- Initial pre-release baseline.
