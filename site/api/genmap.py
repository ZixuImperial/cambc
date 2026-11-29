"""Live map generation: GET /api/genmap?fam=w_twisty[&seed=123] returns one freshly generated map as JSON.

Runs as a Vercel Python function. The generators are the team's own (tools/lab); site/scripts/sync_gen.py copies the
modules they need into api/_gen so the function is self-contained. Also imported by scripts/build_maps.py and
scripts/dev_server.py, so the bank, the local server and the live endpoint all produce the same format.
"""
import json
import os
import random
import sys
import time
from http.server import BaseHTTPRequestHandler
from urllib.parse import parse_qs, urlparse

_HERE = os.path.dirname(os.path.abspath(__file__))
for _p in (os.path.join(_HERE, "_gen"), os.path.join(_HERE, "..", "..", "tools", "lab")):
    if os.path.exists(os.path.join(_p, "genweird.py")):
        sys.path.insert(0, _p)
        break
import genweird as W  # noqa: E402
import genmaps as G  # noqa: E402
import genfam as NF  # noqa: E402
import mapfeat  # noqa: E402

POOLCAMP = {0: "w", 1: "e", 2: "g", 3: "d", 4: "M", 5: "L"}
SKIP = {"w_dashaltar", "w_dashgolem"}  # these two need the game engine to build
FAMILIES = [f for f in W.FAMS if f not in SKIP]


def hexcol(v):
    return "#%02x%02x%02x" % ((v >> 16) & 255, (v >> 8) & 255, v & 255)


def theme_of(b):
    """b = the 66-byte theme block of a .map26a file (offsets 6..71): 5 header bytes, 12 ground colours (u32 LE,
    0xRRGGBB), the flowers flag, 3 bush colours. Names follow the official map editor's 'Colours & foliage' panel."""
    u = lambda o: b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)  # noqa: E731
    names = ["grass", "hi", "shade", "nearwall", "dirt", "dirtdark", "dusty", "moss", "pebble", "slab", "flowerA", "flowerB"]
    t = {n: hexcol(u(5 + 4 * i)) for i, n in enumerate(names)}
    t["flowers"] = int(b[53])
    for i, n in enumerate(["bush", "bushmin", "bushmax"]):
        t[n] = hexcol(u(54 + 4 * i))
    return t


def draft_features(f):
    """The 13 features the draft's swap cells read (bots/nova_v919/src/draft.h), from a mapfeat.analyse row."""
    gems, gold, s2s, altd = f["gems"], f["gold"], f.get("s2s"), f.get("alt_d")
    num = lambda v: isinstance(v, (int, float))  # noqa: E731
    return dict(team=f["T"], area=f["W"] * f["H"], s2s=(s2s + 1 if num(s2s) else None), altars=f["alt"],
                altd=(altd if num(altd) else None), gold=gold, gpg=(round(100 * gold / gems) if gems else None),
                clu=round(100 * f["clu"]), heavy=round(100 * f["heavy"]), groups=f["grp"], hole=f["hole"], wall=f["wall"],
                bush=f["bush"], gems=gems)


def decoded_of_model(m):
    w = m.W
    tiles = lambda v: {(i % w, i // w) for i, t in enumerate(m.g) if t == v}  # noqa: E731
    x0, y0, x1, y1 = m.spawn
    sp_a = {(x, y) for x in range(x0, x1) for y in range(y0, y1)}
    code = {G.WOLF: 0, G.ELK: 1, G.GEM: 2, G.GOLD: 3, G.MONO: 4, G.GOLEM: 5}
    return dict(W=w, H=m.H, champs_per_team=m.T, symmetry=m.sym, wall=tiles(G.WALL), hole=tiles(G.HOLE),
                altar=tiles(G.ALTAR), bush=tiles(G.BUSH), spawnA=sp_a, spawnB={m.mir(x, y) for (x, y) in sp_a},
                camps={p: code[t] for p, t in m.camp.items()})


def rows_of(d):
    g = [["."] * d["W"] for _ in range(d["H"])]
    for key, ch in (("bush", "b"), ("wall", "#"), ("hole", "o"), ("altar", "A")):
        for x, y in d[key]:
            if x < d["W"] and y < d["H"]:
                g[y][x] = ch
    for x, y in d["spawnA"]:
        g[y][x] = "1"
    for x, y in d["spawnB"]:
        g[y][x] = "2"
    for (x, y), t in d["camps"].items():
        g[y][x] = POOLCAMP[t]
    return ["".join(r) for r in g]


def entry(d, label, **extra):
    """The site's map format from a decoded map: rows of tile characters plus the draft features."""
    # a camp can stand on a bush tile; the rows show the camp, so the bush under it is listed separately
    inbush = sorted([x, y] for (x, y) in d["camps"] if (x, y) in d["bush"])
    return dict(w=d["W"], h=d["H"], rows=rows_of(d), inbush=inbush, draft=draft_features(mapfeat.analyse(d, label)), **extra)


def make_one(fam, seed):
    """One map of a family from one seed. Raises when the seed misses the family's checks."""
    rec = W.recipe(fam, random.Random(seed))
    m = NF.make(rec.pop("wbase"), seed, rec) if fam in W.NF_BASE else W.make(fam, seed, rec)
    return entry(decoded_of_model(m), fam, seed=seed)


def generate(fam, seed=None, budget=8.0):
    """Tries seeds until one builds or the time budget runs out. -> (map or None, tries)."""
    rng = random.Random(seed if seed is not None else int.from_bytes(os.urandom(8), "big"))
    t0, tries = time.time(), 0
    while time.time() - t0 < budget:
        tries += 1
        s = seed if (seed is not None and tries == 1) else rng.randrange(1, 2 ** 31)
        try:
            return make_one(fam, s), tries
        except Exception:
            continue
    return None, tries


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        q = parse_qs(urlparse(self.path).query)
        fam = (q.get("fam") or [""])[0]
        if fam not in FAMILIES:
            return self._send(400, dict(error="unknown family", families=FAMILIES))
        try:
            raw = q["seed"][0].strip() if "seed" in q else None
            if raw is not None and not (raw.isascii() and raw.isdigit() and len(raw) <= 10 and int(raw) < 2 ** 31):
                raise ValueError(raw)  # digits only, 0 to 2,147,483,647
            seed = int(raw) if raw is not None else None
        except ValueError:
            return self._send(400, dict(error="seed must be an integer"))
        t0 = time.time()
        m, tries = generate(fam, seed)
        if m is None:
            return self._send(503, dict(error="no seed built in time, try again", tries=tries))
        m.update(fam=fam, tries=tries, ms=round(1000 * (time.time() - t0)))
        self._send(200, m, cache=seed is not None)

    def _send(self, code, obj, cache=False):
        body = json.dumps(obj, separators=(",", ":")).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "public, max-age=3600, s-maxage=604800" if cache else "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *a):
        pass
