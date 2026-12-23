#!/usr/bin/env python3
"""Packs build/ into an IPK with ares-package and sets the file modes Windows cannot store.

  python tools/package.py        (after `npx webpack` and one of the backend builds)
"""
import gzip
import io
import json
import os
import subprocess
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BUILD = ROOT / "build"


def ar_members(data):
    pos = 8
    while pos < len(data):
        header = data[pos:pos + 60]
        size = int(header[48:58])
        yield header, data[pos + 60:pos + 60 + size]
        pos += 60 + size + (size & 1)


def fix_modes(data):
    """Rewrites a tar.gz: folders 755, programs, libraries and scripts 755, the rest 644."""
    source = tarfile.open(fileobj=io.BytesIO(data))
    raw = io.BytesIO()
    with tarfile.open(fileobj=raw, mode="w", format=tarfile.GNU_FORMAT) as target:
        for member in source:
            content = source.extractfile(member).read() if member.isfile() else b""
            program = content[:4] == b"\x7fELF" or content[:2] == b"#!"
            member.mode = 0o755 if member.isdir() or program else 0o644
            target.addfile(member, io.BytesIO(content) if member.isfile() else None)
    return gzip.compress(raw.getvalue(), 9, mtime=0)


def main():
    version = json.loads((ROOT / "package.json").read_text(encoding="utf8"))["version"]
    ares = ROOT / "node_modules/.bin" / ("ares-package.cmd" if os.name == "nt" else "ares-package")
    subprocess.run([str(ares), "piccap-frontend", "hyperion-webos", "-o", "."], cwd=BUILD, check=True)

    ipk = BUILD / f"org.webosbrew.piccap_{version}_all.ipk"
    out = bytearray(b"!<arch>\n")
    for header, content in ar_members(ipk.read_bytes()):
        if header.startswith((b"control.tar.gz", b"data.tar.gz")):
            content = fix_modes(content)
        out += header[:48] + str(len(content)).encode().ljust(10) + header[58:] + content
        if len(content) & 1:
            out += b"\n"
    ipk.write_bytes(out)
    print(ipk, len(out))


if __name__ == "__main__":
    main()
