# Release Checklist

**Status:** current release-tracking checklist (readable UTF-8). This document **supersedes `STEP7_CHECKLIST.md` for current release work** because `STEP7_CHECKLIST.md` has encoding-damaged/unreadable content in the stored file. `STEP7_CHECKLIST.md` is retained unchanged for historical reference; **this document does not reconstruct or infer its historical wording, checkbox totals, or individual item statuses**.

Project root (this audit): `C:\PDF-READER-CREATION`. No Git repository status/root is claimed as verified by this document.

## A. Completed preparation and recorded evidence

Based on existing investigation/change records and files in this workspace (not a claim of complete legal compliance):

- **pdf-lib notices integration:** pdf-lib 1.17.1 MIT license text and evidenced bundled third-party notices integrated for local display/documentation (see `src/licenses/pdf-lib/LICENSE.md`, `src/licenses/pdf-lib/THIRD_PARTY_NOTICES.txt`, `THIRD_PARTY_NOTICES.md`).
- **pdf-lib bundle provenance:** local `src/pdf-lib.min.js` matches the integrity-verified official npm `pdf-lib@1.17.1` `dist/pdf-lib.min.js` artifact **after CRLF-to-LF normalization only**; raw file hashes differ (comparison details recorded in `THIRD_PARTY_NOTICES.md`).
- **Liberation fonts (metadata/identity):** Liberation font metadata identifies version **1.07.4**. Local Liberation TTF files match **PDF.js 6.5.438** counterparts (file identity evidence recorded in `THIRD_PARTY_NOTICES.md` and `release-materials/sources/THIRD_PARTY_SOURCES.md`).
- **Liberation source materials prepared:** Liberation 1.07.4 source archive and source documentation are prepared locally (see `release-materials/sources/fonts-liberation_1.07.4.orig.tar.gz`, `release-materials/sources/THIRD_PARTY_SOURCES.md`, `release-materials/sources/RELEASE_SOURCE_CHECKLIST.md`). Preparation/publication checklists do not by themselves establish publication or legal compliance.
- **Documentation groundwork:** README and release/source materials updated in prior work to reflect evidence-based provenance statements and conditional publication wording where applicable.

## B. Current release-candidate verification

- **Owner-reported test evidence (preserved):** the project owner confirmed **packaged/offline testing passed**.
  - **Scope/limits of this record (historical):** that earlier test confirmation did not identify a specific installer filename, hash, build timestamp, or artifact linkage. No date, filename, hash, or artifact linkage is invented for that earlier confirmation. This is **not** rewritten as “not tested”.
- **Owner-reported offline installer test (selected/staged candidate):** **Owner-reported offline installer test passed.**
  - **Artifact:** `Offline PDF Reader_0.1.0_x64-setup.exe` (SHA-256: `E53F5606DFD17F7EDC57069540A066474FBCD523BB304EF3D80C089C4B75ECBD`), currently selected and staged as the NSIS release candidate.
  - **Confirmation received:** 2026-11-16. **Actual test execution time was not supplied.** Confirmation context: “offline test for installer success, newest version”.
  - **Scope/limits:** this resolves the pending owner-confirmation item for offline testing of this selected candidate as recorded. It is **not** expanded into a full feature-by-feature acceptance pass and does not by itself confirm all separately required checks. Publication, public source availability, first-party licensing, and legal review remain incomplete/pending as applicable.
- **Verified local staging facts (not publication):**
  - Selected sole release candidate for this staging pass: NSIS EXE `Offline PDF Reader_0.1.0_x64-setup.exe` (MSI not included).
  - Staged installer SHA-256 verified before staging changes and remains unchanged: `E53F5606DFD17F7EDC57069540A066474FBCD523BB304EF3D80C089C4B75ECBD` (8,079,786 bytes; source `C:\PDF-READER-CREATION\src-tauri\target\release\bundle\nsis\Offline PDF Reader_0.1.0_x64-setup.exe`).
  - Staging directory (existing `release-staging\Offline-PDF-Reader_0.1.0_liberation-source-staging` not overwritten): `C:\PDF-READER-CREATION\release-staging\Offline-PDF-Reader_0.1.0_nsis-x64_release-candidate\`
  - Staged release assets (copies/contents verified): `Offline PDF Reader_0.1.0_x64-setup.exe` (8,079,786 bytes, SHA-256 `E53F5606DFD17F7EDC57069540A066474FBCD523BB304EF3D80C089C4B75ECBD`, unchanged), unchanged `fonts-liberation_1.07.4.orig.tar.gz` (2,937,949 bytes, SHA-256 `AD98B7498DC2992F7F0868F79B65CE4A720A3ACDB63AB3F1F1CB6881117A5406`), `THIRD_PARTY_SOURCES.md` (2,899 bytes, SHA-256 `BF5FEB02D5E8BD695C0DEC0BC5FB718661B0FD68B4FC1B70AE39DE54F0685F35`, unchanged), and approved `TERMS_OF_USE.md` (2,738 bytes, SHA-256 `4C2AB77973A393256A8BA84D25E82BD59735222A88B7836FC46FCD6456BFA0CB`, copied byte-for-byte from project root). `SHA256SUMS.txt` regenerated from final staged files (382 bytes, SHA-256 `8583FC7A03D50938AE976787529584C542015CC06345567341BF339DC2BCABC5`) and covers exactly these four release assets (not itself); every manifest entry verified against its staged file.
  - Owner-reported offline installer test pass for this selected/staged candidate is preserved (see above). Publication not performed.
- **Pending/current verification actions (unless stronger evidence is available and recorded):**
  - [x] Owner confirmation for offline testing of this selected/staged candidate recorded (2026-11-16; actual test execution time not supplied; not a full feature-by-feature acceptance pass).
  - [x] Record the actual SHA-256 of the selected/staged publication artifact(s) (recorded above; no publication claim).
  - [ ] Complete a successful release build for the intended release candidate when applicable and record build evidence for that exact artifact (do not treat older outputs as proof).
  - [ ] Verify separately required checks not covered by the owner confirmation as applicable (e.g. specific editing/save/reopen flows, undo/redo, settings/sidebar/layout, all UI languages, keyboard/dialog behavior, offline third-party license/notice readability, default-document restrictions) and record results against the exact artifact when performed.
  - [ ] Review `src-tauri/tauri.conf.json` / capabilities, icons, bundle targets, and version consistency (`package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`) for the release candidate.

## C. GitHub publication and post-publication checks

Pending until performed and evidenced:

- [x] Stage the selected installer artifact locally for release-candidate preparation (see section B: `release-staging\Offline-PDF-Reader_0.1.0_nsis-x64_release-candidate\`; not a claim of publication or acceptance).
- [x] Stage the Liberation source archive, source information/documentation, approved usage terms, and checksums together locally with the staged release assets (see section B; publication pending).
- [x] Generate and verify `SHA256SUMS.txt` for staged assets locally (covers exactly four release assets, not itself; verified against final staged files as recorded in section B). Publication upload, public download/source access, and post-publication hash verification remain pending.
- [ ] Prepare release notes describing included materials, known limitations, and relevant provenance/source-availability information.
- [ ] Upload assets to a draft GitHub release, review the draft, then publish only when ready (no publication claimed until completed).
- [ ] After publication, verify public download access and that downloaded files match recorded hashes (post-publication hash verification pending).
- [ ] Confirm source-publication/access arrangements match the stated intent (e.g. equivalent access alongside installers where applicable) and retain evidence.

## D. Decisions and unresolved review items

Owner/legal/release decisions and items requiring confirmation (not all are automatic release blockers; assess per release context):

- [x] **First-party usage terms (owner approval and preparation complete):** owner-approved first-party usage terms prepared in `TERMS_OF_USE.md` (approval received 2026-11-16), covering free personal and company/internal business use, sharing official download links, approved external redistribution/modification/resale-paid-sublicensing restrictions, approved internal deployment of unmodified copies within the same organization, and the approved warranty/liability wording. No open-source license selected for first-party code. **Release inclusion/public access of the terms remains pending; legal review and publication are not complete.** Third-party component licenses/notices/source obligations remain separate and unchanged.
- [x] **Artifact linkage/offline test confirmation (selected candidate):** owner-reported offline installer test passed for staged NSIS `Offline PDF Reader_0.1.0_x64-setup.exe` (SHA-256 `E53F5606DFD17F7EDC57069540A066474FBCD523BB304EF3D80C089C4B75ECBD`), confirmation received 2026-11-16 (actual test execution time not supplied). Historical note preserved: an earlier test confirmation did not identify an artifact. This is not a full feature-by-feature acceptance pass.
- [ ] **Unresolved third-party/provenance review questions (keep visible):** exact resolved versions/provenance details for some bundled pdf-lib components may remain unresolved per recorded evidence; deeper provenance review for certain font/metrics data may still be needed; Liberation upstream binary-archive hash correspondence and reproducible-binary equivalence are not established. These require review proportional to distribution needs; do not declare full legal compliance.
- [ ] **CSP and other hardening/review items:** evaluate and address any deferred security/configuration or manual verification items as appropriate for the release.

## E. Historical limitations

- **`STEP7_CHECKLIST.md` (historical):** retained unchanged but contains encoding-damaged/unreadable stored content; a byte-for-byte backup exists at `release-materials/doc-audit-backups/STEP7_CHECKLIST.md.before-phase2.bak`. Historical checkbox totals and individual statuses were **not** reconstructed or transferred into this document.
- **Evidence boundaries:** this checklist records preparation and pending actions based on available evidence and owner confirmation as stated above. Static checks, old build outputs, or local staging do not by themselves prove current packaged/runtime success or public publication. External publication/URL availability is unverified unless explicitly evidenced. Full legal compliance is not claimed.
