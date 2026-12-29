# Phyllida

Phyllida is an offline PDF reader and editor for Windows desktops. It is built with Tauri 2, a vendored PDF.js 6.5.438 viewer, pdf-lib 1.17.1, and vanilla JavaScript ES modules. No frontend framework or bundler is used.

> **Status:** pre-release (`0.2.0`). Some features depend on bundled PDF.js internals and have implementation-specific limitations.

## Features

- Open, view, navigate, search, and print PDF files offline
- Page/layout operations and PDF editing workflows
- Highlights, notes, ink/eraser tools, image insertion, and object selection, movement, and resizing where supported
- Home page with open/create PDF, favorites, recent files, and a tutorial
- Multi-window support, including multi-monitor use
- Localized UI: Cantonese (`yue-Hant`), Traditional Chinese (`zh-Hant`), and English (`en`)
- Native file dialogs, file access, and a Windows screen color picker

## Download

Get the installer from the [v0.2.0 release](https://github.com/LeiHo0u0/Phyllida/releases/tag/v0.2.0):

- [Windows installer (NSIS, x64)](https://github.com/LeiHo0u0/Phyllida/releases/download/v0.2.0/Phyllida_0.2.0_x64-setup.exe)
- [Windows installer (MSI, x64)](https://github.com/LeiHo0u0/Phyllida/releases/download/v0.2.0/Phyllida_0.2.0_x64_en-US.msi)
- [SHA256SUMS.txt](https://github.com/LeiHo0u0/Phyllida/releases/download/v0.2.0/SHA256SUMS.txt)

All versions are listed on the [Releases page](https://github.com/LeiHo0u0/Phyllida/releases). See [CHANGELOG.md](CHANGELOG.md) for what changed.

Source materials for bundled fonts (see [Third-party materials](#third-party-materials)):

- [Liberation font source archive](https://github.com/LeiHo0u0/Phyllida/releases/download/v0.2.0/fonts-liberation_1.07.4.orig.tar.gz)
- [Third-party source information](https://github.com/LeiHo0u0/Phyllida/releases/download/v0.2.0/THIRD_PARTY_SOURCES.md)
- [Usage terms](https://github.com/LeiHo0u0/Phyllida/releases/download/v0.2.0/TERMS_OF_USE.md)

## Installation

1. Download the NSIS (`-setup.exe`) or MSI installer.
2. Optional: verify it against `SHA256SUMS.txt`.
3. Run the installer and follow the prompts.

Requirements: Windows 11 (x64). Microsoft Edge WebView2 Runtime is normally already installed; if it is missing, install it from Microsoft's official WebView2 page.

The installer may not be code-signed, so Windows SmartScreen can show a warning.

> **Upgrading from v0.1.0 (Offline PDF Reader):** the app identifier changed from `com.offlinepdf.reader` to `com.phyllida.reader`. Existing local settings and favorites may not carry over.

## Development

Prerequisites (Windows):

- Node.js and npm
- Rust stable with the MSVC toolchain
- Microsoft C++ Build Tools with the **Desktop development with C++** workload
- Microsoft Edge WebView2 Runtime
- For MSI builds: the Windows VBSCRIPT feature enabled

See the [Tauri prerequisites](https://tauri.app/start/prerequisites/). These are build requirements, not installer requirements.

```cmd
git clone https://github.com/LeiHo0u0/Phyllida.git
cd Phyllida
npm install
npm run tauri dev
```

### Build

```cmd
npm run tauri build
```

Installers are normally under `src-tauri/target/release/bundle/`. Use the paths reported by the build as authoritative. Close running copies of the app before rebuilding.

### Tests

```cmd
cargo test --manifest-path src-tauri/Cargo.toml
```

There is no automated frontend test suite, so check frontend changes in the running app. Record release verification results in `RELEASE_CHECKLIST.md`.

## Project structure

- `src/` - frontend app shell, feature modules, locales, styles, and assets
- `src/pdfjs/` - vendored PDF.js 6.5.438 viewer (do not hand-edit or upgrade as part of unrelated changes)
- `src/pdf-lib.min.js` - vendored pdf-lib 1.17.1 bundle
- `src-tauri/` - Rust/Tauri shell, capabilities, icons, and native commands
- `release-materials/sources/` - prepared third-party source-distribution materials
- `THIRD_PARTY_NOTICES.md` - third-party provenance, licenses, and review records
- `RELEASE_CHECKLIST.md` - current release-tracking checklist
- `STEP7_CHECKLIST.md` - historical checklist (encoding-damaged, not used)
- `AGENTS.md`, `src-tauri/AGENTS.md` - development conventions and vendor constraints

Local-only files such as `opencode.jsonc` are ignored by Git; use `opencode.example.jsonc` as a template. Do not commit API keys, credentials, backups, or temporary files.

## Third-party materials

Open **Settings > Third-party licenses** in the app to read the bundled license and notice texts offline (PDF.js, pdf-lib, and identified bundled components). Original license texts are kept in their original language. See `THIRD_PARTY_NOTICES.md` for provenance and limitations.

**pdf-lib:** `src/pdf-lib.min.js` matches `dist/pdf-lib.min.js` from the official `pdf-lib@1.17.1` npm package after CRLF-to-LF normalization. It is not a raw byte/hash match (16 line-ending differences).

**Liberation Sans fonts (v1.07.4):** the app includes four Liberation Sans files through PDF.js 6.5.438, under GPLv2 with the Liberation font exception (`src/pdfjs/web/standard_fonts/LICENSE_LIBERATION`). The font source archive and source information are published with each release; they cover the fonts only, not the whole application. See `release-materials/sources/THIRD_PARTY_SOURCES.md`.

## License and usage terms

- **Phyllida:** free for personal and company/internal business use under [TERMS_OF_USE.md](TERMS_OF_USE.md). No open-source license is selected for first-party code.
- **Third-party components:** remain under their own licenses, which do not grant rights to first-party code.

This repository's documentation is not a legal compliance assessment.

## Creator

Created by [LeiHo0u0](https://github.com/LeiHo0u0).
