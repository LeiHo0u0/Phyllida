# Release Checklist

**Status:** current release-tracking checklist (readable UTF-8) for **Phyllida v0.2.0**. This document **supersedes `STEP7_CHECKLIST.md` for current release work** because `STEP7_CHECKLIST.md` has encoding-damaged/unreadable content in the stored file. `STEP7_CHECKLIST.md` is retained unchanged for historical reference; **this document does not reconstruct or infer its historical wording, checkbox totals, or individual item statuses**.

v0.1.0 (Offline PDF Reader) staging/test records are preserved below as **historical evidence only**. They do **not** count as v0.2.0 verification.

Project root (this workspace): `C:\pdf-reader-creation`.
Git repository (owner-stated/observed): `https://github.com/LeiHo0u0/Phyllida`, branch `main`, commits `8e6b59f199eb401b2c4c6c3d23bbf7f12a366239` (Release 0.2.0) and `6b3eee5d23eecaeb7f9d66abd967112a34a83b65` (Update changelog for 0.2.0) pushed on 2026-12-29.

## A. Completed preparation and recorded evidence (still relevant)

Based on existing investigation/change records and files in this workspace (not a claim of complete legal compliance):

- **pdf-lib notices integration:** pdf-lib 1.17.1 MIT license text and evidenced bundled third-party notices integrated for local display/documentation (see `src/licenses/pdf-lib/LICENSE.md`, `src/licenses/pdf-lib/THIRD_PARTY_NOTICES.txt`, `THIRD_PARTY_NOTICES.md`).
- **pdf-lib bundle provenance:** local `src/pdf-lib.min.js` matches the integrity-verified official npm `pdf-lib@1.17.1` `dist/pdf-lib.min.js` artifact **after CRLF-to-LF normalization only**; raw file hashes differ (comparison details recorded in `THIRD_PARTY_NOTICES.md`).
- **Liberation fonts (metadata/identity):** Liberation font metadata identifies version **1.07.4**. Local Liberation TTF files match **PDF.js 6.5.438** counterparts (file identity evidence recorded in `THIRD_PARTY_NOTICES.md` and `release-materials/sources/THIRD_PARTY_SOURCES.md`).
- **Liberation source materials prepared:** Liberation 1.07.4 source archive and source documentation are prepared locally (see `release-materials/sources/fonts-liberation_1.07.4.orig.tar.gz`, `release-materials/sources/THIRD_PARTY_SOURCES.md`, `release-materials/sources/RELEASE_SOURCE_CHECKLIST.md`). Preparation/publication checklists do not by themselves establish publication or legal compliance.
- **Documentation groundwork:** README/CHANGELOG/release-source materials updated for v0.2.0, committed, and pushed to GitHub (not a claim of publication or legal compliance).

## B. Current v0.2.0 release-candidate verification (pending)

- **Local build outputs observed (user-provided hash/size/timestamp output, 2026-12-29/30; staged, not release-verified):**
  - C:\pdf-reader-creation\src-tauri\target\release\bundle\nsis\Phyllida_0.2.0_x64-setup.exe (7,946,977 bytes, LastWriteTime 2026-12-30 00:06:04, SHA-256 18C6211C5E4C60C7E31C8F36B83AE6469448F813ACC5858A79F751FE2B715A50) -- **selected for v0.2.0 release (NSIS only)**. Copied into 
elease-staging\Phyllida_0.2.0_release-candidate\ and SHA256SUMS.txt regenerated on 2026-12-30.
  - C:\pdf-reader-creation\src-tauri\target\release\bundle\msi\Phyllida_0.2.0_x64_en-US.msi (9,043,968 bytes, LastWriteTime 2026-12-29 22:51:31, SHA-256 3509CC88E189C30B709B403F106FCD4D7BD3B3F9F172F9FFF2BC7CCF1CBCF06C) -- built locally, but **not included in the v0.2.0 release**.
  - Local build output also observed earlier: C:\pdf-reader-creation\src-tauri\target\release\phyllida.exe (no hash/size recorded here).
  - **Artifact-to-commit linkage:** as of 2026-12-29, git status showed only README.md and RELEASE_CHECKLIST.md modified (docs); no uncommitted changes were observed in src/, src-tauri/, package.json, or package-lock.json relative to 6b3eee5d23eecaeb7f9d66abd967112a34a83b65. The newest staged NSIS installer is a later local rebuild (2026-12-30 00:06:04); build-time working tree was not independently recorded, so linkage is **not fully proven**. If exact correspondence is required, rebuild from a clean git state at the intended release commit and re-record hashes.

- **Pending/current verification actions (record evidence when performed):**
  - [x] Select the exact v0.2.0 release candidate artifact(s): **NSIS only** (Phyllida_0.2.0_x64-setup.exe). MSI build exists locally but is not included in this release. Filename/size/SHA-256/build time recorded above (user-provided output, 2026-12-29).
  - [X] Complete a successful release build for the intended v0.2.0 release candidate and record build evidence for that exact artifact (do not treat older outputs as proof).
  - [ ] Run offline installer test for the selected v0.2.0 candidate and record tester, date/time, artifact identity, and pass/fail scope.
  - [ ] Verify core flows against the exact packaged build: open/view/navigate/search/print PDF, relevant editing workflows, save/reopen, undo/redo where applicable, settings/sidebar/layout, all UI languages (`yue-Hant`/`zh-Hant`/`en`), keyboard/dialog behavior, and offline third-party license/notice readability.
  - [ ] Verify v0.2.0-specific changes against the exact packaged build: Home page (open/create/favorites/recent/tutorial), multi-window sync/save-conflict/return-home behavior, quick-flip + multi-window scroll mode, main/subwindow titles, creator GitHub button (default browser open), and startup without default demo PDF flash.
  - [ ] Verify upgrade impact note: app identifier changed (`com.offlinepdf.reader` -> `com.phyllida.reader`); confirm whether local settings/favorites carry over from v0.1.0 on Windows and document result.
  - [ ] Review `src-tauri/tauri.conf.json` / capabilities, icons, bundle targets, and version consistency (`package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`) for the v0.2.0 release candidate.
  - [ ] Confirm release assets to publish include: installer(s), `fonts-liberation_1.07.4.orig.tar.gz`, `THIRD_PARTY_SOURCES.md`, `TERMS_OF_USE.md`, and `SHA256SUMS.txt` (covering all release assets).

## C. GitHub publication and post-publication checks (v0.2.0, pending)

- [x] Stage the selected v0.2.0 NSIS installer locally for release-candidate preparation (`release-staging\Phyllida_0.2.0_release-candidate\`; v0.1.0 staging folders not overwritten).
- [ ] Stage Liberation source archive, source information/documentation, `TERMS_OF_USE.md`, and checksums together locally with the staged v0.2.0 release assets.
- [x] Generate and verify `SHA256SUMS.txt` for staged v0.2.0 assets locally (covers NSIS installer, `fonts-liberation_1.07.4.orig.tar.gz`, `THIRD_PARTY_SOURCES.md`, `TERMS_OF_USE.md`; regenerated 2026-12-30 after updating staged NSIS exe).
- [ ] Prepare release notes describing included materials, known limitations, v0.1.0->v0.2.0 changes, and relevant provenance/source-availability information.
- [ ] Create git tag `v0.2.0` pointing to the intended release commit on `main` (after the release candidate is verified).
- [ ] Upload assets to a draft GitHub release, review the draft, then publish only when ready (no publication claimed until completed).
- [ ] After publication, verify public download access and that downloaded files match recorded hashes (post-publication hash verification pending).
- [ ] After publication, verify every README download link opens the intended asset/release page and that filenames match the uploaded assets.
- [ ] Confirm source-publication/access arrangements match the stated intent (e.g. equivalent access alongside installers where applicable) and retain evidence.

## D. Decisions and unresolved review items

Owner/legal/release decisions and items requiring confirmation (not all are automatic release blockers; assess per release context):

- [x] **First-party usage terms (owner approval and preparation complete, historical):** owner-approved first-party usage terms prepared in `TERMS_OF_USE.md` (approval received 2026-11-16), covering free personal and company/internal business use, sharing official download links, approved external redistribution/modification/resale-paid-sublicensing restrictions, approved internal deployment of unmodified copies within the same organization, and the approved warranty/liability wording. No open-source license selected for first-party code. **`TERMS_OF_USE.md` is present in the GitHub repo; include it in the v0.2.0 release assets and checksum manifest. Legal review/publication remain pending as applicable.** Third-party component licenses/notices/source obligations remain separate and unchanged.
- [ ] **v0.2.0 artifact linkage/offline test confirmation:** no v0.2.0 artifact-linked offline test record is confirmed in this checklist. Record exact artifact identity and test evidence before claiming tested.
- [ ] **Unresolved third-party/provenance review questions (keep visible):** exact resolved versions/provenance details for some bundled pdf-lib components may remain unresolved per recorded evidence; deeper provenance review for certain font/metrics data may still be needed; Liberation upstream binary-archive hash correspondence and reproducible-binary equivalence are not established. These require review proportional to distribution needs; do not declare full legal compliance.
- [ ] **CSP and other hardening/review items:** evaluate and address any deferred security/configuration or manual verification items as appropriate for the release.

## E. Documentation review checklist (pre-release)

- **Paths and commands:** current project-root paths, concrete examples, and command context are correct for the stated shell/environment.
- **Publication wording:** release/download text is conditional unless a specific release is actually published and evidenced.
- **Locale parity (factual):** app-owned explanatory strings match in meaning across `en`, `zh-Hant`, and `yue-Hant` (do not alter original third-party license texts).
- **Readable encoding:** first-party docs are readable in UTF-8; do not "repair" by re-saving corrupted text without verified source.
- **Versions:** `package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, and release notes/changelog are consistent or intentionally marked (e.g. TBD).
- **Test-evidence scope:** record what was tested, by whom/when if known, and the exact artifact/build when identified; do not infer success from old builds or static checks.
- **Source-publication state:** distinguish prepared local source materials from actually published source availability and access.

## F. Historical limitations

- **`STEP7_CHECKLIST.md` (historical):** retained unchanged but contains encoding-damaged/unreadable stored content; a byte-for-byte backup exists at `release-materials/doc-audit-backups/STEP7_CHECKLIST.md.before-phase2.bak`. Historical checkbox totals and individual statuses were **not** reconstructed or transferred into this document.
- **Evidence boundaries:** this checklist records preparation and pending actions based on available evidence and owner confirmation as stated above. Static checks, old build outputs, or local staging do not by themselves prove current packaged/runtime success or public publication. External publication/URL availability is unverified unless explicitly evidenced. Full legal compliance is not claimed.

## G. Historical record (v0.1.0, preserved; not v0.2.0 evidence)

### G1. v0.1.0 release-candidate verification (historical)

- **Owner-reported test evidence (preserved):** the project owner confirmed **packaged/offline testing passed**.
  - **Scope/limits of this record (historical):** that earlier test confirmation did not identify a specific installer filename, hash, build timestamp, or artifact linkage. No date, filename, hash, or artifact linkage is invented for that earlier confirmation. This is **not** rewritten as "not tested".
- **Owner-reported offline installer test (selected/staged candidate):** **Owner-reported offline installer test passed.**
  - **Artifact:** `Offline PDF Reader_0.1.0_x64-setup.exe` (SHA-256: `E53F5606DFD17F7EDC57069540A066474FBCD523BB304EF3D80C089C4B75ECBD`), currently selected and staged as the NSIS release candidate.
  - **Confirmation received:** 2026-11-16. **Actual test execution time was not supplied.** Confirmation context: "offline test for installer success, newest version".
  - **Scope/limits:** this resolves the pending owner-confirmation item for offline testing of this selected candidate as recorded. It is **not** expanded into a full feature-by-feature acceptance pass and does not by itself confirm all separately required checks. Publication, public source availability, first-party licensing, and legal review remain incomplete/pending as applicable.
- **Verified local staging facts (not publication):**
  - Selected sole release candidate for this staging pass: NSIS EXE `Offline PDF Reader_0.1.0_x64-setup.exe` (MSI not included).
  - Staged installer SHA-256 verified before staging changes and remains unchanged: `E53F5606DFD17F7EDC57069540A066474FBCD523BB304EF3D80C089C4B75ECBD` (8,079,786 bytes; source `C:\PDF-READER-CREATION\src-tauri\target\release\bundle\nsis\Offline PDF Reader_0.1.0_x64-setup.exe`).
  - Staging directory (existing `release-staging\Offline-PDF-Reader_0.1.0_liberation-source-staging` not overwritten): `C:\PDF-READER-CREATION\release-staging\Offline-PDF-Reader_0.1.0_nsis-x64_release-candidate\`
  - Staged release assets (copies/contents verified): `Offline PDF Reader_0.1.0_x64-setup.exe` (8,079,786 bytes, SHA-256 `E53F5606DFD17F7EDC57069540A066474FBCD523BB304EF3D80C089C4B75ECBD`, unchanged), unchanged `fonts-liberation_1.07.4.orig.tar.gz` (2,937,949 bytes, SHA-256 `AD98B7498DC2992F7F0868F79B65CE4A720A3ACDB63AB3F1F1CB6881117A5406`), `THIRD_PARTY_SOURCES.md` (2,899 bytes, SHA-256 `BF5FEB02D5E8BD695C0DEC0BC5FB718661B0FD68B4FC1B70AE39DE54F0685F35`, unchanged), and approved `TERMS_OF_USE.md` (2,738 bytes, SHA-256 `4C2AB77973A393256A8BA84D25E82BD59735222A88B7836FC46FCD6456BFA0CB`, copied byte-for-byte from project root). `SHA256SUMS.txt` regenerated from final staged files (382 bytes, SHA-256 `8583FC7A03D50938AE976787529584C542015CC06345567341BF339DC2BCABC5`) and covers exactly these four release assets (not itself); every manifest entry verified against its staged file.
  - Owner-reported offline installer test pass for this selected/staged candidate is preserved (see above). Publication not performed.

### G2. v0.1.0 GitHub publication and post-publication checks (historical record)

- [x] Stage the selected installer artifact locally for release-candidate preparation (see G1; not a claim of publication or acceptance).
- [x] Stage the Liberation source archive, source information/documentation, approved usage terms, and checksums together locally with the staged release assets (see G1; publication pending).
- [x] Generate and verify `SHA256SUMS.txt` for staged assets locally (covers exactly four release assets, not itself; verified against final staged files as recorded in G1). Publication upload, public download/source access, and post-publication hash verification remain pending.
- [ ] Prepare release notes describing included materials, known limitations, and relevant provenance/source-availability information.
- [ ] Upload assets to a draft GitHub release, review the draft, then publish only when ready (no publication claimed until completed).
- [ ] After publication, verify public download access and that downloaded files match recorded hashes (post-publication hash verification pending).
- [ ] Confirm source-publication/access arrangements match the stated intent (e.g. equivalent access alongside installers where applicable) and retain evidence.

### G3. v0.1.0 artifact-linkage note (historical)

- [x] **Artifact linkage/offline test confirmation (selected candidate):** owner-reported offline installer test passed for staged NSIS `Offline PDF Reader_0.1.0_x64-setup.exe` (SHA-256 `E53F5606DFD17F7EDC57069540A066474FBCD523BB304EF3D80C089C4B75ECBD`), confirmation received 2026-11-16 (actual test execution time not supplied). Historical note preserved: an earlier test confirmation did not identify an artifact. This is not a full feature-by-feature acceptance pass.
