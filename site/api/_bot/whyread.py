"""Read what the reason-printing copy of the bot wrote during its draft (scripts/build_why.py makes the copy; the layout of
the record is in that file's docstring). Used by build_why.py for the official maps and by the draft function for
generated ones."""
# the thirteen numbers a swap rule can test, by the bot's own index (draft_memory.cc swap_feature), as data/pool names them
STAT = {1: "team", 2: "area", 3: "s2s", 4: "altars", 5: "altd", 6: "gold", 7: "gpg", 8: "clu", 9: "heavy", 10: "groups", 11: "hole", 12: "wall", 13: "gems",
        14: "tsup", 15: "big", 16: "mid", 17: "tsup_own", 18: "no_altar"}  # 14-18: five more a second table of rules may test (draft.h)
OUT = (4, 8, 10)  # Stellar, Ren, Tavi: never drafted


def read(text):
    """What one team's draft printed -> the "why" record, without the picks' final check."""
    vals, turns, rules, cur = None, [], [], None
    text = text.replace("\x00", "")  # the cambc runner pads its copy of a bot's output with NUL bytes between turns
    for ln in text.splitlines():
        p = ln.split()
        if not p or not p[0].startswith("WHY"):
            continue
        t = p[0]
        if t == "WHYB":
            vals = dict(map_term=int(p[1]), k=int(p[3]), x=[0.0] * 9, z=[0.0] * 9, a=[0.0] * 12, s=[], d=[], v=[0.0] * 12, prism=0)
        elif t == "WHYX":
            vals["x"][int(p[1])], vals["z"][int(p[1])] = float(p[2]), float(p[3])
        elif t == "WHYA":
            vals["a"][int(p[1])] = float(p[2])
        elif t == "WHYS":
            vals["s"].append((int(p[1]), int(p[2]), float(p[3])))
        elif t == "WHYD":
            vals["d"].append((p[1], int(p[2]), float(p[3])))
        elif t == "WHYE":
            vals["prism"] = int(p[1])
        elif t == "WHYV":
            vals["v"][int(p[1])] = float(p[2])
        elif t == "WHYP":
            cur = dict(have=int(p[1]), plan=int(p[2]), choice=int(p[3]), ev=[], picked=None)
            turns.append(cur)
        elif t == "WHYC" and cur is not None:  # a rule that applied, in the order the bot asked
            n = [int(v) for v in p[1:]]
            cur["ev"].append(("C", n[0], n[1], [[STAT.get(n[i], "f%d" % n[i]), n[i + 1], n[i + 2], n[i + 3]] for i in range(2, len(n), 4)]))
        elif t == "WHYT":
            n = [int(v) for v in p[1:p.index("|")]]
            if n[2] and n[3] >= 0 and n[4] >= 0:
                rules.append([n[3], n[4], int(p[-1]), [[STAT.get(n[i], "f%d" % n[i]), n[i + 1], n[i + 2], n[i + 3]] for i in range(5, len(n), 4)]])
        elif t == "WHYW" and cur is not None:
            cur["ev"].append(("W", p[1], int(p[2]), int(p[3])))
        elif t == "WHYK" and cur is not None:
            cur["picked"] = int(p[1])
    if not vals or not turns:
        return None
    seat = {}  # champion -> [how, the one it replaced, the stats tested]
    for tn in turns:
        choice, plan, asked = tn["choice"], tn["plan"], []
        for e in tn["ev"]:
            if e[0] == "C":
                asked.append(e)
                continue
            _, how, c2, m2 = e
            came = [c for c in range(12) if (m2 >> c & 1) and not (plan >> c & 1)]
            left = [c for c in range(12) if (plan >> c & 1) and not (m2 >> c & 1)]
            used = [a for a in asked if a[2] in came or a[2] == c2] if how == "cell" else []
            if used:  # the rules that applied name who left and who came themselves
                for _, frm, to, conds in used:
                    seat[to] = [how, frm, conds]
            else:
                for to, frm in ([(c, left[0] if len(left) == 1 else -1) for c in came] or ([(c2, choice)] if c2 != choice and c2 >= 0 else [])):
                    seat[to] = [how, -1 if how == "prism_first" else frm, []]
            choice, plan, asked = c2, m2, []
    picks = [tn["picked"] for tn in turns if tn["picked"] is not None and tn["picked"] >= 0]
    c = {}
    for ch in range(12):
        if ch in OUT:
            continue
        c[str(ch)] = [round(vals["v"][ch], 1), round(vals["a"][ch], 1),
                      [[f, round(pp, 1)] for cc, f, pp in vals["s"] if cc == ch and abs(pp) >= 0.05],
                      [[lab, round(pp, 1)] for lab, cc, pp in vals["d"] if cc == ch and lab not in ("fixed", "out") and abs(pp) >= 0.05]]
    plan0 = [ch for ch in range(12) if turns[0]["plan"] >> ch & 1]
    lost = {str(v[1]): [v[0], to, v[2]] for to, v in seat.items() if v[1] >= 0 and v[1] not in picks and to in picks}
    return dict(k=vals["k"], x=[round(v, 2) for v in vals["x"]], z=[round(v, 2) for v in vals["z"]], prism=vals["prism"], c=c,
                p=[[ch] + (seat.get(ch) or ["", -1, []]) for ch in picks], plan=plan0, lost=lost, r=rules), picks
