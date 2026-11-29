#!/usr/bin/env python3
"""Why nova picks what it picks on each official map: ask the bot itself.

    python3 -I site/scripts/build_why.py [--workspace DIR] [--keep] [--zip | --zip-only]

The draft's reasons are not in a replay, so this makes a copy of the final bot whose draft keeps a record of itself,
plays it against itself once on every official map and on every saved example of our own map families with the native
engine (tools/cxe/engine.py), and writes the record into data/pool/<map>.json and data/maps/<family>.json as "why". The
copy differs from bots/nova_v919 only in this: during a draft turn it appends numbers to a list, and as the turn's
function returns it prints the list. On every map its picks are checked against the real bot's; one difference stops the
run.

    "why": {
      "k":     team size,
      "x":     the nine measurements champion values move with, as the bot computed them (mapfeat.cc), in the order of N9 below,
      "z":     the same, clipped and standardised: 0 is the average map of the fit, 1 is one standard deviation above,
      "prism": 1 when Prism's carry plan is viable here (she is then picked first),
      "c":     { champion id: [value, table value for this team size, [[measurement, points], ...], [[term, points], ...]] }
               the value in percentage points a slot, what each measurement added, and what each named term added,
      "p":     one entry a pick, in pick order: [champion id, how, champion it replaced or -1, [[stat, value, low, high], ...]]
               how: "" for a champion of the best lineup by value; else the rule that seated it. A stat is one of the
               thirteen map numbers a swap rule tests (data/pool/*.json "draft"), with the band the rule fires in.
      "plan":  the best lineup by value, before any swap rule (champion ids),
      "lost":  { champion id: [how, the champion that took its seat, [[stat, value, low, high], ...]] } for a champion of that
               lineup a rule unseated,
      "r":     every swap rule on the map's numbers that is switched on here, in the bot's order of priority:
               [champion that leaves, champion that comes, 1 if its band holds on this map, [[stat, value, low, high], ...]]
               (no stats: a standing rule with no test of the map).
    }

--workspace is a cambc workspace with a current SDK (default: the repo, after `make setup`); the copy is built in its
bots/ folder as nova_why, beside a copy of the real bot if the workspace has none, and both are removed afterwards unless
--keep is given.

--zip also compiles the copy into api/_bot/nova_why.zip, which the draft function (api/draft.py) runs for generated maps so
they get the same record; --zip-only does only that.
"""
import concurrent.futures
import glob
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
SITE = os.path.abspath(os.path.join(HERE, ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "cxe"))
sys.path.insert(0, os.path.join(ROOT, "tools", "lab"))
sys.path.insert(0, os.path.join(SITE, "api", "_bot"))
from whyread import read  # noqa: E402

N9 = ["gem_rate", "gold_rate", "groups", "length", "attackers", "altar_walk", "trip", "solo", "splash"]


LABELS = ["fixed", "vesper_gold", "willow_golem", "ci_centre", "dash_profit", "dash_time", "vendetta_chain", "gold_free", "gem_heavy", "no_altar", "out"]
SWAPS = ["vesper_marcella", "cell", "one_source", "prism_first", "marcella_for_ryth", "hold", "gold_form", "no_carry", "fallback"]


def instrument(src):
    """Make the draft keep a record of itself. During the turn the copy only appends numbers to a list (a few stores each);
    the list is printed once, as the draft turn function returns, after the pick has been made and the draft's own work is
    done. So nothing the draft decides can depend on the printing. Every anchor must be found exactly once, or the bot's
    code has changed and this needs a look."""
    def edit(name, pairs):
        p = os.path.join(src, name)
        s = io.open(p, encoding="utf-8").read()
        for a, b in pairs:
            if s.count(a) != 1:
                raise SystemExit("%s: expected one %r, found %d" % (name, a[:80], s.count(a)))
            s = s.replace(a, b)
        io.open(p, "w", encoding="utf-8", newline="\n").write(s)

    p = os.path.join(src, "draft_internal.h")
    s = io.open(p, encoding="utf-8").read()
    io.open(p, "w", encoding="utf-8", newline="\n").write(s + r"""
// ---- the draft's record of itself (site/scripts/build_why.py; not in the real bot) ----
#include <cstdio>
namespace nova::drafting {
struct WhyRec { int tag, a, b, c, d; float v; };
inline WhyRec why_buf[768];
inline int why_n = 0;
inline void why_add(int tag, int a = 0, int b = 0, int c = 0, int d = 0, float v = 0.0f)
{
	if (why_n < 768)
		why_buf[why_n++] = WhyRec{ tag, a, b, c, d, v };
}
inline void why_dump() // everything kept this turn, as text, then forgotten
{
	static const char* const L[] = { %s };
	static const char* const W[] = { %s };
	for (int i = 0; i < why_n; ++i)
	{
		const WhyRec& r = why_buf[i];
		const double v = static_cast<double>(r.v);
		switch (r.tag)
		{
		case 1: std::printf("WHYB %%d %%d %%d\n", r.a, r.b, r.c); break;
		case 2: std::printf("WHYX %%d %%.5f %%.5f\n", r.a, v, static_cast<double>(why_buf[i + 1].v)); ++i; break; // the measurement, then its standardised value in the next record
		case 4: std::printf("WHYA %%d %%.4f\n", r.a, v); break;
		case 5: std::printf("WHYS %%d %%d %%.4f\n", r.a, r.b, v); break;
		case 6: std::printf("WHYD %%s %%d %%.4f\n", L[r.a], r.b, v); break;
		case 7: std::printf("WHYE %%d\n", r.a); break;
		case 8: std::printf("WHYV %%d %%.4f\n", r.a, v); break;
		case 9: std::printf("WHYP %%d %%d %%d\n", r.a, r.b, r.c); break;
		case 10: std::printf("WHYW %%s %%d %%d\n", W[r.a], r.b, r.c); break;
		case 11: std::printf("WHYK %%d\n", r.a); break;
		case 12: // a rule that applied, or (15) one line of the list of rules: its stats follow as records of tag 13
		case 15:
			if (r.tag == 12)
				std::printf("WHYC %%d %%d", r.a, r.b);
			else
				std::printf("WHYT %%d %%d %%d %%d %%d", r.a, r.b, r.c, r.d / 16 - 1, r.d %% 16 - 1);
			while (i + 1 < why_n && why_buf[i + 1].tag == 13)
			{
				++i;
				std::printf(" %%d %%d %%d %%d", why_buf[i].a, why_buf[i].b, why_buf[i].c, why_buf[i].d);
			}
			if (r.tag == 15)
				std::printf(" | %%d", r.v > 0.5f ? 1 : 0);
			std::printf("\n");
			break;
		default: break;
		}
	}
	why_n = 0;
	std::fflush(stdout);
}
} // namespace nova::drafting
""" % (", ".join('"%s"' % x for x in LABELS), ", ".join('"%s"' % x for x in SWAPS)))

    mark = lambda label: "\twhy_mark(%d);\n" % LABELS.index(label)
    edit("draft_values.cc", [
        ("void set_values(bool map_term)\n{\n", """std::array<float, NC> why_prev{};
void why_mark(int label) // the change in each champion's value since the last mark
{
	for (int c = 0; c < NC; ++c)
	{
		const float d = S.base[static_cast<std::size_t>(c)] - why_prev[static_cast<std::size_t>(c)];
		if (d > 0.0005f || d < -0.0005f)
			why_add(6, label, c, 0, 0, d);
		why_prev[static_cast<std::size_t>(c)] = S.base[static_cast<std::size_t>(c)];
	}
}
void set_values(bool map_term)
{
"""),
        ("\tS.cov = dv3::COV_B0[S.ki] + dv3::COV_B1[S.ki] * S.z[dv3::F_LEN];\n", """\tS.cov = dv3::COV_B0[S.ki] + dv3::COV_B1[S.ki] * S.z[dv3::F_LEN];
	why_add(1, S.map_term ? 1 : 0, S.tier, S.k);
	for (int f = 0; f < dv3::NF; ++f)
	{
		why_add(2, f, 0, 0, 0, S.mf.x[static_cast<std::size_t>(f)]);
		why_add(3, f, 0, 0, 0, S.z[static_cast<std::size_t>(f)]);
	}
	for (int c = 0; c < NC; ++c)
	{
		why_add(4, c, 0, 0, 0, dv3::A[S.tier][S.ki][c]);
		for (int f = 0; f < dv3::NF; ++f)
			if (dv3::B[S.tier][c][f] != 0.0f)
				why_add(5, c, f, 0, 0, dv3::B[S.tier][c][f] * S.z[static_cast<std::size_t>(f)]);
		why_prev[static_cast<std::size_t>(c)] = S.base[static_cast<std::size_t>(c)];
	}
"""),
        ("\t\tS.base[MA] -= DRAFT_MA_PP;\n", "\t\tS.base[MA] -= DRAFT_MA_PP;\n" + mark("fixed")),
        ("\t\tS.base[VV] += vesper_layer::draft_gold(S.z[dv3::F_GOLD_RATE]);\n", "\t\tS.base[VV] += vesper_layer::draft_gold(S.z[dv3::F_GOLD_RATE]);\n" + mark("vesper_gold")),
        ("\t\tS.base[WI] -= DRAFT_WI_PP;\n", "\t\tS.base[WI] -= DRAFT_WI_PP;\n" + mark("fixed")),
        ("\t\tif (S.dr_ok)\n", mark("willow_golem") + "\t\tif (S.dr_ok)\n"),
        ("\t\t\tS.base[CI] += ci;\n", "\t\t\tS.base[CI] += ci;\n" + mark("ci_centre")),
        ("\t\t\t// DTM bit 2: where walking anywhere important is slow and a dash is far faster, dash kits replace walkers. Ren takes no part;\n", mark("dash_profit") + "\t\t\t// DTM bit 2: where walking anywhere important is slow and a dash is far faster, dash kits replace walkers. Ren takes no part;\n"),
        ("\t\t\t// Vendetta kills a cluster (120 HP) per hit once upgraded (one per turn at base: attack, reset, attack) and each\n", mark("dash_time") + "\t\t\t// Vendetta kills a cluster (120 HP) per hit once upgraded (one per turn at base: attack, reset, attack) and each\n"),
        ("\t\t\tS.base[VE] += ve;\n", "\t\t\tS.base[VE] += ve;\n" + mark("vendetta_chain")),
        ("\t\t// C&I's flat draft value (CIM bit 2: + CIM_PP10 / 10 pp), except on one-pack maps (CIMG).\n", mark("gold_free") + "\t\t// C&I's flat draft value (CIM bit 2: + CIM_PP10 / 10 pp), except on one-pack maps (CIMG).\n"),
        ("\t\t// Gem-heavy maps with gold only; everywhere else the values above stand.\n", mark("fixed") + "\t\t// Gem-heavy maps with gold only; everywhere else the values above stand.\n"),
        ("\t\t// Where her carry plan pays, pick() takes Prism first and set_terms wants a tank beside her.\n", mark("gem_heavy") + "\t\t// Where her carry plan pays, pick() takes Prism first and set_terms wants a tank beside her.\n"),
        ("\t// MCT: smooth terms from the camp groups, after the other hand terms. Then the chosen strategy's additive pick biases (strategy.h;\n", mark("no_altar") + "\t// MCT: smooth terms from the camp groups, after the other hand terms. Then the chosen strategy's additive pick biases (strategy.h;\n"),
        ("\t// A pick that reaches none of the map's resources is a null pick: value 0 (its fitted value only orders the null picks, a follower\n", mark("fixed") + "\t// A pick that reaches none of the map's resources is a null pick: value 0 (its fitted value only orders the null picks, a follower\n"),
        ("\tS.values = true;\n}", """\twhy_mark(%d);
	why_add(7, S.pz_viable ? 1 : 0);
	for (int c = 0; c < NC; ++c)
		why_add(8, c, 0, 0, 0, S.base[static_cast<std::size_t>(c)]);
	S.values = true;
}""" % LABELS.index("out")),
    ])
    calls = [("swap_vesper_for_marcella(d);", "vesper_marcella"), ("swap_by_cell_table(d);", "cell"), ("exchange_by_cell_table(d);", "cell"),
             ("ohd_swap(d); // OHD (b1829): one-source heavy maps", "one_source"), ("force_prism_first(d);", "prism_first"),
             ("marcella_for_forced_ryth(d);", "marcella_for_ryth"), ("hold_override_in_plan(d);", "hold"), ("vgf_pick(d, vgf_real); // VGF bit 1", "gold_form"), ("ncf_pick(d); // NCF", "no_carry")]
    first = "\t" + calls[0][0] + "\n"
    edit("draft_turn.cc", [("void play_draft()\n{\n", "void play_draft()\n{\n\tstruct WhyOut { ~WhyOut() { why_dump(); } } why_out; // the record goes out as this turn's function returns: the pick is made and the draft's work is done\n"),
                           (first, "\tint why_c = d.choice;\n\tunsigned why_m = d.top_m;\n\twhy_add(9, static_cast<int>(d.have), static_cast<int>(d.top_m), d.choice);\n"
                                   "\tauto why_w = [&](int n) { if (d.choice != why_c || d.top_m != why_m) { why_add(10, n, d.choice, static_cast<int>(d.top_m)); why_c = d.choice; why_m = d.top_m; } };\n" + first)]
         + [("\t" + c + "\n", "\t" + c + "\n\twhy_w(%d);\n" % SWAPS.index(n)) for c, n in calls]
         + [("\tint picked = try_pick(d.choice, d.have) ? d.choice : -1;\n", "\twhy_w(%d);\n\tint picked = try_pick(d.choice, d.have) ? d.choice : -1;\n\twhy_add(11, picked);\n" % SWAPS.index("fallback"))])
    edit("draft_memory.cc", [
        ("\t\t\tif (hf && !ht && !dash_term_keeps(from, to))\n\t\t\t\treturn code;\n", """\t\t\tif (hf && !ht && !dash_term_keeps(from, to))
			{
				why_add(12, from, to); // the rule that applies: who leaves, who comes, and each stat it tested with its band
				for (int j = 0; j < 2; ++j)
					if (c[1 + 3 * j] > 0)
						why_add(13, static_cast<int>(c[1 + 3 * j]), static_cast<int>(swap_feature(c[1 + 3 * j], m, area)), static_cast<int>(c[2 + 3 * j]), static_cast<int>(c[3 + 3 * j]));
				return code;
			}
"""),
        ("int draft_swap_cell_code(std::uint16_t eff, bool pzv, int k0 = 0, int k1 = DSW_N, const volatile int* tab = DSW_TAB)\n{\n\tif (!M.done())\n\t\treturn 0;\n\tconst MapTotals m = map_totals();\n\tconst long area = static_cast<long>(G.w) * G.h;\n",
         """static void why_rules(const volatile int* t, int n, int id, const MapTotals& m, long area) // every rule of one table: on or off here, who leaves, who comes, each stat with its band, and whether the band holds
{
	for (int k = 0; k < n; ++k)
	{
		const volatile int* c = &t[2 + 7 * k];
		int on = (t[1] >> k & 1) && c[0] != 0;
		if (id == 0 && ((k >= 2 && k <= 5 && one_pack()) || k == 3))
			on = 0;
		const int code = c[0], from = (code & 15) - 1, to = (code >> 4 & 15) - 1;
		if (to >= 0 && to < NC && (NRN_OUT >> to & 1))
			on = 0;
		bool ok = true;
		const int at = why_n;
		why_add(15, id, k, on, (from + 1) * 16 + (to + 1));
		for (int j = 0; j < 2; ++j)
		{
			const int f = c[1 + 3 * j];
			if (f <= 0)
				continue;
			const long v = swap_feature(f, m, area);
			ok = ok && v >= c[2 + 3 * j] && v <= c[3 + 3 * j];
			why_add(13, f, static_cast<int>(v), static_cast<int>(c[2 + 3 * j]), static_cast<int>(c[3 + 3 * j]));
		}
		if (at < 768)
			why_buf[at].v = ok ? 1.0f : 0.0f;
	}
}
int draft_swap_cell_code(std::uint16_t eff, bool pzv, int k0 = 0, int k1 = DSW_N, const volatile int* tab = DSW_TAB)
{
	if (!M.done())
		return 0;
	const MapTotals m = map_totals();
	const long area = static_cast<long>(G.w) * G.h;
	static bool why_listed = false;
	if (!why_listed)
	{
		why_listed = true;
		why_rules(DSW_TAB, DSW_N, 0, m, area);
		why_rules(DXC_TAB, DXC_N, 1, m, area);
	}
"""),
    ])


def drop_log(path):
    """The compiler puts its build.log in the bundle and leaves a compile.log beside it, and both name this machine's paths.
    Nothing reads either (the runner takes manifest.json and bot.wasm), so the first is taken out of the bundle and the second
    is removed; the other files keep their bytes and their fixed dates."""
    with zipfile.ZipFile(path) as z:
        keep = [(i, z.read(i.filename)) for i in z.infolist() if i.filename != "build.log"]
    with zipfile.ZipFile(path + ".part", "w") as z:
        for i, data in keep:
            z.writestr(i, data, compress_type=i.compress_type)
    os.replace(path + ".part", path)
    beside = os.path.join(os.path.dirname(path), "compile.log")
    if os.path.exists(beside):
        os.remove(beside)


def bundle(ws, out):
    """Compile the copy into a bundle the cambc runner takes, as scripts/build_bot.py does for the real bot."""
    cambc = os.environ.get("CAMBC_BIN") or os.path.join(ROOT, ".venv", "bin", "cambc")
    tools = [os.path.dirname(p) for pat in ("cmake-*/bin/cmake", "ninja-*/ninja") for p in glob.glob(os.path.expanduser("~/.cache/cambc/" + pat))]
    env = dict(os.environ, PATH=os.pathsep.join(tools + [os.environ["PATH"]]))
    with tempfile.TemporaryDirectory() as tmp:
        src = os.path.join(tmp, "src.zip")
        subprocess.run([cambc, "bundle", "nova_why", "--output", src], cwd=ws, check=True)
        if os.path.exists(out):
            os.remove(out)
        subprocess.run([cambc, "compile-job", "--input", src, "--language", "cpp", "--output", out], cwd=ws, env=env, check=True)
    drop_log(out)
    print("wrote", out, os.path.getsize(out), "bytes")


def main():
    ws = os.path.abspath(sys.argv[sys.argv.index("--workspace") + 1]) if "--workspace" in sys.argv else ROOT
    os.environ.setdefault("RDEC_CACHE", os.path.join(tempfile.gettempdir(), "nova-site-rdec"))
    os.makedirs(os.environ["RDEC_CACHE"], exist_ok=True)
    import engine  # noqa: E402
    import replay  # noqa: E402
    copy = os.path.join(ws, "bots", "nova_why")
    if os.path.exists(copy):
        raise SystemExit("%s is in the way: remove it first" % copy)
    shutil.copytree(os.path.join(ROOT, "bots", "nova_v919"), copy, ignore=shutil.ignore_patterns(".cambc", "build*"))
    real_dir, real_made = os.path.join(ws, "bots", "nova_v919"), False
    if not os.path.isdir(real_dir):  # the real bot builds in the same workspace, so both use the same SDK
        shutil.copytree(os.path.join(ROOT, "bots", "nova_v919"), real_dir, ignore=shutil.ignore_patterns(".cambc", "build*"))
        real_made = True
    try:
        instrument(os.path.join(copy, "src"))
        if "--zip" in sys.argv or "--zip-only" in sys.argv:
            bundle(ws, os.path.join(SITE, "api", "_bot", "nova_why.zip"))
            if "--zip-only" in sys.argv:
                return
        host, why, real = engine.build_host(), engine.build_bot(copy), engine.build_bot(real_dir)
        work = tempfile.mkdtemp(prefix="nova-why-")
        jobs = [("pool", os.path.basename(mp)[:-7], 0, mp) for mp in sorted(glob.glob(os.path.join(SITE, "api", "_official", "*.map26a")))]
        # our own families: each saved example is made again from its family and seed, exactly as the draft function makes it
        sys.path.insert(0, os.path.join(SITE, "api"))
        import random
        import draft as api  # noqa: E402
        theme = api.map26a.load(jobs[0][3])["theme"]
        skipped = []
        for fp in sorted(glob.glob(os.path.join(SITE, "data", "maps", "*.json"))):
            fam = os.path.basename(fp)[:-5]
            for i, sm in enumerate(json.load(io.open(fp, encoding="utf-8"))["maps"]):
                try:
                    rec = api.W.recipe(fam, random.Random(sm["seed"]))
                    model = api.NF.make(rec.pop("wbase"), sm["seed"], rec) if fam in api.W.NF_BASE else api.W.make(fam, sm["seed"], rec)
                    path = os.path.join(work, "%s_%d.map26a" % (fam, sm["seed"]))
                    open(path, "wb").write(api.encode_model(model, theme, True))
                    jobs.append(("maps", fam, i, path))
                except Exception as e:  # a family whose generator no longer makes this seed
                    skipped.append("%s %d: %s" % (fam, sm["seed"], str(e)[:60]))

        def one(job):
            kind, name, i, mp = job
            got, prefix0 = {}, os.path.join(work, "%s-%s-%d" % (kind, name, i))
            for tag, bot in (("why", why), ("real", real)):
                prefix = prefix0 + "-" + tag
                r = subprocess.run([host, bot, bot, mp, prefix, "--statistics", prefix + ".json"], capture_output=True, text=True, env=dict(os.environ, CXE_STDOUT="1"))
                if r.returncode or not os.path.exists(prefix + ".repl26a"):
                    got["error"] = (r.stdout + r.stderr)[-200:]
                    break
                got[tag] = replay.decode_bytes(open(prefix + ".repl26a", "rb").read())["draft"][0]
                if tag == "why":
                    got["text"] = open(prefix + ".team-a.stdout", errors="replace").read()
                for ext in (".json", ".repl26a", ".fuel.tsv", ".team-a.stdout", ".team-b.stdout"):
                    try:
                        os.remove(prefix + ext)
                    except OSError:
                        pass
            return job, got

        with concurrent.futures.ThreadPoolExecutor(engine.JOBS) as ex:
            res = list(ex.map(one, jobs))
        fams, done = {}, {"pool": 0, "maps": 0}
        for (kind, name, i, mp), got in res:
            if "error" in got:
                if kind == "pool":
                    raise SystemExit("%s: the game failed: %s" % (name, got["error"]))
                skipped.append("%s example %d: the engine refused it" % (name, i))
                continue
            if got["why"] != got["real"]:
                raise SystemExit("%s %d: the copy picks %r and the real bot %r: keeping the record changed the draft" % (name, i, got["why"], got["real"]))
            rec = read(got["text"])
            if not rec or rec[1] != got["real"]:
                raise SystemExit("%s %d: the record's picks %r do not match the game's %r" % (name, i, rec and rec[1], got["real"]))
            if kind == "pool":
                path = os.path.join(SITE, "data", "pool", name.replace("_", "-") + ".json")
                if not os.path.exists(path):
                    path = os.path.join(SITE, "data", "pool", name + ".json")
                m = json.load(io.open(path, encoding="utf-8"))
                m["why"] = rec[0]
                json.dump(m, io.open(path, "w", encoding="utf-8"), separators=(",", ":"), ensure_ascii=False)
            else:
                fams.setdefault(name, {})[i] = rec[0]
            done[kind] += 1
        for fam, recs in fams.items():
            path = os.path.join(SITE, "data", "maps", fam + ".json")
            d = json.load(io.open(path, encoding="utf-8"))
            for i, rec in recs.items():
                d["maps"][i]["why"] = rec
            json.dump(d, io.open(path, "w", encoding="utf-8"), separators=(",", ":"), ensure_ascii=False)
        print("%d official maps and %d family examples: the copy's picks match the real bot's on every one; \"why\" written to data/pool/ and data/maps/" % (done["pool"], done["maps"]))
        if skipped:
            print("%d family examples left without one:" % len(skipped), "; ".join(skipped[:6]))
    finally:
        if "--keep" not in sys.argv:
            shutil.rmtree(copy, ignore_errors=True)
            if real_made:
                shutil.rmtree(real_dir, ignore_errors=True)


if __name__ == "__main__":
    main()
