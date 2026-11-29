"""The draft as a function: GET /api/draft?map=00anvil  or  /api/draft?fam=w_twisty&seed=123
returns the order the final version of nova picks its team on that map, and with it "why": the record of that draft
(each champion's value and what moved it, the swap rules with this map's numbers, how each pick got its seat).

It plays one real game of the compiled bot against itself with the official cambc runner and reads the picks from the
replay. Nothing is stored on the server: the page caches each answer in the browser.

Pieces, all inside api/ so the Vercel function is self-contained:
  _bot/nova.zip      the compiled bot (scripts/build_bot.py makes it)
  _bot/nova_why.zip  the same bot keeping a record of its draft (scripts/build_why.py --zip). It is the one that plays:
                     picks and record come from one game. Without it nova.zip plays and "why" is left out
  _official/*.map26a the official maps, as pulled from the platform
  _gen/              the map generators (scripts/sync_gen.py)
The cambc runner itself is not shipped. It is taken from CAMBC_BIN or a local install, or else downloaded once per
server instance from PyPI, its official home, into /tmp.
"""
import glob
import io
import json
import os
import random
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
import zipfile
from http.server import BaseHTTPRequestHandler
from urllib.parse import parse_qs, urlparse

_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, _HERE)
import genmap  # noqa: E402
import map26a  # noqa: E402  (on the path through genmap)
sys.path.insert(0, os.path.join(_HERE, "_bot"))
import whyread  # noqa: E402  (beside the bot whose prints it reads: a module in api/ itself would be served as a function)
from genmap import G, NF, W  # noqa: E402

BOT = os.path.join(_HERE, "_bot", "nova.zip")
WHY = os.path.join(_HERE, "_bot", "nova_why.zip")  # the same bot with its draft printing its reasons (scripts/build_why.py --zip)
OFFICIAL = os.path.join(_HERE, "_official")
CAMBC_VERSION = "5.0.1"
FILECODE = {G.WOLF: 0, G.ELK: 1, G.GEM: 2, G.GOLD: 3, G.MONO: 4, G.GOLEM: 5}


def cambc_bin():
    """Path of a cambc runner, downloading the official wheel into /tmp when none is installed."""
    cached = os.path.join(tempfile.gettempdir(), "nova-cambc-" + CAMBC_VERSION, "cambc")
    repo = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", ".venv", "bin", "cambc")  # made by `make setup`
    for p in (os.environ.get("CAMBC_BIN"), repo, shutil.which("cambc"), cached):
        if p and os.path.exists(p):
            return p
    meta = json.load(urllib.request.urlopen("https://pypi.org/pypi/cambc/%s/json" % CAMBC_VERSION, timeout=20))
    url = next(u["url"] for u in meta["urls"] if "manylinux" in u["filename"] and "x86_64" in u["filename"])
    os.makedirs(os.path.dirname(cached), exist_ok=True)
    with zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(url, timeout=120).read())) as z:
        name = next(n for n in z.namelist() if n.endswith("/scripts/cambc"))
        with z.open(name) as src, open(cached + ".part", "wb") as dst:
            shutil.copyfileobj(src, dst)
    os.chmod(cached + ".part", 0o755)
    os.replace(cached + ".part", cached)
    return cached


def picks_of(replay_bytes):
    """Both teams' picks, in order: after the embedded map come 9-byte draft records (04 01, u32 pick, ff 03 00),
    alternating team A and team B."""
    b = replay_bytes
    i = 14 + map26a.decode(b, 14)["length"] + 4
    out = []
    while b[i:i + 2] == b"\x04\x01" and b[i + 6:i + 9] == b"\xff\x03\x00":
        out.append(int.from_bytes(b[i + 2:i + 6], "little"))
        i += 9
    return out[0::2], out[1::2]


def run(mapfile, botzip=BOT):
    """Plays a bot against itself on a map file. -> (team A's picks, or None when the two seats disagree; what team A printed)."""
    work = tempfile.mkdtemp(prefix="nova-draft-")
    try:
        bot = dict(path=botzip, language="cpp", name="nova")
        job = dict(apiVersion=1, id="draft", teamA=bot, teamB=bot, map=mapfile, replay=os.path.join(work, "r.zip"))
        open(os.path.join(work, "job.jsonl"), "w").write(json.dumps(job) + "\n")
        env = dict(os.environ, HOME=os.environ.get("HOME") or work, CAMBC_CACHE=os.path.join(tempfile.gettempdir(), "nova-cambc-cache"))
        subprocess.run([cambc_bin(), "run-batch", "--jsonl", os.path.join(work, "job.jsonl"), "--release"],
                       cwd=work, env=env, capture_output=True, text=True, timeout=50)
        if not os.path.exists(job["replay"]):
            log = os.path.join(work, "r.error.log")
            raise RuntimeError(open(log).read()[-200:] if os.path.exists(log) else "the runner produced no replay")
        z = zipfile.ZipFile(job["replay"])
        a, b = picks_of(z.read("replay.repl26a"))
        return (a if a == b else None), (z.read("team-a.stdout").decode("utf-8", "replace") if "team-a.stdout" in z.namelist() else "")
    finally:
        shutil.rmtree(work, ignore_errors=True)


def draft_on(mapfile):
    """-> (team A's picks or None, the record of that draft or None), from one game. The bot that plays is the copy that keeps a
    record of its draft (layout: scripts/build_why.py): it appends numbers to a list while it drafts and prints the list as the
    turn ends, so the picks and the record come out of the same game. build_why.py checks that copy against the real bot on
    every official map and every saved family example. Only if the copy is missing, or its record cannot be read, does the
    real bot play, and then there is no record."""
    if os.path.exists(WHY):
        picks, text = run(mapfile, WHY)
        rec = whyread.read(text) if picks else None
        if rec and rec[1] == picks:
            return picks, rec[0]
    return run(mapfile)[0], None


def encode_model(m, theme, bush=True):
    """A generated map as .map26a bytes. Bush clusters are 4-connected and numbered in row order, as official maps are."""
    d = genmap.decoded_of_model(m)
    if not bush:
        d["bush"] = set()
    ids, n = {}, 0
    for p in sorted(d["bush"], key=lambda p: (p[1], p[0])):
        if p in ids:
            continue
        n += 1
        st = [p]
        ids[p] = n
        while st:
            x, y = st.pop()
            for q in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if q in d["bush"] and q not in ids:
                    ids[q] = n
                    st.append(q)
    # The layers after the bush clusters are what blocks sight, one more than there are clusters: layer 0 is every wall and
    # bush tile, and layer k is the same without bush cluster k, because a champion standing in a bush sees through its own
    # bush. Rebuilt this way, all 170 official maps re-encode byte for byte. (They were written as five empty layers, so the
    # engine refused any map with five or more bush clusters and nothing blocked sight on the ones it took.)
    block = set(d["wall"]) | set(d["bush"])
    sight = [block] + [block - {p for p, i in ids.items() if i == k} for k in range(1, n + 1)]
    d.update(theme=theme, ground=sight, bush_cluster_ids=ids, spawnA_rect=tuple(m.spawn),
             stored_camps=[(FILECODE[t], x, y) for x, y, t in G.spec_of(m)["camps"]])
    return map26a.encode(d)


def draft_official(name):
    path = os.path.join(OFFICIAL, os.path.basename(name) + ".map26a")
    if not os.path.exists(path):
        raise KeyError(name)
    picks, why = draft_on(path)
    return picks, True, why


def draft_generated(fam, seed):
    """-> (picks, bush kept?). The retry without bush is a leftover: the engine used to refuse our maps with five or more
    bush clusters, until encode_model wrote the sight layers properly. It is kept as a fallback."""
    rec = W.recipe(fam, random.Random(seed))
    m = NF.make(rec.pop("wbase"), seed, rec) if fam in W.NF_BASE else W.make(fam, seed, rec)
    theme = map26a.load(sorted(glob.glob(os.path.join(OFFICIAL, "*.map26a")))[0])["theme"]
    work = tempfile.mkdtemp(prefix="nova-map-")
    try:
        for bush in (True, False):
            path = os.path.join(work, "%s_%d_%d.map26a" % (fam, seed, bush))  # a fresh name each time: the runner caches by path
            open(path, "wb").write(encode_model(m, theme, bush))
            try:
                picks, why = draft_on(path)
                return picks, bush, why
            except RuntimeError:
                continue
        return None, False, None
    finally:
        shutil.rmtree(work, ignore_errors=True)


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        q = parse_qs(urlparse(self.path).query)
        t0 = time.time()
        try:
            if "map" in q:
                picks, bush, why = draft_official(q["map"][0])
            elif q.get("fam", [""])[0] in genmap.FAMILIES and "seed" in q:
                picks, bush, why = draft_generated(q["fam"][0], int(q["seed"][0]))
            else:
                return self._send(400, dict(error="give map=NAME, or fam=FAMILY and seed=N"))
        except KeyError:
            return self._send(404, dict(error="unknown official map"))
        except Exception as e:
            return self._send(502, dict(error="the draft could not be run", detail=str(e)[:200]))
        if picks is None:
            return self._send(502, dict(error="the runner refused this map"))
        out = dict(picks=picks, bush=bush, ms=round(1000 * (time.time() - t0)))
        if why:
            out["why"] = why
        self._send(200, out, cache="public, max-age=86400")

    def _send(self, code, obj, cache="no-store"):
        body = json.dumps(obj, separators=(",", ":")).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", cache)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *a):
        pass
