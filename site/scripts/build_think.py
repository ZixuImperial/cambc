#!/usr/bin/env python3
"""Build the Strategy tab's decision walkthrough from a decoded replay.

    python3 -I site/scripts/build_think.py DECODED.json.gz MAP_NAME OUT_NAME "Team A name" "Team B name" "Title" [MAPFILE] [flip]

DECODED.json.gz is what tools/lab/replay.py writes into its cache when it first reads a .repl26a (the engine host
replays the game and records every champion's state and actions each turn). The output, data/think/OUT_NAME.json,
holds per-round positions, health, gems, cooldowns and actions, plus the camp and capture events. The page works
out the "chain of thought" from this real state with a simplified copy of the bot's rules.
"""
import gzip, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "data", "think")
FIELDS = ["x", "y", "hp", "maxHp", "alive", "gems", "cd0", "cd1", "chType", "stunned", "focus", "strength"]


def main(src, mapname, name, team_a, team_b, title, mapfile=None, flip=None):
    d = json.load(gzip.open(src))
    col = {c: i for i, c in enumerate(d["turnCols"])}
    rounds = d["final"]["round"]
    nb = len(d["bodies"])
    # state[r][b] = the FIELDS at that champion's turn in round r (carried forward when it had no turn)
    state = [[None] * nb for _ in range(rounds + 2)]
    acts = {}
    for t in d["turns"]:
        r, b = t[col["r"]], t[col["c"]]
        if r > rounds + 1:
            continue
        state[r][b] = [int(t[col[f]]) for f in FIELDS]
        keep = []
        for a in t[col["acts"]]:
            k = a[0]
            if k == "p":
                keep.append(["p", a[1]])
            elif k == "a":
                keep.append(["a", a[1], a[2], round(-sum(x[2] for x in a[5]))])  # kind (1 champion, 2 camp), id, damage
            elif k == "c":
                keep.append(["c", a[1], a[3], a[4]])
            elif k in ("t", "w", "l", "tp"):
                keep.append([k] + a[1:3])
            elif k in ("rc", "x"):
                keep.append([k])
            elif k == "s":
                keep.append(["s"])
        if keep:
            acts["%d:%d" % (r, b)] = keep
    last = [None] * nb
    frames = []
    for r in range(1, rounds + 1):
        row = []
        for b in range(nb):
            if state[r][b] is not None:
                last[b] = state[r][b]
            row.append(last[b] or [0] * len(FIELDS))
        frames.append(row)
    rc = {c: i for i, c in enumerate(d["roundCols"])}
    score = [[x[rc["subA"]], x[rc["subB"]]] for x in d["rounds"][:rounds]]
    ev = [e for e in d["events"] if e[1] in ("camp_death", "capture", "group_respawn", "death", "tribute", "capture_start")]
    out = {"title": title, "map": mapname, "rounds": rounds, "teams": [team_a, team_b], "fields": FIELDS,
           "bodies": [{"name": b["name"], "team": b["team"]} for b in d["bodies"]],
           "groups": d["map"]["groups"], "camps": d["map"]["camps"], "altars": d["map"]["altars"], "spawn": d["map"]["spawn"],
           "frames": frames, "acts": acts, "score": score, "events": ev}
    if flip:  # the page always shows our team as team 0: swap the seats when we played as team B (Team A name is then ours)
        for b in out["bodies"]:
            b["team"] = 1 - b["team"]
        out["score"] = [[y, x] for x, y in out["score"]]
        out["spawn"] = out["spawn"][::-1]
        for e in out["events"]:
            if e[1] in ("capture", "tribute"):
                e[3] = 1 - e[3]
    if mapfile:  # a map outside data/pool (the finals maps live in data/games/maps), as a path from the site root
        out["mapfile"] = mapfile
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, name + ".json")
    json.dump(out, open(path, "w"), separators=(",", ":"))
    print(path, os.path.getsize(path) // 1024, "KB", rounds, "rounds", nb, "champions")


if __name__ == "__main__":
    if len(sys.argv) not in (7, 8, 9):
        raise SystemExit(__doc__)
    main(*sys.argv[1:])
