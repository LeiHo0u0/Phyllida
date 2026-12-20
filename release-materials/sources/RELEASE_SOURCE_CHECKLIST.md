# Release checklist: Liberation Sans 1.07.4 source archive publication

**Status:** preparation/checklist only — **publication has not occurred**. Complete and verify items during an actual release. Do not claim compliance from this checklist alone.

## Scope

- Covered fonts (bundled): `LiberationSans-Regular.ttf`, `LiberationSans-Bold.ttf`, `LiberationSans-Italic.ttf`, `LiberationSans-BoldItalic.ttf` (Liberation Sans 1.07.4, GPLv2 with Liberation font exception).
- Source archive to publish (unchanged): `fonts-liberation_1.07.4.orig.tar.gz`
  - Origin: `https://deb.debian.org/debian/pool/main/f/fonts-liberation/fonts-liberation_1.07.4.orig.tar.gz`
  - SHA-256: `AD98B7498DC2992F7F0868F79B65CE4A720A3ACDB63AB3F1F1CB6881117A5406`
  - Local preserved copy (app-external, proposed): `release-materials/sources/fonts-liberation_1.07.4.orig.tar.gz`

## Pre-publish checks

- [ ] Confirm the exact binary artifacts being released (installer(s)/packages) still include the same covered font files (or document any change and reassess source correspondence/obligations).
- [ ] Verify `LICENSE_LIBERATION` remains present and unmodified in the shipped font location (`src/pdfjs/web/standard_fonts/LICENSE_LIBERATION` in source; corresponding path in packaged app).
- [ ] Verify source archive file integrity before upload/publish: SHA-256 matches `AD98B7498DC2992F7F0868F79B65CE4A720A3ACDB63AB3F1F1CB6881117A5406`.
- [ ] Confirm archive is published **unchanged** (same filename/content preferred; if renamed or re-packaged, document exact transformation and preserve verifiable hashes).
- [ ] Ensure `THIRD_PARTY_SOURCES.md` / release notes accurately describe version, origin, hash, evidence, and limitations (no claim of direct upstream-binary hash match; no claim of reproducible-binary equivalence).

## Publication (alongside installer downloads, equivalent access)

- [ ] Publish/upload the source archive on the **same release page/location** as the installer download(s) for that release (or an immediately adjacent, clearly linked location presented together with binaries).
- [ ] Provide **equivalent access**: users obtaining binaries from the release location can obtain the corresponding source archive without undue barriers relative to binary access (same page/visibility, no separate restricted channel required solely for source).
- [ ] Label the source archive clearly (component, version, filename/SHA-256) so it is identifiable as corresponding source material for the covered fonts in that release.
- [ ] Confirm download links resolve and the downloaded archive hash matches the recorded SHA-256.

## Post-publish verification (record evidence)

- [ ] Record release version/tag, publication date, and canonical URLs for installer(s) and source archive.
- [ ] Record verified SHA-256 of the published source archive and confirmation of equivalent access placement.
- [ ] Retain evidence/screenshots or URL snapshots as appropriate for internal records.

## Explicit non-claims / boundaries

- This checklist does **not** create a three-year written source offer.
- Completion of these steps does **not** by itself constitute a determination of full legal compliance for all distribution scenarios (including applicability of GPLv2 terms or `License.txt` exception conditions); obtain legal/release review as needed.
- Do not publish claims of reproducible-binary equivalence or of direct hash match to an independently obtained upstream 1.07.4 binary archive unless separately evidenced.