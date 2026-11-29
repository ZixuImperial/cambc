#!/usr/bin/env python3
"""Add what really happened on the board to the Games viewer's data, cut from each game's replay: every champion's path,
health and channel, every camp's health, every attack and what it did, and every capture.

    python3 -I site/scripts/build_tracks.py [--cache DIR]

For each game in data/games.json it downloads the match's replay (`cambc matches download`, logged in), decodes it with
the repo's own replay reader (tools/lab/replay.py on the native engine: run `python3 tools/cxe/engine.py build BOT` once
first), and writes into data/games/<id>.json:

    "track": {
      "cols":  ["r", "x", "y", "hp", "alive", "ch", "cf", "st"],
      "b":     [ rows for champion 0, rows for champion 1, ... ],
      "camps": [ [x, y, full health], ... ],                      one a camp, in the replay's order
      "chp":   [ [round, camp, health], ... ],                    a camp's health from that round on; before its first row it is full
      "hits":  [ [round, champion, cast, x, y, kind, id, amount, ...], ... ],
      "caps":  [ [first round, last round, team, done, gems, gold, camp, camp, ...], ... ],
      "groups": [ [gems, gold, rounds to respawn, camp, camp, ...], ... ],
      "cdie":  [ [round, camp], ... ],                            a camp killed during that round
      "ups":   [ [round, group], ... ]                            a group back at the start of that round
    }

A champion's row is its state at the start of its turn in that round, written only when something changed: the tile,
whether it is alive, its health (per cent, to the nearest 5), its channel (0 none, 1 recall, 2 tribute, 4 teleport), how
far the channel has got (per cent, to the nearest 5) or whether it is stunned. Trailing zeros are left off a row.
Champions are in the order of the file's "champs", which is the replay's own body order.

A hit is one basic attack (cast 0) or one ability that changed someone's health (cast 1), made during that round at the
tile x, y. After those five numbers come three for each thing it touched: its kind (1 a champion, 2 a camp), which one,
and the health it took (negative when it healed).

A capture is a team standing on a dead camp group's tiles from its first round until its last, when it either took the
reward (done 1, with the gems and the gold it gave) or lost its place (done 0). Replays are kept in --cache (default: a folder in the
system's temp directory).

A group is the camps that die, are captured and come back together: what it holds when it is full (the reward a capture
pays can differ: emblems change it), and how many rounds after a capture it returns. A camp's health is sampled before a
round's respawns, so a group that is back in round R shows full health from R + 1; a camp that returns and is killed in
the same round never shows alive at all, which is why its deaths and its group's returns are listed as well.
"""
import io, json, os, subprocess, sys, tempfile, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
DATA = os.path.join(HERE, "..", "data")
sys.path.insert(0, os.path.join(ROOT, "tools", "lab"))
sys.path.insert(0, os.path.join(ROOT, "tools", "cxe"))


def cambc():
    for c in (os.environ.get("CAMBC_BIN"), os.path.join(ROOT, ".venv", "bin", "cambc"), "cambc"):
        if c and (os.path.sep not in c or os.path.exists(c)):
            return c
    raise SystemExit("cambc not found")


def replay_bytes(mid, cache):
    z = os.path.join(cache, mid + ".zip")
    if not os.path.exists(z):
        r = subprocess.run([cambc(), "matches", "download", mid, "-o", z], capture_output=True, text=True, timeout=180)
        if r.returncode or not os.path.exists(z):
            raise SystemExit("could not download %s: %s" % (mid, (r.stdout + r.stderr)[-200:]))
    return zipfile.ZipFile(z).read("replay.repl26a")


def pct(part, whole):
    return max(0, min(100, 5 * round(20.0 * part / max(1, whole))))


def track_of(d):
    col = {c: i for i, c in enumerate(d["turnCols"])}
    rounds, nb = d["final"]["round"], len(d["bodies"])
    rows = [[] for _ in range(nb)]
    last = [None] * nb
    full = [0] * nb  # how many turn ends the channel a champion is in takes in all
    was = [0] * nb
    hits = []
    for t in d["turns"]:
        r, b = t[col["r"]], t[col["c"]]
        if r > rounds + 1:
            continue
        alive = int(bool(t[col["alive"]]))
        hp = 0 if not alive else max(5, pct(t[col["hp"]], t[col["maxHp"]]))
        ch = int(t[col["chType"]]) if alive else 0
        left = int(t[col["chTimer"]]) if ch else 0
        if ch != was[b] or left > full[b]:
            # a channel is first seen one turn end in, except a recall: the bot starts one at the end of every turn and
            # cancels it at the start of the next, so a recall counts from its first turn end and shows nothing until its second
            full[b] = left + (0 if ch == 1 else 1)
        was[b] = ch
        cf = pct(full[b] - left, full[b]) if ch else 0
        cur = (int(t[col["x"]]), int(t[col["y"]]), hp, alive, ch, cf, int(bool(t[col["stunned"]])) if alive else 0)
        if cur != last[b]:
            row = [r] + list(cur)
            while len(row) > 5 and not row[-1]:
                row.pop()
            rows[b].append(row)
            last[b] = cur
        for a in t[col["acts"]] or []:
            if a[0] == "a":
                hits.append([r, b, 0, a[3], a[4]] + [v for k, i, dm in a[5] for v in (k, i, -dm)])
            elif a[0] == "c" and a[7]:
                hits.append([r, b, 1, a[3], a[4]] + [v for k, i, dm in a[7] for v in (k, i, -dm)])
    rc = {c: i for i, c in enumerate(d["roundCols"])}
    camps = sorted(d["map"]["camps"])
    if [c[0] for c in camps] != list(range(len(camps))) or [g[0] for g in sorted(d["map"]["groups"])] != list(range(len(d["map"]["groups"]))):
        raise SystemExit("the replay's camps or groups are not numbered from 0")
    chp = [[r[rc["r"]], cid, hp] for r in d["rounds"] if r[rc["r"]] <= rounds + 1 for cid, hp in r[rc["campHp"]]]
    group = {g[0]: g[4] for g in d["map"]["groups"]}
    caps, open_ = [], {}
    for e in d["events"]:
        if e[1] not in ("capture_start", "capture", "capture_reset"):
            continue
        g = e[2]
        if g in open_:  # whatever comes next for a group ends the capture that was running
            r0, team = open_.pop(g)
            done = e[1] == "capture"
            caps.append([r0, e[0], team, int(done), sum(x[2] for x in e[4]) if done else 0, sum(x[1] for x in e[4]) if done else 0] + list(group[g]))  # a reward is [champion, gold, gems]
        if e[1] == "capture_start":
            open_[g] = (e[0], e[3])
    for g, (r0, team) in open_.items():
        caps.append([r0, rounds + 1, team, 0, 0, 0] + list(group[g]))
    caps.sort()
    return {"cols": ["r", "x", "y", "hp", "alive", "ch", "cf", "st"], "b": rows, "camps": [[c[2], c[3], c[5]] for c in camps],
            "chp": chp, "hits": hits, "caps": caps, "groups": [[g[1], g[2], g[3]] + list(g[4]) for g in sorted(d["map"]["groups"])],
            "cdie": [[e[0], e[2]] for e in d["events"] if e[1] == "camp_death"], "ups": [[e[0], e[2]] for e in d["events"] if e[1] == "group_respawn"]}


def main():
    cache = sys.argv[sys.argv.index("--cache") + 1] if "--cache" in sys.argv else os.path.join(tempfile.gettempdir(), "nova-site-replays")
    os.makedirs(cache, exist_ok=True)
    os.environ.setdefault("RDEC_CACHE", os.path.join(cache, "decoded"))
    os.makedirs(os.environ["RDEC_CACHE"], exist_ok=True)
    import replay  # noqa: E402  (after RDEC_CACHE is set)
    games = json.load(io.open(os.path.join(DATA, "games.json"), encoding="utf-8"))["games"]
    for g in games:
        path = os.path.join(DATA, "games", g["id"] + ".json")
        G = json.load(io.open(path, encoding="utf-8"))
        d = replay.decode_bytes(replay_bytes(g["id"], cache))
        names = [b["name"].replace("_", " ") for b in d["bodies"]]
        want = [c["name"].lower() for c in G["champs"]]
        if names != want or [b["team"] for b in d["bodies"]] != [c["team"] for c in G["champs"]]:
            raise SystemExit("%s: the replay's bodies %r do not match the file's champions %r" % (g["id"], names, want))
        G["track"] = track_of(d)
        json.dump(G, io.open(path, "w", encoding="utf-8"), separators=(",", ":"), ensure_ascii=False)
        T = G["track"]
        print("%-16s %4d rounds  %2d champions  %5d rows  %3d camps  %5d hits  %3d captures  %6d bytes" % (g["map"], G["rounds"], len(G["champs"]), sum(len(x) for x in T["b"]), len(T["camps"]), len(T["hits"]), len(T["caps"]), os.path.getsize(path)))


if __name__ == "__main__":
    main()
