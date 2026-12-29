# Phyllida

Phyllida is an offline PDF reader and editor for Windows-focused desktop use, built with Tauri 2, a vendored PDF.js 6.5.438 viewer, pdf-lib 1.17.1, and vanilla JavaScript ES modules.

No frontend framework or bundler is used.

> Status: pre-release development (`0.2.0`).
> Review `RELEASE_CHECKLIST.md` for current release work. `STEP7_CHECKLIST.md` is retained for historical reference but has encoding-damaged content.
> Release preparation does not constitute a complete legal compliance assessment.

## Features

- Open, view, navigate, search, and print PDF files offline
- Page/layout operations and PDF editing workflows
- Annotation and object tools, including selection, movement, and resizing where supported
- Highlights, notes, ink/eraser tools, image insertion, and related controls
- Localized UI:
  - Cantonese — Traditional Chinese
  - Traditional Chinese
  - English
- Tauri desktop integration for native file dialogs and file access
- Windows screen color picker integration

Some features depend on bundled PDF.js internals and have implementation-specific limitations.

For development conventions and vendor constraints, consult the applicable `AGENTS.md` files, including the repository-level instructions and `src-tauri/AGENTS.md`.

## Downloads

When published, installers will be available through this project's GitHub Releases.

For each published release:

1. Open the corresponding release.
2. Download the installer for your Windows architecture.
3. Review the release notes and known limitations.
4. Use the supplied `SHA256SUMS.txt`, where provided, to verify downloaded assets.

No release is claimed as currently published in this document. Development builds and older local installers may not contain the latest fixes or third-party notice materials.

## Project structure

- `src/` — Frontend app shell, feature modules, locales, styles, and assets
  - `index.html` — Main application page
  - `main.js` — Main controller and UI integration
  - `pdfjs/` — Vendored PDF.js 6.5.438 viewer and associated assets
  - `pdf-lib.min.js` — Vendored pdf-lib 1.17.1 browser bundle
  - `third-party-licenses.js` — In-app third-party license viewer
  - `third-party-licenses.css` — License viewer styling
  - `licenses/pdf-lib/LICENSE.md` — pdf-lib 1.17.1 MIT license
  - `licenses/pdf-lib/THIRD_PARTY_NOTICES.txt` — Bundled component notices
- `src-tauri/` — Rust/Tauri shell, capabilities, icons, and native commands
- `THIRD_PARTY_NOTICES.md` — Third-party provenance, license references, and review records
- `RELEASE_CHECKLIST.md` — Current release-tracking checklist
- `STEP7_CHECKLIST.md` — Historical checklist (retained; encoding-damaged, not used for current tracking)
- `release-materials/sources/` — Prepared third-party source-distribution materials
  - `fonts-liberation_1.07.4.orig.tar.gz` — Preserved Liberation font source archive
  - `THIRD_PARTY_SOURCES.md` — Source provenance and scope
  - `RELEASE_SOURCE_CHECKLIST.md` — Source-publication checklist

Do not hand-edit, replace, or upgrade vendored PDF.js or pdf-lib files as part of unrelated changes.

### pdf-lib provenance

The local `src/pdf-lib.min.js` was compared with
`dist/pdf-lib.min.js` from the integrity-verified official
`pdf-lib@1.17.1` npm package.

The files differ only in 16 CRLF-versus-LF line endings. Their contents
match exactly after CRLF-to-LF normalization in memory.

This is not a raw byte/hash match. See `THIRD_PARTY_NOTICES.md`
for recorded hashes, comparison details, and bundled-component evidence.

## Development prerequisites

For Windows development:

- Node.js and npm
- Rust stable with the appropriate MSVC toolchain
- Microsoft C++ Build Tools with the
  **Desktop development with C++** workload
- Microsoft Edge WebView2 Runtime
- Any additional prerequisites required by the selected Tauri
  installer targets

See the official Tauri prerequisites:
https://tauri.app/start/prerequisites/

These are development/build requirements, not a list of tools
that every installer user must install.

## Development

Run commands from the project root (the directory containing `package.json`
and `src-tauri/`).

For example, in Windows Command Prompt:

```cmd
cd /d "C:\PDF-READER-CREATION"
npm install
npm run tauri dev
```

The path above is a local development example. Use your own checkout
location when working elsewhere.

## Build

From the main app directory:

```cmd
npm run tauri build
```

Build output is normally located under:

```text
src-tauri/target/release/
```

Installer bundles are normally located under:

```text
src-tauri/target/release/bundle/
```

Use the paths reported by the successful build as the authoritative
output locations.

Before building, save any open documents and close running copies
of the executable being rebuilt. A running executable may prevent
the build from replacing that file.

Do not treat existing installers from an earlier build as evidence
that the current build succeeded.

## Tests and manual verification

Run Rust tests from the main app directory:

```cmd
cargo test --manifest-path src-tauri/Cargo.toml
```

There is currently no configured JavaScript bundler, typechecker,
or automated frontend test suite.

JavaScript syntax checks do not replace runtime verification.
Frontend changes should be checked in the running app.

Before release, verify the packaged application, including:

- Opening, viewing, and navigating PDFs
- Relevant editing workflows
- Saving and reopening edited PDFs
- Undo/redo where applicable
- Settings, sidebar, and layout behavior
- All three UI languages
- Keyboard and dialog behavior
- Offline loading of third-party license and notice texts

Record results against the exact build being released in
`RELEASE_CHECKLIST.md` (and retain historical records as appropriate).

## Configuration and local files

- `src-tauri/tauri.conf.json` — App and bundle configuration
- `src-tauri/capabilities/default.json` — Tauri capabilities and permissions
- `opencode.example.jsonc` — Sanitized local-tooling configuration example
- `opencode.jsonc` — Local-only tooling configuration; ignored by Git

Do not commit API keys, private endpoints, credentials, local backups,
or temporary investigation files.

## Third-party licenses

Open:

**Settings → Third-party licenses**

The dialog displays local license and notice texts for vendored
PDF.js, pdf-lib, and identified bundled components. These materials
are available without an internet connection.

The included materials cover, among other components:

- PDF.js and its bundled font/decoder resources
- pdf-lib's MIT license
- The Microsoft/Apache notice retained in the pdf-lib bundle
- Additional evidenced pdf-lib bundled-component notices

Original license texts are preserved in their original language.

See `THIRD_PARTY_NOTICES.md` for provenance, source references,
verification methods, and remaining limitations.

The presence of this dialog is not a declaration that every
dependency or distribution obligation has received a complete
legal review.

## Liberation font source materials

The app includes these Liberation Sans font files through
vendored PDF.js 6.5.438:

- `LiberationSans-Regular.ttf`
- `LiberationSans-Bold.ttf`
- `LiberationSans-Italic.ttf`
- `LiberationSans-BoldItalic.ttf`

Their font metadata identifies version 1.07.4. The local files
were verified as byte-identical to the corresponding PDF.js
6.5.438 distribution files.

The applicable license materials are GPLv2 with the Liberation
font exception, retained in:

```text
src/pdfjs/web/standard_fonts/LICENSE_LIBERATION
```

Prepared source materials include the Liberation 1.07.4 source
archive, SFD files, build scripts, and original license documents.

See:

```text
release-materials/sources/THIRD_PARTY_SOURCES.md
release-materials/sources/RELEASE_SOURCE_CHECKLIST.md
```

For public releases containing these fonts, publish the prepared
font source archive and its source-information document alongside
the installer assets with equivalent access.

The font source archive is component-specific. It is not the
source archive for the entire application.

An independent upstream binary-archive hash comparison and
byte-for-byte reproducible font build have not been established.
See the source-information document for the evidence and limitations.

## GitHub release checklist

Before publishing:

- Review `RELEASE_CHECKLIST.md` and resolve applicable release blockers / complete pending verification items as appropriate
- Verify version consistency across `package.json`,
  `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`
- Review product name, identifier, icons, bundle targets,
  and capabilities
- Complete a successful release build
- Test the exact packaged build offline
- Confirm that license and notice texts are included and readable
- Stage the tested installer assets
- Stage the Liberation source archive and source-information document
- Generate and verify `SHA256SUMS.txt`
- Prepare release notes describing limitations and included materials
- Upload all required assets to a draft GitHub release
- Publish only after reviewing the draft
- Verify public download access and checksums after publication

GitHub's automatically generated repository source archives do not
replace the separately prepared Liberation source archive unless
the required materials are actually included.

CI/release automation and signing can be configured separately.
Do not imply that a build is signed or automatically verified
unless that is true for the published artifact.

## Documentation review checklist (pre-release)

- **Paths and commands:** current project-root paths, concrete examples, and command context are correct for the stated shell/environment.
- **Publication wording:** release/download text is conditional unless a specific release is actually published and evidenced.
- **Locale parity (factual):** app-owned explanatory strings match in meaning across `en`, `zh-Hant`, and `yue-Hant` (do not alter original third-party license texts).
- **Readable encoding:** first-party docs are readable in UTF-8; do not “repair” by re-saving corrupted text without verified source.
- **Versions:** `package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, and release notes/changelog are consistent or intentionally marked (e.g. TBD).
- **Test-evidence scope:** record what was tested, by whom/when if known, and the exact artifact/build when identified; do not infer success from old builds or static checks.
- **Source-publication state:** distinguish prepared local source materials from actually published source availability and access.

## License and usage terms

**First-party app usage:** the app is intended for free personal and company/internal business use, subject to the terms in [`TERMS_OF_USE.md`](TERMS_OF_USE.md). No open-source license is selected for first-party code. The usage terms do not constitute a legal review.

**Third-party components:** third-party libraries, fonts, and other bundled materials remain subject to their respective licenses and rights; those licenses do not grant rights to first-party code. See **Settings → Third-party licenses** in the app and [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) for license/notice information.