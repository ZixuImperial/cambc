#!/usr/bin/env python3
"""Builds the map bank for the site: site/data/index.json, one file per family in site/data/maps/ and one file per
official map in site/data/pool/.
Family maps are drawn from the team's generators with fresh random seeds, so every run refreshes the bank.
Official maps are read from a directory freshly pulled from the platform (never from the repo's maps/ folder):
  cambc init --yes /tmp/official && python3 -I site/scripts/build_maps.py --pool /tmp/official/maps [--n 6]"""
import datetime
import json
import os
import random
import shutil
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "site", "api"))
import genmap  # noqa: E402
import map26a  # noqa: E402  (on the path through genmap)

DESC = {
 "w_spawnmono": "Gold-only clusters, and a group of 2 to 4 monoliths beside each spawn holds the only gems.",
 "w_heavygems": "Every gem sits in a heavy camp (golems, monoliths). All clusters are gold.",
 "w_gemonly": "Gem clusters only. No gold anywhere, so nobody can shop.",
 "w_centralmono": "One field of 6 to 14 monoliths at the centre.",
 "w_pocket": "Each spawn sits at the far end of a road maze 2 to 3 tiles wide.",
 "w_bushmaze": "A maze with 45 to 85% of the walkable floor covered in bush.",
 "w_tiny": "30 to 32 tiles a side, the smallest legal board.",
 "w_huge": "95 to 100 tiles a side with 6 to 12 camp groups.",
 "w_islands": "6 to 16 small islands reached only by dash or teleport crystal.",
 "w_hugefew": "80 to 100 a side, 10 to 16 groups, each far from the next.",
 "w_twisty": "A winding maze: the spawn-to-spawn walk is at least 3 times the straight distance.",
 "w_choke": "Corridors one tile wide, so champions block each other.",
 "w_farspawn": "No camp within 40 steps of either spawn.",
 "w_altpocket": "One shared central altar, half the time inside a walled pocket with a single gate.",
 "w_dangeronly": "Only elk and golem camps. No clusters.",
 "w_hoardtiny": "One hoard of 15 to 25 camps against many one-tile groups.",
 "w_nobush": "No bush tile at all.",
 "w_bushall": "Bush on 88 to 98% of the walkable floor.",
 "w_contact": "30 to 34 a side with the spawns at most 10 steps apart.",
 "w_altmany": "Eight or more altar tiles.",
 "w_fan": "One shared altar and 24 or more wolf-only groups.",
 "w_starve": "A big board with one shared altar and 10 to 80 gems on the whole map.",
 "w_midgems": "Gold near home, every gem group in the contested middle.",
 "w_inverted": "Spawns near the centre, every camp out at the edges and corners.",
 "w_thin": "A long thin board, 30 to 34 by 90 to 100, with the spawns far apart.",
 "w_holefield": "A checkerboard of holes over the open floor, so movement leans on dashes.",
 "w_campwall": "A wall band across the middle whose gaps are plugged by wolf and elk rows.",
 "w_homealtar": "An altar close to each spawn and no camp within 20 steps: a bank race.",
 "w_deadend": "A maze with no loops. Every branch is a dead end with rich camps in it.",
 "w_centralblob": "One central group of 15 to 40 camps holds every gem.",
 "w_5v5tiny": "Five a side on the minimum 30 by 30 board.",
 "w_goldrich": "Gold everywhere, gems scarce.",
 "w_goldstarve": "Gem clusters only, with at most 200 gold on the map.",
 "w_splitlane": "A wall band across the middle with 2 or 3 narrow open crossings.",
 "w_bushaltar": "Every altar is ringed by bush.",
 "w_microisles": "14 to 24 tiny islands with one group each.",
 "w_wardstarve": "A narrow maze whose floor is 92 to 99% bush, so vision is scarce.",
 "w_altarstarve": "One shared altar at least 25 steps from both spawns.",
 "w_campstarve": "A 40 to 60 board with only 3 to 5 groups.",
 "w_heavystarve": "One or two golem or monolith groups per side and nothing else.",
 "w_space": "One-wide corridors between walls three thick. Little floor, few routes.",
 "w_timestarve": "Only golems and monoliths, which take 80 and 150 rounds to respawn.",
 "w_spawnadj": "The two spawns sit 1 to 3 tiles apart.",
}


# What each family puts under pressure in a bot. Origins are from the generator's own notes.
STRESS = {
 "w_spawnmono": "Whether the team can take a 20,000-health camp early, and whether the draft notices that nothing else pays gems. Modelled on an unseen tournament map.",
 "w_heavygems": "Crew-up logic: no champion can earn a gem alone, so the team has to commit several bodies to one camp.",
 "w_gemonly": "Play with no shop. Item logic and gold values must not stall the bot when gold never arrives.",
 "w_centralmono": "A single contested prize in the middle: fight assessment and when to walk away.",
 "w_pocket": "Long forced routes: pathfinding cost in fuel, and recall decisions when home is far by foot.",
 "w_bushmaze": "Hidden enemies that block steps, ward placement, and fighting with almost no sight.",
 "w_tiny": "Constant contact with the enemy from the first rounds.",
 "w_huge": "Travel time dominates. Precomputed travel tables and fuel on a 100 by 100 board.",
 "w_islands": "Dash and teleport-crystal reach: camps and altars that walking never finds.",
 "w_hugefew": "Target choice when every trip is long and a wrong pick costs dozens of rounds.",
 "w_twisty": "Walking, mostly. Modelled on a tournament map where 76% of turns went on walking.",
 "w_choke": "Allies blocking each other in one-wide corridors, and turn order inside the team.",
 "w_farspawn": "A slow opening: the first capture is 40 steps away, so the opening pick matters.",
 "w_altpocket": "Banking at a single altar that is awkward to reach and easy to lock.",
 "w_dangeronly": "Camp damage: every camp hits back hard, so heals, tanks and Jungle items carry the economy.",
 "w_hoardtiny": "Valuing one huge group against many scraps, and splash damage on packed camps.",
 "w_nobush": "Open fights with nothing to hide in.",
 "w_bushall": "Vision scarcity everywhere: wards, bush fights and blocked steps.",
 "w_contact": "Early fights at the spawn. This is the band where one draft swap rule fires.",
 "w_altmany": "Altar choice and lock play when banks are everywhere.",
 "w_fan": "Many cheap groups and one altar: routing and banking queues. Modelled on a tournament map.",
 "w_starve": "Games decided by a few dozen gems, where one stolen bag wins. Modelled on a tournament map whose games ended near 250 tributed.",
 "w_midgems": "Every gem is contested, so the fight model decides the economy.",
 "w_inverted": "Teams start face to face and farm outward, away from each other.",
 "w_thin": "A long lane with far spawns: travel, and where the teams meet.",
 "w_holefield": "Movement that leans on dashes, and the dash-path rules.",
 "w_campwall": "The teams can only meet by clearing camps, so the middle is a race.",
 "w_homealtar": "A bank race: safe altars at home, with every camp far away.",
 "w_deadend": "Getting trapped: every rich camp sits at the end of a dead end.",
 "w_centralblob": "One enormous shared group: capture contests and reward sharing.",
 "w_5v5tiny": "Ten champions on the smallest board: crowding, turn order and fuel under contact.",
 "w_goldrich": "Lots of items and few gems: build choices and long fights over little score.",
 "w_goldstarve": "Almost no gold: starting stats decide fights, and carriers bank often.",
 "w_splitlane": "Two or three chokepoints between the halves: where to ward and where to hold.",
 "w_bushaltar": "Tributing next to bush: an unseen enemy can lock or stun the channel.",
 "w_microisles": "Many tiny islands: crystal purchases and a walking economy that barely exists.",
 "w_wardstarve": "Almost total fog: the bot acts on memory and wards.",
 "w_altarstarve": "A long walk to bank: how big a bag to carry before going.",
 "w_campstarve": "Very few camps: respawn timing, and denying the enemy's camps.",
 "w_heavystarve": "Only one or two heavy groups a side: commit the whole team or get nothing.",
 "w_space": "Little floor and few routes: path search cost and body blocking.",
 "w_timestarve": "Respawns of 80 and 150 rounds: timing the return, and idle time in between.",
 "w_spawnadj": "Fights from round one. Modelled on a ladder map whose spawns touch.",
}

def arg(name, default=None):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else default


def main():
    n, pool_dir = int(arg("--n", "6")), arg("--pool")
    if not pool_dir or not os.path.isdir(pool_dir):
        sys.exit("--pool DIR is required: a maps/ folder freshly pulled with `cambc init --yes DIR`")
    rng = random.Random(int.from_bytes(os.urandom(8), "big"))
    out = os.path.join(ROOT, "site", "data")
    for sub in ("maps", "pool"):
        shutil.rmtree(os.path.join(out, sub), ignore_errors=True)
        os.makedirs(os.path.join(out, sub))
    dump = lambda o, *p: json.dump(o, open(os.path.join(out, *p), "w"), separators=(",", ":"))  # noqa: E731
    pool, themes = [], []
    for f in sorted(x for x in os.listdir(pool_dir) if x.endswith(".map26a")):
        name = f[:-7]
        d = map26a.load(os.path.join(pool_dir, f))
        th = genmap.theme_of(d["theme"])
        if th not in themes:
            themes.append(th)
        dump(genmap.entry(d, name, name=name, theme=th, champs=d["champs_per_team"]), "pool", name + ".json")
        pool.append(name)
    fams = []
    for fam in genmap.FAMILIES:
        if fam not in DESC:
            continue
        got, t0, tries = [], time.time(), 0
        while len(got) < n and tries < n * 12 and time.time() - t0 < 120:
            tries += 1
            try:
                got.append(genmap.make_one(fam, rng.randrange(1, 2 ** 31)))
            except Exception:
                continue
        for m in got:
            m["theme"] = rng.choice(themes)
        secs = (time.time() - t0) / max(1, tries)
        print(f"{fam} {len(got)}/{tries} {secs:.2f}s per try", file=sys.stderr)
        if got:
            dump(dict(maps=got), "maps", fam + ".json")
            fams.append(dict(id=fam, name=fam[2:], desc=DESC[fam], stress=STRESS[fam], n=len(got)))
    dump(dict(built=datetime.datetime.utcnow().strftime("%Y-%m-%d"), families=fams, pool=pool, themes=themes), "index.json")
    print(len(fams), "families,", len(pool), "official maps", file=sys.stderr)


if __name__ == "__main__":
    main()
