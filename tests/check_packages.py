"""Check the x64 cross-packaged release on Linux, using our trusted builds only.

The AppImage runtime executes in --appimage-extract mode. The application and
the Windows installers are never launched. Requires 7zz, msitools and dpkg-deb.
"""
from __future__ import annotations

import argparse
from pathlib import Path
import shutil
import struct
import subprocess
import tempfile

VERSION = "0.2.0"
MARKER = b"__TAURI_BUNDLE_TYPE_VAR_"


def check(predicate: bool, reason: str) -> None:
    if not predicate:
        raise ValueError(reason)


def run(*command: str | Path, cwd: Path | None = None) -> str:
    return subprocess.check_output(command, cwd=cwd).decode("utf-8", "replace")


def pe64(path: Path) -> bytes:
    data = path.read_bytes()
    header = int.from_bytes(data[60:64], "little")
    check(data.startswith(b"MZ") and data[header:header + 6] == b"PE\x00\x00\x64\x86",
          f"{path.name} is not an AMD64 PE binary")
    return data


def normalized(data: bytes, marker: bytes) -> bytes:
    check(data.count(MARKER + marker) == 1, f"Unexpected Tauri marker {marker}")
    return data.replace(MARKER + marker, MARKER + b"UNK")


def windows(folder: Path, tmp: Path) -> None:
    setup = folder / f"ASTRAL-Launcher-{VERSION}-x64-Setup.exe"
    msi = folder / f"ASTRAL-Launcher-{VERSION}-x64.msi"
    nsis, wix = tmp / "nsis", tmp / "msi"
    wix.mkdir()
    run(shutil.which("7zz") or "7z", "x", "-y", f"-o{nsis}", setup)
    check((nsis / "Uninstall.exe").is_file(), "Missing NSIS uninstaller")
    check("x64;" in run("msiinfo", "suminfo", msi), "MSI architecture")
    check("WEBVIEW2" in run("msiinfo", "export", msi, "LaunchCondition"), "WebView2 check")
    check("LauncherStart" in run("msiinfo", "export", msi, "Shortcut"), "Start menu shortcut")
    run("msiextract", "-C", wix, msi)
    exes = list(wix.rglob("astral.exe"))
    check(len(exes) == 1, "MSI executable count")
    check(normalized(pe64(nsis / "astral.exe"), b"NSS") == normalized(pe64(exes[0]), b"MSI"),
          "Windows payloads differ")
    check(pe64(nsis / "WebView2Loader.dll") == pe64(exes[0].parent / "WebView2Loader.dll"),
          "Windows WebView loaders differ")
    print("PASS Windows · NSIS and MSI contents, metadata, matching x64 PE payloads")


def sections(data: bytes) -> dict[str, bytes]:
    """Read the ELF64 section table. No invocation of the packaged ELF."""
    check(data.startswith(b"\x7fELF\x02\x01") and data[18:20] == b"\x3e\x00", "ELF architecture")
    pos = struct.unpack_from("<Q", data, 40)[0]
    size, count, index = struct.unpack_from("<HHH", data, 58)
    check(size >= 64 and index < count and pos + count*size <= len(data), "ELF table")
    start, length = struct.unpack_from("<QQ", data, pos + size*index + 24)
    strings = data[start:start+length]
    result = {}
    for i in range(count):
        entry = pos + size*i
        offset, kind = struct.unpack_from("<II", data, entry)
        if kind != 1:  # SHT_PROGBITS
            continue
        name = strings[offset:strings.index(0, offset)].decode("ascii")
        start, length = struct.unpack_from("<QQ", data, entry + 24)
        check(start + length <= len(data), "ELF bounds")
        result[name] = data[start:start+length]
    return result


def linux(folder: Path, tmp: Path) -> None:
    deb = folder / f"ASTRAL-Launcher-{VERSION}-amd64.deb"
    portable = folder / f"ASTRAL-Launcher-{VERSION}-x86_64.AppImage"
    for field, value in (("Architecture", "amd64"), ("Version", VERSION), ("Package", "astral-launcher")):
        check(run("dpkg-deb", "-f", deb, field).strip() == value, field)
    run("dpkg-deb", "-x", deb, tmp / "deb")
    elf = (tmp / "deb/usr/bin/astral").read_bytes()
    check(elf.startswith(b"\x7fELF\x02") and elf[18:20] == b"\x3e\x00", "ELF architecture")
    run(portable, "--appimage-extract", "usr/bin/astral", cwd=tmp)
    image = (tmp / "squashfs-root/usr/bin/astral").read_bytes()
    # linuxdeploy adds $ORIGIN/../lib to RUNPATH and rewrites dynamic
    # tables. Compare executable code and embedded assets, not ELF offsets.
    a = sections(normalized(elf, b"DEB"))
    b = sections(normalized(image, b"APP"))
    for name in (".text", ".rodata", ".data.rel.ro", ".eh_frame"):
        check(bool(a.get(name)) and a[name] == b.get(name), f"Linux section differs: {name}")
    print("PASS Linux · DEB and AppImage metadata, matching x64 code and resources")



if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--only", choices=("windows", "linux"))
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as scratch:
        if args.only != "linux":
            windows(args.folder.resolve(), Path(scratch))
        if args.only != "windows":
            linux(args.folder.resolve(), Path(scratch))
