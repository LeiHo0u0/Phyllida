# Third-party notices and license provenance (dev-stage)

This document records bundled/vendored third-party materials that are surfaced or referenced by the app's third-party licenses UI and repository documentation. It is intended for traceability and development-stage review, **not** as a complete legal compliance statement.

## PDF.js 6.5.438 (vendored)

- Location: `src/pdfjs/`
- Status: vendored copy; app loads the bundled viewer/resources from this directory.
- License/notice files presented by the app UI (allowlisted, loaded from local files):
  - `pdfjs/LICENSE`
  - `pdfjs/web/cmaps/LICENSE`
  - `pdfjs/web/iccs/LICENSE`
  - `pdfjs/web/standard_fonts/LICENSE_FOXIT`
  - `pdfjs/web/standard_fonts/LICENSE_LIBERATION`
  - `pdfjs/web/wasm/LICENSE_JBIG2`
  - `pdfjs/web/wasm/LICENSE_OPENJPEG`
  - `pdfjs/web/wasm/LICENSE_PDFJS_JBIG2`
  - `pdfjs/web/wasm/LICENSE_PDFJS_OPENJPEG`
  - `pdfjs/web/wasm/LICENSE_PDFJS_QCMS`
  - `pdfjs/web/wasm/LICENSE_PDFJS_QUICKJS`
  - `pdfjs/web/wasm/LICENSE_QCMS`
  - `pdfjs/web/wasm/LICENSE_QUICKJS`
- Note: vendored contents should be treated as authoritative for this copy; upstream provenance/versioning beyond the bundled files was not re-verified in this pass.

## Liberation fonts (bundled with vendored PDF.js)

- Location: `src/pdfjs/web/standard_fonts/`
- Bundled font files: `LiberationSans-Regular.ttf`, `LiberationSans-Bold.ttf`, `LiberationSans-Italic.ttf`, `LiberationSans-BoldItalic.ttf`
- Bundled license/notice file: `LICENSE_LIBERATION`
  - Contains Red Hat Liberation Font Software license agreement text, copyright notice (© 2007–2011 Red Hat, Inc.), GPLv2 with font exception terms, and the full GNU GPL v2 text.
  - Substantive text corresponds to Liberation Fonts 1.07.4 upstream `License.txt` combined with `COPYING` (GPLv2), as inspected.
- Verification (updated):
  - **Font metadata (verified):** embedded name-table metadata reports `Version 1.07.4`, family/style/full-name and copyright consistent across the four fonts, and license description/URL pointing to the Liberation Fonts license (`https://fedoraproject.org/wiki/Licensing/LiberationFontLicense`).
  - **PDF.js file identity (verified):** local vendored TTFs and `LICENSE_LIBERATION` are byte-identical (SHA-256 and byte length) to the corresponding files in **PDF.js 6.5.438** (release dist `pdfjs-6.5.438-dist.zip` and `v6.5.438` source/tag snapshot, `web/standard_fonts/`). Local fonts were matched against **PDF.js 6.5.438 counterparts**, **not** directly hash-matched against an independently obtained upstream 1.07.4 binary archive.
  - **Source-distribution materials (prepared, publication pending):** Debian-hosted Liberation Fonts 1.07.4 source archive `fonts-liberation_1.07.4.orig.tar.gz` (origin `https://deb.debian.org/debian/pool/main/f/fonts-liberation/fonts-liberation_1.07.4.orig.tar.gz`, SHA-256 `AD98B7498DC2992F7F0868F79B65CE4A720A3ACDB63AB3F1F1CB6881117A5406`) obtained and inspected; preserved unchanged at proposed app-external location `release-materials/sources/fonts-liberation_1.07.4.orig.tar.gz` (not under `src/` or `src/pdfjs/`). Archive inspection confirmed the four covered `LiberationSans` SFD sources, `License.txt`, `COPYING`, `AUTHORS`, `README`, `Makefile`, and referenced scripts/build inputs present; no missing referenced inputs for the covered fonts identified (build prerequisites/toolchain details remain environment-dependent). See `release-materials/sources/THIRD_PARTY_SOURCES.md` and `release-materials/sources/RELEASE_SOURCE_CHECKLIST.md`.
  - **Pending/unresolved:** actual publication of the source archive alongside installer downloads with equivalent access has not occurred; independently obtained upstream 1.07.4 binary archive hash correspondence was not established; reproducible-binary equivalence is not claimed and no build was attempted. Distribution/legal obligations require separate review.

## pdf-lib 1.17.1 (vendored minified bundle)

- Location: `src/pdf-lib.min.js`
- Bundled version: **1.17.1** (owner-confirmed / project provenance).
- Local file integrity/provenance:
  - Local SHA-256: `E407401E1D27C95AF336DE6C0583EC048B7DECF4B9C3D60F14DE0F7B5B0E4ECC`
  - Official npm `pdf-lib@1.17.1` `dist/pdf-lib.min.js` (integrity-verified tarball `https://registry.npmjs.org/pdf-lib/-/pdf-lib-1.17.1.tgz`, `integrity sha512-V/mpyJAoTsN4cnP31vc0wfNA1+p20evqqnap0KLoRUN0Yk/p3wN52DOEsL4oBFcLdb76hlpKPtzJIgo67j/XLw==`, `shasum 9e7dd21261a0c1fb17992580885b39e7d08f451f`) SHA-256: `0F9A5CAD07941F0826586C94E089D89B918C46E5C17CF2D5A3C6F666E3BC694F`
  - Comparison: **raw hashes differ**; files differ only by **16 CRLF-versus-LF line endings** (including trailing newline). After in-memory CRLF→LF normalization, all bytes match. No byte-matching local source map is present (`sourceMappingURL` comment present, `src/pdf-lib.min.js.map` absent).
  - Component/content attribution for bundled notices uses the integrity-verified reference package `dist/pdf-lib.min.js.map` (`sources`/`sourcesContent`) as evidence corresponding to content-equivalent bytes after documented normalization; this is **provisional for the exact local file** absent a byte-matching local artifact/map.
- Official pdf-lib license (MIT, pdf-lib itself):
  - Local copy: `src/licenses/pdf-lib/LICENSE.md`
  - Upstream source: Hopding/pdf-lib, tag `v1.17.1`, file `LICENSE.md`
  - URL: https://raw.githubusercontent.com/Hopding/pdf-lib/v1.17.1/LICENSE.md
- Bundled third-party notices (evidenced, local copy):
  - Local file: `src/licenses/pdf-lib/THIRD_PARTY_NOTICES.txt` (loaded and displayed by the app UI)
  - Evidence basis: reference source-map component paths/content, npm package metadata/tarballs, and upstream LICENSE files inspected in a temporary workspace (no package installs, no execution of downloaded JavaScript). Exact resolved bundled dependency versions are not evidenced from map/tarball alone in several cases; ranges and matching package records are noted in the notices file.
  - Components/notices included with evidence:
    - **tslib** (mapped `tslib.es6.js`, Microsoft Apache-2.0 header snapshot). Dependency range `^1.11.1` (`pdf-lib@1.17.1`); npm `tslib@1.11.1` (Apache-2.0, https://registry.npmjs.org/tslib/1.11.1) provides matching header/license texts. Exact bundled resolved version unresolved.
    - **@pdf-lib/standard-fonts** (mapped `es/utils.js`, `es/Font.js`, `es/Encoding.js`). Dependency range `^1.0.0`; npm `@pdf-lib/standard-fonts@1.0.0` (MIT, https://registry.npmjs.org/@pdf-lib/standard-fonts/1.0.0, https://github.com/Hopding/standard-fonts) is the only published version satisfying the range. Bundled metric/encoding data provenance inspected (Standard 14 PDF font metrics/encodings; README notes fork of `afm`/Christopher Brown MIT); no separate additional license file found in inspected package contents, but additional applicable notices for metric/encoding data cannot be ruled out without deeper provenance verification.
    - **base64-arraybuffer** (embedded snippet in mapped `@pdf-lib/standard-fonts/es/utils.js`, Niklas von Hertzen 2012 MIT, https://github.com/niklasvh/base64-arraybuffer). Exact embedded version unresolved.
    - **@pdf-lib/upng** (mapped `UPNG.js`). Dependency range `^1.0.1`; npm `@pdf-lib/upng@1.0.1` (MIT, https://registry.npmjs.org/@pdf-lib/upng/1.0.1, https://github.com/Hopding/upng).
    - **pako** (three mapped source groups with identical 16-file sets/content: top-level, nested under `@pdf-lib/standard-fonts`, nested under `@pdf-lib/upng`). Dependency ranges `pako ^1.0.11` (pdf-lib), `^1.0.6` (standard-fonts@1.0.0), `^1.0.10` (upng@1.0.1); npm `pako@1.0.11` is `(MIT AND Zlib)` (https://registry.npmjs.org/pako/1.0.11, https://github.com/nodeca/pako). Mapped zlib-derived source headers evidence Gailly/Adler and Puzrin/Tupitsin notices; consolidated entry preserves distinct MIT/zlib notices. Exact resolved bundled version(s) unresolved.
- Bundled header/notice excerpt observed in `src/pdf-lib.min.js` (text scan, beginning of file):
  - Embedded Microsoft Corporation Apache-2.0 header notice (separately displayed in the app UI and preserved).

## App UI behavior (dev-stage)

- The in-app "Third-party licenses" dialog loads and displays local license/notice files with `textContent` (no HTML rendering), including:
  - PDF.js allowlisted license files listed above.
  - `licenses/pdf-lib/LICENSE.md` (official MIT license text copy for pdf-lib 1.17.1).
  - Embedded Microsoft Corporation Apache-2.0 header notice from the pdf-lib bundle (separately shown).
  - `licenses/pdf-lib/THIRD_PARTY_NOTICES.txt` (evidenced bundled third-party component notices/texts as recorded above).
- This UI is for development-stage review and does not by itself constitute a complete third-party notice package for release.