#!/usr/bin/env python3
"""Builds the native service with Zig, without a Linux toolchain (works on Windows).

The official way is still `npm run build-backend` with buildroot-nc4. This script is for
machines that cannot run it. It compiles hyperion-webos and the histogram backend; the other
capture backends are unchanged and taken from an official PicCap IPK.

  pip install ziglang
  python tools/build_backend.py --deps DIR

DIR must contain:
  sdk/     include/ and lib/ of the buildroot-nc4 sysroot (glib, pbnjson, luna-service2, PmLogLib)
  flatcc/  https://github.com/dvidelabs/flatcc at the commit named in hyperion-webos/fbs
  yuv/     https://chromium.googlesource.com/libyuv/libyuv at the commit in hyperion-webos/libyuv
  ipk/     unpacked data.tar.gz of an official PicCap IPK with the same hyperion-webos base
"""
import argparse
import concurrent.futures
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "hyperion-webos"
TARGET = ["-target", "arm-linux-gnueabi.2.17", "-mcpu=cortex_a9", "-O2", "-fPIC", "-fno-sanitize=all"]
WARN = ["-Wall", "-Wextra", "-Werror", "-Wno-missing-field-initializers"]
PREBUILT = ["libdile_vt_backend.so", "libgm_backend.so", "libhalgal_backend.so", "libvtcapture_backend.so"]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--deps", required=True, type=Path)
    ap.add_argument("--zig", nargs="+", default=[sys.executable, "-m", "ziglang"], help="command that runs zig")
    ap.add_argument("--work", type=Path, help="folder for object files (default DEPS/obj)")
    a = ap.parse_args()
    deps, work = a.deps.resolve(), (a.work or a.deps / "obj").resolve()
    out = ROOT / "build" / "hyperion-webos"
    gen = work / "gen"
    for d in (out, gen):
        d.mkdir(parents=True, exist_ok=True)

    def run(*cmd):
        r = subprocess.run([str(c) for c in cmd], capture_output=True, text=True)
        if r.returncode:
            raise SystemExit("failed: " + " ".join(str(c) for c in cmd[:12]) + "\n" + r.stdout + r.stderr)
        return r.stdout

    def compile_all(name, sources, flags, compiler="cc"):
        """Compiles in parallel; libraries are only rebuilt when a source is newer."""
        folder = work / name
        folder.mkdir(parents=True, exist_ok=True)

        def one(src):
            obj = folder / (src.stem + ".o")
            if name not in ("yuv", "flatccrt") or not obj.exists() or obj.stat().st_mtime < src.stat().st_mtime:
                run(*a.zig, compiler, *TARGET, *flags, "-c", src, "-o", obj)
            return obj
        with concurrent.futures.ThreadPoolExecutor(max(1, (os.cpu_count() or 2) // 2)) as pool:
            return list(pool.map(one, sources))

    flatcc = deps / "flatcc"
    compiler = work / ("flatcc.exe" if os.name == "nt" else "flatcc")
    if not compiler.exists():
        run(*a.zig, "cc", "-O1", "-w", "-fno-sanitize=all", "-I", flatcc / "include", "-I", flatcc / "external",
            "-I", flatcc / "config", *sorted((flatcc / "src/compiler").glob("*.c")),
            *sorted((flatcc / "src/compiler/hash_tables").glob("*.c")),
            flatcc / "external/hash/str_set.c", flatcc / "external/hash/ptr_set.c",
            flatcc / "src/cli/flatcc_cli.c", flatcc / "src/runtime/builder.c", flatcc / "src/runtime/emitter.c",
            flatcc / "src/runtime/refmap.c", "-o", compiler)
    run(compiler, "-a", "-o", gen, SRC / "fbs/hyperion_reply.fbs", SRC / "fbs/hyperion_request.fbs")

    version = run("git", "-C", SRC, "describe", "--all", "--long", "--dirty").strip()
    template = (SRC / "src/version.h.in").read_text()
    (gen / "version.h").write_text(template.replace("@HYPERION_WEBOS_VERSION@", version))

    sdk = deps / "sdk"
    includes = ["-isystem", flatcc / "include", "-isystem", gen, "-isystem", deps / "yuv/include"]
    for d in ("include", "include/glib-2.0", "lib/glib-2.0/include"):
        includes += ["-isystem", sdk / d]
    ours = [*WARN, "-DSECURITY_COMPATIBILITY", *includes, "-I", SRC / "src", "-I", SRC / "unicapture"]

    yuv = compile_all("yuv", sorted((deps / "yuv/source").glob("*.cc")),
                      ["-w", "-fno-exceptions", "-fno-rtti", "-I", deps / "yuv/include"], "c++")
    rt = compile_all("flatccrt", [flatcc / f"src/runtime/{n}.c" for n in ("builder", "emitter", "refmap", "verifier")],
                     ["-w", "-I", flatcc / "include"])
    service = compile_all("service", [*sorted((SRC / "src").glob("*.c")),
                                      *(SRC / "unicapture" / n for n in ("unicapture.c", "rate_check.c", "converter.c"))], ours)
    backend_o, color_o, helper_o = compile_all(
        "histogram", [SRC / "unicapture/backends/libvthistogram.c", SRC / "src/histogram/histogram_color.c",
                      SRC / "src/histogram/histogram_helper.c"], ours)

    libs = [next((sdk / "lib").glob(p)) for p in ("libglib-2.0.so.0.*", "libpbnjson_c.so.2.*",
                                                  "libluna-service2.so.3.*", "libPmLogLib.so.3.*")]
    link = [*a.zig, "cc", *TARGET, "-s"]
    # Backends use the log and time functions of the program, hence -rdynamic.
    run(*link, *service, color_o, helper_o, *rt, *yuv, *libs, "-rdynamic", "-Wl,-rpath,$ORIGIN:$ORIGIN/lib",
        "-Wl,--allow-shlib-undefined", "-lpthread", "-ldl", "-lrt", "-lm", "-o", out / "hyperion-webos")
    run(*link, "-shared", "-Wl,-soname,libvthistogram_backend.so", "-Wl,--allow-shlib-undefined", "-Wl,-z,undefs",
        backend_o, color_o, "-lm", "-o", out / "libvthistogram_backend.so")

    official = deps / "ipk/usr/palm/services/org.webosbrew.piccap.service"
    for name in PREBUILT:
        shutil.copy2(official / name, out / name)
    for f in (ROOT / "servicefiles").iterdir():
        (out / f.name).write_bytes(f.read_bytes().replace(b"\r\n", b"\n"))
    print("built", version, "->", out)


if __name__ == "__main__":
    main()
