#!/usr/bin/env python3
"""The native game engine, on one machine: no cluster, no queue.

It runs the official engine (the WebAssembly module the cambc visualiser ships) and each bot's own release WebAssembly,
both translated to C by w2c.py and compiled natively. A game takes well under a second instead of about two minutes.

usage: python3 tools/cxe/engine.py COMMAND ...
  build BOT [BOT ...]               compile the engine host and each bot (cached; first build of a bot takes about a minute)
  play BOT_A BOT_B MAP [--out DIR]  one game; prints the result, writes the replay, per-turn fuel and statistics
  ab BOT_A BOT_B [--maps N | --map NAME ...] [--jobs J] [--seed S]
                                    BOT_A v BOT_B on many maps, both seats on each map; prints the score

BOT is a folder name in bots/. MAP is a file name in maps/ (with or without .map26a) or a path.

Needs: a C and C++ compiler (cc/c++, gcc or clang; override with CC and CXX), and `make setup` done once (the cambc CLI
builds each bot's WebAssembly, and its cache holds the engine module). Everything is cached under NOVA_DATA/st/cxe
(default .nova/data/st/cxe in this checkout; see .env.example).

Environment: CAMBC_BIN (the cambc CLI), CXE_ENGINE (an engine .wasm to use instead of the cached one),
CXE_ENGINE_VER (default v3_0_0), CXE_JOBS (parallel compiles and games, default: the CPU count).
"""
import os as _nvo, sys as _nvs; _nvd = _nvo.path.dirname(_nvo.path.abspath(__file__)); _nvs.path += [_nvo.path.join(_nvd, ".."), _nvd]
from novapaths import NOVA_DATA, NOVA_REPO  # machine paths: .env at the repo root
import concurrent.futures
import glob
import hashlib
import json
import os
import random
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get("CXE_ROOT") or os.path.join(NOVA_DATA, "st", "cxe")
HOSTD, SOD = os.path.join(ROOT, "host"), os.path.join(ROOT, "so")
ENGINE_VER = os.environ.get("CXE_ENGINE_VER") or "v3_0_0"
JOBS = int(os.environ.get("CXE_JOBS") or os.cpu_count() or 4)
# These flags are part of the result: the engine and bots do float maths, and contraction or fast-math would change games.
CFLAGS = ["-O2", "-march=x86-64-v3", "-fno-strict-aliasing", "-ffp-contract=off", "-fno-fast-math", "-I" + HERE]
SPLIT = 8  # a bot's translated C is compiled as this many parts in parallel


def die(msg):
    sys.exit("engine: " + msg)


def tool(env, *names):
    for n in ([os.environ[env]] if os.environ.get(env) else []) + list(names):
        if shutil.which(n):
            return n
    die(f"no compiler found (tried {', '.join(names)}); install gcc or clang, or set {env}")


def cambc():
    for c in (os.environ.get("CAMBC_BIN"), os.path.join(NOVA_REPO, ".venv", "bin", "cambc"), shutil.which("cambc")):
        if c and os.path.exists(c):
            return os.path.abspath(c)
    die("the cambc CLI was not found: run `make setup`, or set CAMBC_BIN")


def engine_wasm():
    """The engine module: CXE_ENGINE, else the newest copy in the cambc CLI's asset cache (it ships with the visualiser)."""
    if os.environ.get("CXE_ENGINE"):
        return os.environ["CXE_ENGINE"]
    cache = os.environ.get("CAMBC_CACHE") or os.path.join(os.path.expanduser("~"), ".cache", "cambc")
    found = sorted(glob.glob(os.path.join(cache, "assets", "*", "visualiser", "assets", ENGINE_VER + "-*.wasm")), key=os.path.getmtime)
    if not found:
        die(f"engine module {ENGINE_VER} not found under {cache}/assets. Run `make setup` and `make match` once so the cambc CLI "
            "unpacks its assets, or point CXE_ENGINE at the .wasm")
    return found[-1]


def run(cmd, **k):
    r = subprocess.run(cmd, capture_output=True, text=True, **k)
    if r.returncode:
        die("command failed: " + " ".join(cmd) + "\n" + (r.stdout + r.stderr)[-3000:])
    return r.stdout


def sha(*parts):
    h = hashlib.sha256()
    for p in parts:
        h.update(open(p, "rb").read() if os.path.isfile(p) else p.encode())
    return h.hexdigest()[:16]


def build_host():
    """The engine host binary: translated engine + runtime + the host around them. Rebuilt when a source or the engine changes."""
    cc, cxx, eng = tool("CC", "cc", "gcc", "clang"), tool("CXX", "c++", "g++", "clang++"), engine_wasm()
    srcs = [os.path.join(HERE, f) for f in ("cxe.cpp", "cxedec.cpp", "w2c_rt.c", "w2c_rt.h", "cxe_wasi.c", "cxe_imports.h", "w2c.py", "wasmparse.py")]
    exe = os.path.join(HOSTD, "cxe-" + sha(eng, cc, " ".join(CFLAGS[:-1]), *srcs))
    if not os.path.exists(exe):
        print("engine: building the engine host (about half a minute)...", file=sys.stderr)
        d = exe + ".build"
        os.makedirs(d, exist_ok=True)
        run([sys.executable, os.path.join(HERE, "w2c.py"), eng, os.path.join(d, "engine.c"), "--prefix", "engine"])
        jobs = [[cc] + CFLAGS + ["-c", src, "-o", os.path.join(d, out)] for src, out in
                ((os.path.join(d, "engine.c"), "engine.o"), (os.path.join(HERE, "w2c_rt.c"), "rt.o"), (os.path.join(HERE, "cxe_wasi.c"), "wasi.o"))]
        cxxf = [cxx, "-O2", "-std=c++17", "-fno-strict-aliasing", "-I" + HERE]
        jobs.append(cxxf + ["-c", os.path.join(HERE, "cxe.cpp"), "-o", os.path.join(d, "cxe.o")])
        jobs.append(cxxf + [f'-DCXE_ENGINE_NAME="{ENGINE_VER}"', "-c", os.path.join(HERE, "cxedec.cpp"), "-o", os.path.join(d, "cxedec.o")])
        with concurrent.futures.ThreadPoolExecutor(JOBS) as ex:
            list(ex.map(run, jobs))
        run([cxx, "-rdynamic", "-o", exe + ".tmp"] + [os.path.join(d, o) for o in ("cxe.o", "cxedec.o", "engine.o", "rt.o", "wasi.o")] + ["-ldl", "-lm"])
        os.replace(exe + ".tmp", exe)
        shutil.rmtree(d)
    for name in ("cxe", "cxe-" + ENGINE_VER):  # stable names: tools/cxe/cxedec.py (the replay decoder) runs host/cxe
        link = os.path.join(HOSTD, name)
        if os.path.realpath(link) != os.path.realpath(exe):
            if os.path.lexists(link):
                os.remove(link)
            os.symlink(os.path.basename(exe), link)
    return exe


def bot_dir(bot):
    d = bot if os.path.isdir(bot) else os.path.join(NOVA_REPO, "bots", bot)
    if not os.path.isdir(os.path.join(d, "src")):
        die(f"no bot at {d} (expected a src/ folder)")
    return os.path.abspath(d)


def bot_wasm(d):
    """The bot's release WebAssembly, built by the cambc CLI exactly as the platform builds it."""
    r = subprocess.run([cambc(), "build", "--release", os.path.basename(d)], cwd=os.path.dirname(os.path.dirname(d)), capture_output=True, text=True)
    wasm = os.path.join(d, ".cambc", "build-release", "bot-injected.wasm")
    if r.returncode or not os.path.exists(wasm):
        die(f"cambc could not build {os.path.basename(d)} (has `make setup` been run?):\n" + (r.stdout + r.stderr)[-3000:])
    return wasm


def build_bot(bot):
    """A bot as a native library -> path. Cached by the bot's WebAssembly, the translator and the compiler flags."""
    d = bot_dir(bot)
    cc, wasm = tool("CC", "cc", "gcc", "clang"), bot_wasm(d)
    so = os.path.join(SOD, sha(wasm, cc, " ".join(CFLAGS[:-1]), os.path.join(HERE, "w2c.py"), os.path.join(HERE, "w2c_rt.h"), os.path.join(HERE, "wasmparse.py")) + ".so")
    if not os.path.exists(so):
        print(f"engine: compiling {os.path.basename(d)} (about a minute)...", file=sys.stderr)
        base = so[:-3] + ".build"
        os.makedirs(base, exist_ok=True)
        stem = os.path.join(base, "bot")
        run([sys.executable, os.path.join(HERE, "w2c.py"), wasm, stem + ".c", "--prefix", "bot", "--fuel", "--split", str(SPLIT)])
        cs = [f"{stem}.{i}.c" for i in range(SPLIT)] + [stem + ".data.c"]
        with concurrent.futures.ThreadPoolExecutor(JOBS) as ex:
            list(ex.map(run, [[cc, "-fPIC"] + CFLAGS + ["-c", c, "-o", c[:-2] + ".o"] for c in cs]))
        run([cc, "-shared", "-o", so + ".tmp"] + [c[:-2] + ".o" for c in cs])
        os.replace(so + ".tmp", so)
        shutil.rmtree(base)
    return so


def map_path(m):
    for p in (m, m + ".map26a", os.path.join(NOVA_REPO, "maps", m), os.path.join(NOVA_REPO, "maps", m + ".map26a")):
        if os.path.isfile(p):
            return os.path.abspath(p)
    die(f"map {m} not found (looked in maps/)")


def play(host, so_a, so_b, mapfile, prefix):
    """One game -> its statistics (the same fields as `cambc run --statistics --json`). Writes PREFIX.repl26a, .fuel.tsv, .json."""
    os.makedirs(os.path.dirname(prefix), exist_ok=True)
    r = subprocess.run([host, so_a, so_b, mapfile, prefix, "--statistics", prefix + ".json"], capture_output=True, text=True)
    if r.returncode or not os.path.exists(prefix + ".json"):
        die(f"game failed on {os.path.basename(mapfile)}:\n" + (r.stdout + r.stderr)[-2000:])
    return json.load(open(prefix + ".json"))


def line(st, a, b):
    g = {t["team"]: t["submittedGems"] for t in st["teams"]}
    won = {"teamA": a, "teamB": b}.get(st["match"]["outcome"], "draw")
    return f"{won} wins" if won != "draw" else "draw", f"rounds {st['match']['roundsStarted']}, gems {g.get('teamA')} v {g.get('teamB')}"


def opt(args, name, default=None, many=False):
    vals = [args[i + 1] for i, a in enumerate(args) if a == name and i + 1 < len(args)]
    for v in vals:
        i = args.index(name)
        del args[i:i + 2]
    return vals if many else (vals[-1] if vals else default)


def main():
    args = sys.argv[1:]
    if not args or args[0] in ("-h", "--help"):
        print(__doc__)
        return
    cmd, args = args[0], args[1:]
    if cmd == "build":
        if not args:
            die("build: name at least one bot")
        print(build_host())
        for b in args:
            print(build_bot(b))
    elif cmd == "play":
        out = opt(args, "--out", os.path.join(ROOT, "games"))
        if len(args) != 3:
            die("play: BOT_A BOT_B MAP")
        a, b, m = args
        mp = map_path(m)
        prefix = os.path.join(out, f"{a}-vs-{b}-{os.path.basename(mp)[:-7]}")
        res, detail = line(play(build_host(), build_bot(a), build_bot(b), mp, prefix), a, b)
        print(f"{res} ({detail})\nreplay: {prefix}.repl26a")
    elif cmd == "ab":
        n, names, jobs, seed = int(opt(args, "--maps", 0)), opt(args, "--map", many=True), int(opt(args, "--jobs", JOBS)), opt(args, "--seed")
        if len(args) != 2:
            die("ab: BOT_A BOT_B")
        a, b = args
        maps = [map_path(m) for m in names] if names else sorted(glob.glob(os.path.join(NOVA_REPO, "maps", "*.map26a")))
        if n and not names:
            maps = sorted(random.Random(seed).sample(maps, min(n, len(maps))))
        if not maps:
            die("ab: no maps")
        host, sa, sb = build_host(), build_bot(a), build_bot(b)
        out = os.path.join(ROOT, "ab", f"{a}-vs-{b}")
        games = [(mp, seat) for mp in maps for seat in (0, 1)]  # seat 1: the bots swap sides

        def one(g):
            mp, seat = g
            st = play(host, *((sa, sb) if not seat else (sb, sa)), mp, os.path.join(out, f"{os.path.basename(mp)[:-7]}-s{seat}"))
            o = st["match"]["outcome"]
            return mp, seat, ("draw" if o not in ("teamA", "teamB") else "a" if (o == "teamA") != bool(seat) else "b")
        with concurrent.futures.ThreadPoolExecutor(jobs) as ex:
            res = list(ex.map(one, games))
        w = {k: sum(r[2] == k for r in res) for k in ("a", "b", "draw")}
        both = {mp: [r[2] for r in res if r[0] == mp] for mp in maps}
        print(f"{a} v {b}: {len(maps)} maps x 2 seats = {len(res)} games")
        print(f"  {a}: {w['a']} wins   {b}: {w['b']} wins   draws: {w['draw']}   score {(w['a'] + 0.5 * w['draw']) / len(res):.3f}")
        print(f"  maps won in both seats: {a} {sum(v == ['a', 'a'] for v in both.values())}, {b} {sum(v == ['b', 'b'] for v in both.values())}, "
              f"split {sum(len(set(v)) > 1 for v in both.values())}")
        print(f"replays and statistics: {out}")
    else:
        die(f"unknown command {cmd} (build, play, ab)")


if __name__ == "__main__":
    main()
