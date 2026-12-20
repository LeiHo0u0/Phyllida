# AGENTS.md

This directory is the Rust shell of the app. Project-wide commands, architecture, PDF.js constraints, i18n, and conventions live in the repository root: `../../AGENTS.md`.

Rust-specific notes:

- `src/lib.rs` registers the only custom command, `pick_screen_color`; `native_color_picker.rs` is Win32-only.
- New commands/plugins need registration in `lib.rs` and a permission in `capabilities/default.json`.
- Do not edit generated `target/` or `gen/` content.
