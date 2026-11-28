#!/usr/bin/env python3
"""Build the Results tab's game viewer data from platform match summaries.

    python3 -I site/scripts/build_games.py MATCH_ID[=TAG] [MATCH_ID[=TAG] ...]

TAG is a short label shown on the game's card, e.g. 01a1...=Closest.

Needs the `cambc` CLI, logged in. Match ids found in data/finals_battlecats_games.json (the finals games, as read from the
competition site) are labelled with their series. A map that is not in data/pool (the finals used unseen maps) is
taken from the game's own replay and saved to data/games/maps/. For each match it reads the match row and the match summary
(every event with its round and tile, and the per-round totals), and writes a compact data/games/<id>.json plus
the index data/games.json. Champions do not appear between events: the summary has no per-round positions.
"""
import json, os, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "data")
US = "BattleCats"
sys.path.insert(0, os.path.join(HERE, "..", "api"))
import genmap  # noqa: E402  (also puts the generator modules on the path)
import map26a  # noqa: E402

KINDS = ["campClear", "gemSubmission", "kill", "death", "gemLoss", "wardPlacement"]  # the index in this list is stored


def cambc():
    for c in (os.environ.get("CAMBC_BIN"), os.path.join(HERE, "..", "..", ".venv", "bin", "cambc"), "cambc"):
        if c and (os.path.sep not in c or os.path.exists(c)):
            return c
    raise SystemExit("cambc not found")


def call(*args):
    return subprocess.run([cambc(), *args], check=True, capture_output=True, text=True).stdout


def steps(runs):
    """Run-length rows -> [[round, value], ...] at each change."""
    out, at = [], 0
    for r in runs:
        v = float(r["value"])
        out.append([at, int(v) if v == int(v) else round(v, 1)])
        at += r["duration"]
    return out


def finals_labels():
    """match id -> its finals series: {"label", "series", "score", "order"}, when the finals file is there."""
    path = os.path.join(OUT, "finals_battlecats_games.json")
    if not os.path.exists(path):
        return {}
    out = {}
    for i, s in enumerate(json.load(open(path))["series"]):
        stage = s["stage"].split(" (")[0].split(",")[0]
        for g in s["games"]:
            out[g["matchId"]] = {"label": "Finals: " + stage, "series": stage + " v " + s["opponent"], "score": s["score"], "order": i}
    return out


def map_file(mid, name):
    """Path (relative to the site) of the map's JSON: the pool's, or one cut from this game's replay."""
    pooled = os.path.join("data", "pool", name.replace("_", "-") + ".json")
    if os.path.exists(os.path.join(HERE, "..", pooled)):
        return pooled
    rel = os.path.join("data", "games", "maps", name + ".json")
    full = os.path.join(HERE, "..", rel)
    if not os.path.exists(full):
        import zipfile
        with tempfile.TemporaryDirectory() as tmp:
            z = os.path.join(tmp, "r.zip")
            call("matches", "download", mid, "-o", z)
            b = zipfile.ZipFile(z).read("replay.repl26a")
        d = map26a.decode(b, 14)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        json.dump(genmap.entry(d, name, name=name, theme=genmap.theme_of(d["theme"]), champs=d["champs_per_team"]), open(full, "w"), separators=(",", ":"))
    return rel


def build(mid, labels, tag=""):
    row = json.loads(call("matches", "show", mid, "--json"))
    row = next(m for m in row.get("matches", [row]) if m.get("matchId", mid) == mid)
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "s.json")
        call("matches", "summary", mid, "--json", "-o", path)
        s = json.load(open(path))
    side = {t["side"]: t for t in row["teams"]}
    teams = []
    for key, name in (("a", "teamA"), ("b", "teamB")):
        t = side[key]
        total = next(x["submittedGems"] for x in s["teams"] if x["team"] == name)
        line = next(x["runs"] for x in s["teamTimelines"] if x["owner"] == name and x["metric"] == "submittedGems")
        teams.append({"name": t["name"], "us": t["name"] == US, "result": t["result"], "gems": int(total), "race": steps(line)})
    champs = []
    for c in s["champions"]:
        m = c["metrics"]
        carried = next(x["runs"] for x in s["championTimelines"] if x["owner"]["id"] == c["id"] and x["metric"] == "gems")
        champs.append({"name": c["name"], "team": 0 if c["team"] == "teamA" else 1, "tributed": int(m["submittedGems"]), "collected": int(m["collectedGems"]),
                       "gold": int(m["earnedGold"]), "kills": int(m["kills"]), "deaths": int(m["deaths"]), "bag": steps(carried)})
    events = []
    for e in s["events"]:
        if e["kind"] not in KINDS or e["owner"].get("kind") != "champion":
            continue
        for x in e["entries"]:
            events.append([x["timestamp"]["round"], KINDS.index(e["kind"]), e["owner"]["id"], x["x"], x["y"], int(float(x.get("value") or 0))])
    events.sort()
    game = {"id": mid, "map": row["map"], "mapfile": map_file(mid, row["map"]).replace(os.sep, "/"), "label": labels.get(mid, {}).get("label", "Ladder"), "rounds": s["match"]["roundsCompleted"], "end": row.get("endReason", ""), "w": s["match"]["width"], "h": s["match"]["height"],
            "teams": teams, "champs": champs, "kinds": KINDS, "events": events}
    json.dump(game, open(os.path.join(OUT, "games", mid + ".json"), "w"), separators=(",", ":"))
    us = next(t for t in teams if t["us"]); them = next(t for t in teams if not t["us"])
    lab = labels.get(mid, {})
    return {"id": mid, "map": row["map"], "label": game["label"], "tag": tag, "series": lab.get("series", "Ladder games"), "seriesScore": lab.get("score", ""), "order": lab.get("order", 99), "foe": them["name"], "result": us["result"], "score": [us["gems"], them["gems"]], "rounds": game["rounds"], "size": len(champs) // 2}


def main(ids):
    os.makedirs(os.path.join(OUT, "games"), exist_ok=True)
    labels = finals_labels()
    index = [build(*((i.split("=", 1) + [""])[:2][0:1] + [labels] + (i.split("=", 1) + [""])[1:2])) for i in ids]
    index.sort(key=lambda g: g["order"])
    json.dump({"games": index}, open(os.path.join(OUT, "games.json"), "w"), indent=1)
    for g in index:
        print(g["map"], "v", g["foe"], g["result"], g["score"])


if __name__ == "__main__":
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    main(sys.argv[1:])
