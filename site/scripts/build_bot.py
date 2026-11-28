#!/usr/bin/env python3
"""Compiles the bot into site/api/_bot/nova.zip, the bundle the draft function runs.
Run from the repo root with the cambc CLI installed and a bot it has built before (so its toolchain is downloaded):
  python3 site/scripts/build_bot.py [--bot nova_v919] [--ws ~/.cache/nova-site/ws] [--cambc .venv/bin/cambc]
The workspace must be a fresh `cambc init` one holding the bot: the repo's own sdk/ is too old to build it."""
import glob
import os
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def arg(name, default):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else default


bot, ws = arg("--bot", "nova_v919"), os.path.expanduser(arg("--ws", "~/.cache/nova-site/ws"))
cambc = os.path.expanduser(arg("--cambc", os.environ.get("CAMBC_BIN") or os.path.join(ROOT, ".venv", "bin", "cambc")))
out = os.path.join(ROOT, "site", "api", "_bot", "nova.zip")
tools = [os.path.dirname(p) for pat in ("cmake-*/bin/cmake", "ninja-*/ninja") for p in glob.glob(os.path.expanduser("~/.cache/cambc/" + pat))]
env = dict(os.environ, PATH=os.pathsep.join(tools + [os.environ["PATH"]]))
with tempfile.TemporaryDirectory() as tmp:
    src = os.path.join(tmp, "src.zip")
    subprocess.run([cambc, "bundle", bot, "--output", src], cwd=ws, check=True)
    if os.path.exists(out):
        os.remove(out)
    subprocess.run([cambc, "compile-job", "--input", src, "--language", "cpp", "--output", out], cwd=ws, env=env, check=True)
print("wrote", out, os.path.getsize(out), "bytes")
