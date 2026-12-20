#!/usr/bin/env bash
# Optional Linux cross-packaging for an unsigned gnullvm Tauri application.
set -euo pipefail
umask 022
root=$(cd "$(dirname "$0")/../.." && pwd)
release=$(realpath "${1:-$root/src-tauri/target/x86_64-pc-windows-gnullvm/release}")
out=$(realpath -m "${2:-$release/bundle/msi/ASTRAL-Launcher-0.2.0-x64.msi}")
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir -p "$(dirname "$out")"
cp "$root/packaging/windows/astral.wxs" "$work"
cp "$root/src-tauri/icons/icon.ico" "$work/astral.ico"
cp "$release/WebView2Loader.dll" "$work"
cd "$work"
# Replicate Tauri Bundler's platform marker on the staged copy only.
python3 - "$release/astral.exe" "$root/package.json" <<'PY'
import json, sys, xml.etree.ElementTree as ET
from pathlib import Path
product = ET.parse('astral.wxs').getroot()[0]
if product.attrib['Version'] != json.loads(Path(sys.argv[2]).read_text())['version']:
    sys.exit('MSI version must match package.json')
exe = Path(sys.argv[1]).read_bytes()
before, after = b'__TAURI_BUNDLE_TYPE_VAR_UNK', b'__TAURI_BUNDLE_TYPE_VAR_MSI'
if exe.count(before) != 1 or not exe.startswith(b'MZ'):
    sys.exit('Expected an unsigned Tauri Windows binary with an unpatched bundle type')
Path('astral.exe').write_bytes(exe.replace(before, after))
PY
wixl -a x64 -o astral.msi astral.wxs
install -m644 astral.msi "$out"
printf '%s\n' "$out"
