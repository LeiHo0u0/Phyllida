# Third-party source materials (Liberation Sans fonts)

This document records proposed/collected source-distribution materials for bundled third-party components where applicable. It is for traceability and release preparation, **not** a statement of completed publication or full legal compliance.

## Covered components

| Covered bundled filenames (vendored in `src/pdfjs/web/standard_fonts/`) | Version (evidenced) | License |
|---|---|---|
| `LiberationSans-Regular.ttf`, `LiberationSans-Bold.ttf`, `LiberationSans-Italic.ttf`, `LiberationSans-BoldItalic.ttf` | Liberation Sans **1.07.4** (evidenced by embedded font name-table `Version 1.07.4` and consistent metadata) | GNU General Public License v2 **with the Liberation font exception** (as provided in `src/pdfjs/web/standard_fonts/LICENSE_LIBERATION`, corresponding to upstream 1.07.4 `License.txt` + `COPYING`) |

## Source archive (proposed release material; preserved unchanged)

- Archive filename: `fonts-liberation_1.07.4.orig.tar.gz`
- Proposed repository/release-materials location (app-external): `release-materials/sources/fonts-liberation_1.07.4.orig.tar.gz` (not under `src/` or `src/pdfjs/`; large binary archive not committed automatically)
- Origin URL (obtained): `https://deb.debian.org/debian/pool/main/f/fonts-liberation/fonts-liberation_1.07.4.orig.tar.gz`
- SHA-256: `AD98B7498DC2992F7F0868F79B65CE4A720A3ACDB63AB3F1F1CB6881117A5406`
- Size: 2,937,949 bytes

## Local-to-PDF.js file identity evidence

Local vendored font files were verified **byte-identical (SHA-256 and byte length)** to the corresponding files in **PDF.js 6.5.438** (release dist asset `pdfjs-6.5.438-dist.zip` and `v6.5.438` source/tag snapshot, `web/standard_fonts/`):

| File | Byte length | SHA-256 |
|---|---:|---|
| `LiberationSans-Regular.ttf` | 139,512 | `F8ACE1F892B2BD9DC1792BA7F097FA7588F84FED48321480E04DE5390828221F` |
| `LiberationSans-Bold.ttf` | 137,052 | `361C61B82D575C5C35FD9157FDA8B0194BCFCD0D88EA8521A4FB5DD53D33DDDC` |
| `LiberationSans-Italic.ttf` | 162,036 | `832B4406DBEF23628800D3AAAD21048534AC84D7E3AD955BE83B8172ED8EF512` |
| `LiberationSans-BoldItalic.ttf` | 135,124 | `A224075AC17495AD0A3AF3BC0A419AC0704A8B3FD1095456201FB9B095FC281D` |
| `LICENSE_LIBERATION` (local/PDF.js 6.5.438) | 22,154 | `D2C4D5B3E115A519CB58EB691AA64538397E2611F9EBE801392CF9667997E7DC` |

**Correction:** local fonts were matched against **PDF.js 6.5.438** counterparts. They were **not** directly hash-matched against an independently obtained upstream 1.07.4 binary archive (such a binary archive was not obtained in a verifiable form during investigation).

## Source correspondence evidence and archive inspection

- Mozilla PDF.js PR #21750 (https://github.com/mozilla/pdf.js/pull/21750) identifies the bundled `LiberationSans-*.ttf` files as unmodified upstream release of Liberation Sans 1.07.4 (lead/supporting evidence; not by itself a local binary-hash proof against an upstream binary tarball).
- Embedded font metadata reports `Version 1.07.4` and Liberation Fonts license information consistent with 1.07.4.
- The inspected source archive (`liberation-fonts-1.07.4/`) contains:
  - All four covered SFD sources: `src/LiberationSans-Regular.sfd`, `src/LiberationSans-Bold.sfd`, `src/LiberationSans-Italic.sfd`, `src/LiberationSans-BoldItalic.sfd` (also includes other family sources).
  - License/notice files: `License.txt`, `COPYING`.
  - Documentation/metadata: `AUTHORS`, `README`, `ChangeLog`, `TODO`.
  - Build materials: `Makefile`, `scripts/fontexport.pe`, `scripts/sfd2ttf.pe`, `scripts/ttf2sfd.pe`.
- `LICENSE_LIBERATION` shipped with vendored/PDF.js 6.5.438 fonts corresponds in substantive text to upstream `License.txt` combined with `COPYING` (GPLv2 text), as inspected.
- Build prerequisites/inputs (from archive): `README`/`Makefile` indicate FontForge (`fontforge`) for TTF export/build; `fontlint` optional for checks; `mkeot`/`ttf2eot` optional for EOT targets (not required for TTF). No missing referenced scripts or SFD inputs for the four covered fonts were identified. Exact toolchain/version environment for upstream 1.07.4 binary generation is not specified in the archive.

## Remaining limitations / unresolved questions

- **No independently obtained upstream 1.07.4 binary TTF archive was hash-matched** against local/PDF.js fonts (binary archive unavailable/unverified in investigation); binary correspondence beyond name metadata, PDF.js identity, and PR/source-archive evidence remains not directly proven by upstream-binary hashes.
- **Reproducible-binary equivalence is not claimed:** building from SFD sources may produce different TTF bytes depending on FontForge/toolchain/environment; no build was attempted and tools were not installed.
- **Actual publication pending:** placing the source archive alongside installer downloads with equivalent access has not occurred as part of this preparation.
- Legal/compliance conclusions (including GPLv2/exception obligations and applicability to distribution form) require separate review.

## Planned same-release source availability (intent; not yet executed)

For releases distributing the covered fonts, the plan is to make the corresponding source archive (`fonts-liberation_1.07.4.orig.tar.gz`, unchanged, SHA-256 above) available alongside installer downloads with access equivalent to the binaries (see `release-materials/sources/RELEASE_SOURCE_CHECKLIST.md`). This is a planned action only; publication must be verified at release time. No three-year written source offer is created by this document.