// The playable board: one champion on the handbook's numbers.
(function () {
  var MAP = [
    "...............",
    ".SS....##......",
    ".SS.....#......",
    "........#......",
    "...A.......ooo.",
    ".......bb......",
    ".......bb......",
    "...............",
    "..............."
  ];
  var W = 15, H = 9, GOAL = 30, ALTAR = { x: 3, y: 4 }, HOME = { x: 2, y: 2 };
  var CH = {
    prism: { name: "Prism", tag: "Pr", ranged: true, hp: 700, str: 35, foc: 90, g: { h: 65, s: 2.5, f: 8 }, gold: 1,
      passive: "Gains 1.5 Focus per carried gem.",
      ab: [{ n: "Damage and stun", d: "1.5 × Focus, range 4", k: "unit" }, { n: "Area damage", d: "1 × Focus, radius 1", k: "area" }] },
    vesper: { name: "Vesper Vale", tag: "Ve", ranged: true, hp: 1000, str: 35, foc: 100, g: { h: 100, s: 5, f: 10 }, gold: 1.33,
      passive: "Gains 33% more gold.",
      ab: [{ n: "Attack reset", d: "attack again", k: "reset" }, { n: "Dash", d: "up to 2 steps", k: "dash" }] },
    varg: { name: "Varg", tag: "Va", ranged: false, hp: 1000, str: 50, foc: 100, g: { h: 100, s: 5, f: 10 }, gold: 1,
      passive: "Basic attacks splash Strength within radius one.",
      ab: [{ n: "Attack reset", d: "attack again", k: "reset" }, { n: "Self-shield", d: "2.5 × Focus, 5 turns", k: "shield" }] }
  };
  var MT = {
    wolf: { n: "Wolf", hp: 1350, str: 20, rng: 3, gold: 40, gems: 4, resp: 40, tag: "W" },
    elk: { n: "Elk", hp: 2400, str: 60, rng: 4, gold: 90, gems: 15, resp: 60, tag: "E" },
    gem: { n: "Gem cluster", hp: 120, str: 0, rng: 0, gold: 0, gems: 7, resp: 50, tag: "" },
    gold: { n: "Gold cluster", hp: 120, str: 0, rng: 0, gold: 20, gems: 0, resp: 50, tag: "" }
  };
  var GN = ["Two gem clusters", "Gold cluster", "Wolf and gem cluster", "Elk"];
  var S;
  var $ = function (id) { return document.getElementById(id); };

  function newGame(id) {
    var c = CH[id];
    S = { id: id, round: 1, banked: 0, x: HOME.x, y: HOME.y, hp: c.hp, sh: { h: 0, s: 0, f: 0 }, bag: 0, gold: 0, cd: [0, 0],
      mv: true, at: true, cast: false, walked: false, shield: 0, shieldT: 0, ch: null, mode: null, done: 0, log: [],
      mons: [["gem", 11, 2, 0], ["gem", 11, 3, 0], ["gold", 2, 7, 1], ["wolf", 11, 6, 2], ["gem", 12, 6, 2], ["elk", 13, 0, 3]].map(function (a) {
        return { t: a[0], x: a[1], y: a[2], g: a[3], hp: MT[a[0]].hp, alive: true, stun: 0 };
      }),
      groups: [0, 1, 2, 3].map(function () { return { awake: false, idle: 0, resp: 0, cap: null }; }) };
    say(c.name + " starts on the spawn. " + c.passive);
  }
  var note = ""; // a one-off hint after a click that did nothing
  function say(t) { S.log.unshift({ r: S.round, t: t }); if (S.log.length > 8) S.log.pop(); }
  function C() { return CH[S.id]; }
  function maxhp() { return C().hp + S.sh.h * C().g.h; }
  function str() { return C().str + S.sh.s * C().g.s; }
  function foc() { return C().foc + S.sh.f * C().g.f + (S.id === "prism" ? 1.5 * S.bag : 0); }
  function range() { return C().ranged ? 3 : 1; }
  function cheb(ax, ay, bx, by) { return Math.max(Math.abs(ax - bx), Math.abs(ay - by)); }
  function inb(x, y) { return x >= 0 && y >= 0 && x < W && y < H; }
  function monAt(x, y) { for (var i = 0; i < S.mons.length; i++) { var m = S.mons[i]; if (m.alive && m.x === x && m.y === y) return m; } return null; }
  function free(x, y) { if (!inb(x, y)) return false; var t = MAP[y][x]; return t !== "#" && t !== "o" && t !== "A" && !monAt(x, y); }
  function gmons(g) { return S.mons.filter(function (m) { return m.g === g; }); }
  function cleared(g) { return S.groups[g].resp === 0 && gmons(g).every(function (m) { return !m.alive; }); }
  function onGroup(g) { return gmons(g).some(function (m) { return m.x === S.x && m.y === S.y; }); }
  function onSpawn() { return MAP[S.y][S.x] === "S"; }
  function dashOk(x, y) {
    var d = cheb(S.x, S.y, x, y); if (d < 1 || d > 2 || !free(x, y)) return false; if (d === 1) return true;
    for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) {
      var mx = S.x + dx, my = S.y + dy;
      if ((dx || dy) && inb(mx, my) && cheb(mx, my, x, y) === 1 && MAP[my][mx] !== "#" && !monAt(mx, my)) return true;
    }
    return false;
  }

  function hit(m, d) {
    if (!m.alive) return;
    m.hp -= d; var g = S.groups[m.g]; if (!g.awake) { g.awake = true; } g.idle = 0;
    if (m.hp <= 0) {
      m.alive = false; m.hp = 0;
      if (cleared(m.g)) say(GN[m.g] + " cleared. Stand on one of its tiles for five rounds to capture.");
      else say(MT[m.t].n + " killed. The group pays only when every monster in it is dead.");
    }
  }
  function doMove(x, y) {
    if (S.ch || !S.mv || cheb(S.x, S.y, x, y) !== 1 || !free(x, y)) return;
    S.x = x; S.y = y; S.mv = false; S.walked = true; if (C().ranged) S.at = false; after();
  }
  function doAttack(m) {
    if (S.ch || !S.at || !m || cheb(S.x, S.y, m.x, m.y) > range()) return;
    var wasAsleep = !S.groups[m.g].awake && MT[m.t].str > 0;
    var d = str(); hit(m, d);
    if (S.id === "varg") S.mons.forEach(function (o) { if (o !== m && o.alive && cheb(o.x, o.y, m.x, m.y) <= 1) hit(o, d); });
    S.at = false; if (C().ranged) S.mv = false;
    if (wasAsleep && m.alive) say(MT[m.t].n + " is awake. It hits the nearest champion within " + MT[m.t].rng + " tiles every round.");
    after();
  }
  function startCast(i) {
    if (S.ch || S.cast || S.cd[i] > 0) return;
    var k = C().ab[i].k;
    if (k === "reset") { if (S.at) return; S.at = true; spend(i); say("Attack reset: the basic attack is available again."); return after(); }
    if (k === "shield") { S.shield = Math.round(2.5 * foc()); S.shieldT = 5; spend(i); say("Shield of " + S.shield + " for five turns."); return after(); }
    if ((k === "unit" || k === "area") && S.walked) return;
    S.mode = S.mode && S.mode.i === i ? null : { k: k, i: i }; render();
  }
  function spend(i) { S.cast = true; S.cd[i] = 8; S.mode = null; }
  function target(x, y) {
    var md = S.mode, m = monAt(x, y);
    if (md.k === "dash") { if (!dashOk(x, y)) return; S.x = x; S.y = y; spend(md.i); return after(); }
    if (cheb(S.x, S.y, x, y) > 4) return;
    if (md.k === "unit") {
      if (!m) return; var d = Math.round(1.5 * foc()); hit(m, d); if (m.alive) m.stun = 1; S.mv = false; spend(md.i);
      say("Stun bolt for " + d + ". A stunned monster skips its next turn."); return after();
    }
    if (md.k === "area") {
      var f = Math.round(foc()), n = 0;
      S.mons.forEach(function (o) { if (o.alive && cheb(o.x, o.y, x, y) <= 1) { hit(o, f); n++; } });
      S.mv = false; spend(md.i); say("Area damage for " + f + " on " + n + (n === 1 ? " monster." : " monsters.")); return after();
    }
  }
  function tribute() {
    if (S.ch || S.bag < 1 || cheb(S.x, S.y, ALTAR.x, ALTAR.y) > 1) return;
    var t = Math.max(1, Math.ceil(S.bag / 10)); S.ch = { k: "tribute", t: t };
    say("Tribute started: " + S.bag + " gems take " + t + (t === 1 ? " turn." : " turns.") + " Damage does not stop it; a stun, a death or an altar lock would."); endTurn();
  }
  function recall() { if (S.ch) return; S.ch = { k: "recall", t: 5 }; say("Recall started: five turns, and any damage cancels it."); endTurn(); }
  function cancel() { if (!S.ch) return; say((S.ch.k === "tribute" ? "Tribute" : "Recall") + " cancelled."); S.ch = null; after(); }
  function buy(k) {
    if (!onSpawn() || S.gold < 30 || S.ch) return;
    S.gold -= 30; S.sh[k]++; if (k === "h") S.hp += C().g.h;
    say("Bought a " + { h: "Health", s: "Strength", f: "Focus" }[k] + " shard: +" + C().g[k] + "."); after();
  }

  function damage(d, who) {
    var a = Math.min(S.shield, d); S.shield -= a; S.hp -= d - a;
    if (S.ch && S.ch.k === "recall") { S.ch = null; say("Recall cancelled by damage."); }
    if (S.hp <= 0) {
      say("Killed by the " + who + ". " + (S.bag ? S.bag + " carried gems are destroyed. " : "") + "Out for 60 rounds.");
      S.bag = 0; S.ch = null; S.shield = 0; S.shieldT = 0;
      for (var r = 0; r < 60; r++) { S.round++; tickRespawns(false); }
      S.groups.forEach(function (g) { g.awake = false; g.idle = 0; g.cap = null; });
      S.x = HOME.x; S.y = HOME.y; S.hp = maxhp(); S.cd = [0, 0];
      say("Respawned on the spawn with full health."); return true;
    }
    return false;
  }
  function tickRespawns(present) {
    S.groups.forEach(function (g, i) {
      if (g.resp <= 0) return; g.resp--;
      if (g.resp === 0) {
        if (present && onGroup(i)) { g.resp = 1; return; }
        gmons(i).forEach(function (m) { m.alive = true; m.hp = MT[m.t].hp; m.stun = 0; });
        g.awake = false; g.idle = 0; g.cap = null; if (present) say(GN[i] + " respawned, asleep and at full health.");
      }
    });
  }
  function roundStart() {
    tickRespawns(true);
    S.groups.forEach(function (g, i) {
      if (!cleared(i)) return;
      if (!onGroup(i)) { if (g.cap !== null) say("Left the capture region: the timer resets."); g.cap = null; return; }
      if (g.cap === null) { g.cap = 5; return; }
      g.cap--; if (g.cap > 0) return;
      var gems = 0, gold = 0, resp = 0;
      gmons(i).forEach(function (m) { var t = MT[m.t]; gems += t.gems; gold += t.gold; resp = Math.max(resp, t.resp); });
      gold = Math.floor(gold * C().gold); S.bag += gems; S.gold += gold; g.resp = resp; g.cap = null;
      say("Captured: +" + gems + " gems, +" + gold + " gold. Carried gems do not score until tributed." + (S.id === "prism" && gems ? " Prism's Focus is now " + Math.round(foc()) + "." : ""));
    });
    for (var i = 0; i < S.groups.length; i++) {
      var g = S.groups[i]; if (!g.awake) continue; var any = false, ms = gmons(i);
      for (var j = 0; j < ms.length; j++) {
        var m = ms[j], t = MT[m.t]; if (!m.alive || !t.str) continue;
        var inr = cheb(S.x, S.y, m.x, m.y) <= t.rng; if (inr) any = true;
        if (m.stun > 0) { m.stun--; continue; }
        if (inr && damage(t.str, t.n.toLowerCase())) return;
      }
      if (any) g.idle = 0; else if (++g.idle >= 2) { g.awake = false; g.idle = 0; }
    }
  }
  function endTurn() {
    for (var i = 0; i < 2; i++) if (S.cd[i] > 0) S.cd[i]--;
    if (S.ch && S.ch.t > 0) S.ch.t--;
    if (S.shieldT > 0) S.shieldT--;
    if (onSpawn() && S.hp < maxhp()) { S.hp = maxhp(); say("Healed to full on the spawn."); }
    S.round++; roundStart();
    if (S.shieldT === 0) S.shield = 0;
    if (S.ch && S.ch.t === 0) {
      if (S.ch.k === "tribute") {
        S.banked += S.bag; say("Tribute complete: " + S.bag + " gems banked. They are permanent score now."); S.bag = 0;
        if (!S.done && S.banked >= GOAL) S.done = S.round;
      } else { S.x = HOME.x; S.y = HOME.y; say("Recall arrived on the spawn. Stay until the turn ends to heal."); }
      S.ch = null;
    }
    S.mv = true; S.at = true; S.cast = false; S.walked = false; S.mode = null; render();
  }
  function after() {
    if (!S.ch && !S.mv && !S.at && !onSpawn() && (S.cast || (S.cd[0] > 0 && S.cd[1] > 0))) return endTurn();
    render();
  }

  var auto = null;
  function stopAuto() { if (auto) { clearTimeout(auto.id); auto = null; } }
  function nearestTarget() {
    var best = null;
    S.mons.forEach(function (m) { if (m.alive && cheb(S.x, S.y, m.x, m.y) <= range() && (!best || m.hp < best.hp)) best = m; });
    return best;
  }
  function autoStep() {
    var m = auto && auto.m, deaths = auto && auto.round;
    if (!auto || S.ch || !m.alive || cheb(S.x, S.y, m.x, m.y) > range() || S.round - deaths > 80) { stopAuto(); return render(); }
    if (S.hp < 0.35 * maxhp()) { stopAuto(); say("Auto-fight stopped under 35% health. Recall or back off."); return render(); }
    var ab = C().ab, r0 = S.round;
    if (!S.cast && !S.walked) {
      if (ab[0].k === "unit" && S.cd[0] === 0) { S.mode = { k: "unit", i: 0 }; target(m.x, m.y); }
      else if (ab[1].k === "area" && S.cd[1] === 0) { S.mode = { k: "area", i: 1 }; target(m.x, m.y); }
    }
    if (S.round === r0 && m.alive && S.at) doAttack(m);
    if (S.round === r0 && m.alive && !S.cast && !S.at && ab[0].k === "reset" && S.cd[0] === 0) { startCast(0); if (S.round === r0 && m.alive) doAttack(m); }
    if (S.round === r0) endTurn();
    if (auto) auto.id = setTimeout(autoStep, 90);
  }
  function startAuto() { var m = nearestTarget(); if (!m || S.ch) return; auto = { m: m, round: S.round, id: 0 }; autoStep(); }

  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;"); }
  function render() {
    var c = C(), h = "", x, y;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      var t = MAP[y][x], cls = "c t" + { ".": "f", "#": "w", o: "h", b: "b", A: "a", S: "s" }[t], m = monAt(x, y), me = S.x === x && S.y === y, lab = "", inner = "";
      var d = cheb(S.x, S.y, x, y);
      if (!S.ch) {
        if (S.mode) {
          if (S.mode.k === "dash" ? dashOk(x, y) : (d <= 4 && (S.mode.k === "area" || m))) cls += " tg";
        } else if (m && S.at && d <= range()) cls += " atk";
        else if (!m && !me && S.mv && d === 1 && free(x, y)) cls += " mv";
      }
      S.groups.forEach(function (g, i) { if (cleared(i) && gmons(i).some(function (q) { return q.x === x && q.y === y; })) { cls += " cap"; lab = "Capture tile"; } });
      if (m) {
        var mt = MT[m.t];
        inner = '<span class="u ' + m.t + (S.groups[m.g].awake && mt.str ? " awake" : "") + (m.stun ? " stun" : "") + '">' + mt.tag + '</span><span class="bar"><i style="width:' + Math.round(100 * m.hp / mt.hp) + '%"></i></span>';
        lab = mt.n + ", " + m.hp + " of " + mt.hp + " health";
      } else if (me) { inner = '<span class="u me">' + c.tag + "</span>"; lab = c.name; }
      else if (t === "A") lab = "Altar"; else if (t === "#") lab = "Wall"; else if (t === "o") lab = "Hole"; else if (t === "S") lab = "Spawn tile";
      h += '<button type="button" tabindex="-1" class="' + cls + '" data-x="' + x + '" data-y="' + y + '"' + (lab ? ' aria-label="' + lab + '" title="' + lab + '"' : "") + ">" + inner + "</button>";
    }
    $("board").innerHTML = h;

    $("picker").innerHTML = Object.keys(CH).map(function (k) {
      return '<button type="button" class="b pick' + (k === S.id ? " on" : "") + '" data-pick="' + k + '" aria-pressed="' + (k === S.id) + '"><img src="img/' + k + '.webp" alt="" width="96" height="54">' + CH[k].name + "<small>" + (CH[k].ranged ? "ranged 3" : "melee 1") + " · " + CH[k].hp + " HP</small></button>";
    }).join("");

    var status = "", capg = -1;
    S.groups.forEach(function (g, i) { if (cleared(i) && onGroup(i)) capg = i; });
    if (S.done) status = "Banked " + GOAL + " gems by round " + S.done + ". The real target is 1,000 by round 2,000.";
    else if (S.ch) status = (S.ch.k === "tribute" ? "Tributing" : "Recalling") + ": " + (S.ch.t ? S.ch.t + " more turn" + (S.ch.t === 1 ? "" : "s") : "lands next turn") + ".";
    else if (S.mode) status = "Pick a target for " + c.ab[S.mode.i].n + ": the outlined tiles are in range.";
    else if (note) status = note;
    else if (capg >= 0) status = "Capturing: " + (S.groups[capg].cap === null ? "timer starts next round" : S.groups[capg].cap + " rounds left") + ". End the turn and stay put.";
    else status = c.passive;
    var mh = maxhp(), hpw = Math.max(0, 100 * S.hp / (mh + S.shield)), shw = 100 * S.shield / (mh + S.shield);
    $("hud").innerHTML =
      '<div class="stat"><b>' + S.round + '</b><span>Round</span></div>' +
      '<div class="stat gem"><b>' + S.bag + '</b><span>Carried gems</span></div>' +
      '<div class="stat gold"><b>' + S.gold + '</b><span>Gold</span></div>' +
      '<div class="stat"><b>' + (+str().toFixed(1)) + '</b><span>Strength</span></div>' +
      '<div class="stat"><b>' + (+foc().toFixed(1)) + '</b><span>Focus</span></div>' +
      '<div class="stat"><b>' + Math.max(0, S.hp) + (S.shield ? "+" + S.shield : "") + '</b><span>Health / ' + mh + '</span></div>' +
      '<div class="meter"><div class="track"><div class="fill" style="width:' + hpw + '%"></div><div class="fill sh" style="width:' + shw + '%"></div></div></div>' +
      '<div class="meter"><span>Tributed ' + S.banked + " of " + GOAL + ' gems</span><div class="track"><div class="fill gemf" style="width:' + Math.min(100, 100 * S.banked / GOAL) + '%"></div></div></div>' +
      '<div class="status' + (S.done ? " win" : "") + '">' + esc(status) + "</div>";

    var a = "", busy = !!S.ch;
    c.ab.forEach(function (ab, i) {
      var off = busy || S.cast || S.cd[i] > 0 || (ab.k === "reset" && S.at) || ((ab.k === "unit" || ab.k === "area") && S.walked);
      var why = S.cd[i] > 0 ? "ready in " + S.cd[i] : S.cast ? "one cast per turn" : ab.k === "reset" && S.at ? "attack first" : (ab.k === "unit" || ab.k === "area") && S.walked ? "excludes walking" : ab.d;
      a += '<button type="button" class="b' + (S.mode && S.mode.i === i ? " on" : "") + '" data-cast="' + i + '"' + (off ? " disabled" : "") + ">" + ab.n + "<small>" + why + "</small></button>";
    });
    var nearAltar = cheb(S.x, S.y, ALTAR.x, ALTAR.y) <= 1;
    a += '<button type="button" class="b" data-act="tribute"' + (busy || !S.bag || !nearAltar ? " disabled" : "") + ">Tribute<small>" + (!S.bag ? "no gems carried" : !nearAltar ? "stand next to the altar" : Math.max(1, Math.ceil(S.bag / 10)) + " turn channel") + "</small></button>";
    a += '<button type="button" class="b" data-act="recall"' + (busy || onSpawn() ? " disabled" : "") + ">Recall<small>5 turns to spawn</small></button>";
    a += '<button type="button" class="b" data-act="auto"' + (busy || !nearestTarget() ? " disabled" : "") + ">Auto-fight<small>" + (auto ? "running" : "until it dies or 35% HP") + "</small></button>";
    a += busy ? '<button type="button" class="b" data-act="cancel">Cancel channel<small>act this turn</small></button>' : '<button type="button" class="b" data-act="reset">New game<small>same champion</small></button>';
    a += '<button type="button" class="b primary wide" data-act="end">' + (busy ? "Keep channelling" : "End turn") + "<small>" + (S.ch ? "timers tick at turn end" : (S.mv ? "move" : "") + (S.mv && S.at ? " + " : "") + (S.at ? "attack" : "") + (S.mv || S.at ? " still available" : "nothing left this turn")) + "</small></button>";
    a += '<div class="sub">Shards, 30 gold each' + (onSpawn() ? "" : " (on a spawn tile)") + "</div>";
    [["s", "Strength"], ["h", "Health"], ["f", "Focus"]].forEach(function (p, i) {
      a += '<button type="button" class="b' + (i === 2 ? " wide" : "") + '" data-buy="' + p[0] + '"' + (busy || !onSpawn() || S.gold < 30 ? " disabled" : "") + ">" + p[1] + " +" + c.g[p[0]] + "<small>owned " + S.sh[p[0]] + "</small></button>";
    });
    $("acts").innerHTML = a;

    $("log").innerHTML = S.log.map(function (l) { return "<li><span>r" + l.r + "</span><div>" + esc(l.t) + "</div></li>"; }).join("");

    $("camps").innerHTML = "<thead><tr><th>Camp group</th><th>Pays</th><th>State</th></tr></thead><tbody>" + S.groups.map(function (g, i) {
      var gems = 0, gold = 0, hp = 0; gmons(i).forEach(function (m) { gems += MT[m.t].gems; gold += MT[m.t].gold; hp += m.hp; });
      var st = g.resp > 0 ? "respawns in " + g.resp : cleared(i) ? (g.cap === null ? "cleared, capture it" : "capturing, " + g.cap + " left") : (g.awake ? "awake, " : "asleep, ") + hp + " HP";
      return "<tr><td>" + GN[i] + '</td><td class="n">' + gems + " gems, " + gold + ' gold</td><td class="n">' + st + "</td></tr>";
    }).join("") + "</tbody>";
  }

  function start(data) {
    if (data && data.S && data.S.mons) S = data.S; else newGame("prism");
    $("board").addEventListener("click", function (e) {
      var b = e.target.closest(".c"); if (!b || S.ch) return; stopAuto();
      var x = +b.dataset.x, y = +b.dataset.y, m = monAt(x, y);
      note = "";
      if (S.mode) return target(x, y);
      if (m) { if (cheb(S.x, S.y, x, y) > range()) { note = "Out of range: your attack reaches " + range() + (range() === 1 ? " tile." : " tiles."); return render(); } return doAttack(m); }
      if (cheb(S.x, S.y, x, y) > 1) { note = "Too far: a champion walks one tile a turn. Click a dotted tile next to you, then End turn."; return render(); }
      doMove(x, y);
    });
    $("board").addEventListener("keydown", function (e) {
      var k = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
      if (k) { e.preventDefault(); stopAuto(); doMove(S.x + k[0], S.y + k[1]); }
      else if (e.key === "e" || e.key === "E") { e.preventDefault(); stopAuto(); endTurn(); }
    });
    $("picker").addEventListener("click", function (e) { var b = e.target.closest("[data-pick]"); if (b) { stopAuto(); newGame(b.dataset.pick); render(); } });
    $("acts").addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b || b.disabled) return;
      if (b.dataset.act !== "auto") stopAuto();
      if (b.dataset.cast) return startCast(+b.dataset.cast);
      if (b.dataset.buy) return buy(b.dataset.buy);
      var act = b.dataset.act;
      if (act === "tribute") tribute(); else if (act === "recall") recall(); else if (act === "cancel") cancel();
      else if (act === "end") endTurn(); else if (act === "auto") { if (auto) { stopAuto(); render(); } else startAuto(); }
      else if (act === "reset") { newGame(S.id); render(); }
    });
    render();
  }
  window.NovaGame = { start: function () { start({}); } };
})();
