#!/usr/bin/env python3
"""Build the bundled client-only template without Gradle. Requires Java 21 and Python 3.10+."""
import argparse
import concurrent.futures
import hashlib
import json
import os
from pathlib import Path
import shutil
import struct
import subprocess
import tempfile
import urllib.request
import zipfile
import zlib

ROOT = Path(__file__).resolve().parent
parser = argparse.ArgumentParser()
parser.add_argument("--cache", type=Path, default=ROOT / "target" / "dependencies")
parser.add_argument("--check", action="store_true", help="compare against the shipped template")
parser.add_argument("--snapshot", type=Path, help="also check data in a locally generated ASTRAL mod JAR")
options = parser.parse_args()
cache = options.cache.resolve()
cache.mkdir(parents=True, exist_ok=True)
lock = json.loads((ROOT / "dependencies.json").read_text(encoding="utf-8"))
output = ROOT.parent / "src-tauri" / "resources" / "astral-cosmetics-fabric-1.21.4.jar"


def sha(data):
    return hashlib.sha256(data).hexdigest()


def obtain(name):
    expected, url = lock[name]
    file = cache / name
    if not file.exists() or sha(file.read_bytes()) != expected:
        print("Fetching", name)
        request = urllib.request.Request(url, headers={"User-Agent": "ASTRAL-Launcher/0.2.0 build"})
        with urllib.request.urlopen(request, timeout=100) as response:
            data = response.read(64 * 1024 * 1024)
        if sha(data) != expected:
            raise ValueError(f"{name} checksum mismatch")
        file.write_bytes(data)


def run(*args):
    subprocess.run(args, check=True)


def white_pixel():
    def block(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))
    return (b"\x89PNG\r\n\x1a\n" + block(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 6, 0, 0, 0))
            + block(b"IDAT", zlib.compress(b"\x00\xff\xff\xff\xff", 0)) + block(b"IEND", b""))


def pack(entries, path):
    with zipfile.ZipFile(path, "w") as archive:
        for name, value in sorted(entries.items()):
            info = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, value)


def build():
    version = subprocess.check_output(["java", "-version"], stderr=subprocess.STDOUT).decode()
    if 'version "21.' not in version and 'version "21"' not in version:
        raise RuntimeError("Run with a JDK 21 on PATH")
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        list(pool.map(obtain, lock))
    with tempfile.TemporaryDirectory(dir=cache) as tmp:
        work = Path(tmp)
        tiny = work / "mappings.tiny"
        with zipfile.ZipFile(cache / "intermediary.jar") as mappings:
            tiny.write_bytes(mappings.read("mappings/mappings.tiny"))
        dev = work / "mapped.jar"
        run("java", "-Xmx850m", "-jar", cache / "remap.jar", cache / "client.jar", dev, tiny,
            "official", "intermediary", "--ignoreConflicts")
        cp = os.pathsep.join(map(str, [dev] + [
            cache / name for name in lock if name not in ("client.jar", "remap.jar", "intermediary.jar")
        ]))
        classes = work / "classes"
        classes.mkdir()
        sources = sorted((ROOT / "src").rglob("*.java"))
        compiler = ["java", "--module", "jdk.compiler/com.sun.tools.javac.Main", "-encoding", "UTF-8",
                    "-source", "21", "-target", "21", "-proc:none", "-g:none"]
        run(*compiler, "-cp", cp, "-d", classes, *sources)
        entries = {"assets/astral_cosmetics/textures/white.png": white_pixel(),
                   "LICENSE": (ROOT.parent / "LICENSE").read_bytes()}
        for tree in [classes, ROOT / "resources"]:
            for f in tree.rglob("*"):
                if f.is_file():
                    entries[f.relative_to(tree).as_posix()] = f.read_bytes()
        dest = work / "template.jar"
        pack(entries, dest)
        # Verification loads only class metadata. No game, authentication or mock session.
        tests = work / "checks"
        tests.mkdir()
        run(*compiler, "-cp", os.pathsep.join([str(dest), cp]), "-d", tests,
            ROOT / "BridgeCheck.java", ROOT / "MixinCheck.java", ROOT / "GeometryCheck.java")
        providers = tests / "META-INF" / "services"
        providers.mkdir(parents=True)
        for service, name in (("IMixinService", "MixinCheck"), ("IGlobalPropertyService", "MixinCheck$State")):
            (providers / ("org.spongepowered.asm.service." + service)).write_text(name + "\n", encoding="utf-8")
        run("java", "-Xverify:all", "-cp", os.pathsep.join([str(tests), str(dest), cp]), "BridgeCheck")
        run("java", "-Xverify:all", "-cp", os.pathsep.join([str(tests), str(dest), cp]), "MixinCheck")
        # Test each side of the interchange without placing user JARs on
        # the class path. Copy only a bounded JSON document to a fixed name.
        snapshot = tests / "astral-loadout.json"
        sample = {"skin": True, "slim": False, "cape": False, "groups": [{
            "anchor": "head", "texture": "layer0", "position": [1, 0, -1],
            "rotation": [20, 45, 70], "scale": [1.1, 0.7, 2],
            "parts": [{"center": [0, -4, 0], "size": [9, 0.5, 9], "rgb": 16777215,
                       "rotation": [0, 0, 45], "uv": [0.25, 0, 0.5, 1]}]
        }]}
        snapshot.write_text(json.dumps(sample), encoding="utf-8")
        check = ["java", "-Xverify:all", "-cp", os.pathsep.join([str(tests), str(dest), cp]), "GeometryCheck"]
        run(*check)
        if options.snapshot:
            if options.snapshot.stat().st_size > 16 * 1024 * 1024:
                raise ValueError("Snapshot archive too large")
            with zipfile.ZipFile(options.snapshot) as jar, jar.open("astral-loadout.json") as entry:
                data = entry.read(524289)
                if len(data) > 524288:
                    raise ValueError("Loadout too large")
            snapshot.write_bytes(data)
            run(*check)
        print("SHA256", sha(dest.read_bytes()))
        if options.check:
            if output.read_bytes() != dest.read_bytes():
                raise RuntimeError("Template differs. Check JDK vendor and version.")
        else:
            output.parent.mkdir(exist_ok=True, parents=True)
            shutil.copyfile(dest, output)


if __name__ == "__main__":
    build()
