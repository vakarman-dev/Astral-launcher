#!/usr/bin/env bash
# Debian x86-64 fallback for a linuxdeploy AppDir after the GTK plugin ran.
# Pass the staged AppDir, the absolute path to the release binary, and an
# output path. Use only a newly staged directory from this application.
set -euo pipefail
umask 022
appdir=$(realpath "${1:?AppDir required}")
binary=$(realpath "${2:?release binary required}")
output=$(realpath -m "${3:?output path required}")
webkit="${WEBKIT_LIBDIR:-/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1}"
[[ -e "$appdir/ASTRAL Launcher.desktop" && -f "$appdir/usr/lib/libwebkit2gtk-4.1.so.0" && -x "$webkit/WebKitWebProcess" ]]
[[ -f "$appdir/apprun-hooks/linuxdeploy-plugin-gtk.sh" ]]
install -Dm755 "$(dirname "$0")/AppRun" "$appdir/AppRun"
install -Dm755 "$binary" "$appdir/usr/bin/astral"
# Set the same marker Tauri would write for an AppImage. Only touch the
# disposable staged copy. The original release executable is unmodified.
python3 - "$appdir/usr/bin/astral" <<'MARKER'
from pathlib import Path
import sys
binary = Path(sys.argv[1])
data = binary.read_bytes()
before = b'__TAURI_BUNDLE_TYPE_VAR_UNK'
after = b'__TAURI_BUNDLE_TYPE_VAR_APP'
if data.count(before) == 1:
    binary.write_bytes(data.replace(before, after))
elif data.count(after) != 1:
    sys.exit('Unexpected Tauri ELF bundle type')
MARKER
install -Dm644 "$appdir/ASTRAL Launcher.png" "$appdir/astral.png"
mkdir -p "$appdir/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1"
cp -a "$webkit/." "$appdir/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/"
for lib in libjavascriptcoregtk-4.1-0 libwebkit2gtk-4.1-0; do
  install -Dm644 "${DEBIAN_DOC_ROOT:-/usr/share/doc}/$lib/copyright" "$appdir/usr/share/doc/$lib/copyright"
done
install -Dm644 "$(dirname "$0")"/../../licenses/*.txt -t "$appdir/usr/share/doc/astral"
chmod -R a+rX "$appdir"
ARCH=x86_64 "${APPIMAGETOOL:-appimagetool}" --comp zstd "$appdir" "$output"
