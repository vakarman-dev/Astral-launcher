#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 022
command -v cargo >/dev/null || { echo "Rust stable is required. See README.md" >&2; exit 1; }
pkg-config --exists webkit2gtk-4.1 gtk+-3.0 || { echo "Install the GTK and WebKitGTK development packages listed in README.md" >&2; exit 1; }
npm ci
npm test
npm run build
cargo test --locked --manifest-path src-tauri/Cargo.toml --release
npm run tauri build -- "$@"
