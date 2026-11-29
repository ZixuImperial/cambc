// Strategy tab: a real game replayed turn by turn, with the selected champion's reasoning beside it.
// Positions, health, gems, cooldowns and actions are the real game's (decoded from its replay). The reasoning is a
// simplified copy of the bot's rules run on that real state: the camp score, the ordered fight tests and the
// eight shared bytes. Where the copy and the bot disagree, the panel shows both.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var BASEHP = { cassi: 600, issac: 900, ryth: 1200, vesper_vale: 1000, prism: 700, stellar: 650, vendetta: 900, marcella: 1200, tavi: 900, willow: 700, ren: 900, varg: 1000, heart_of_ruin: 1000 };
  var X = 0, Y = 1, HP = 2, MAX = 3, ALIVE = 4, GEMS = 5, CD0 = 6, CH = 8, STUN = 9, FOC = 10, STR = 11;
  var TEAM = ["#58b0ff", "#ff6b5a"], RANGED = { vesper_vale: 1, prism: 1, stellar: 1, willow: 1, tavi: 1, cassi: 1 };
  var ART = { heart_of_ruin: "heart", vesper_vale: "vesper" }, NAME = { heart_of_ruin: "Heart of Ruin", vesper_vale: "Vesper Vale" };
  var G = null, map = null, pic = null, round = 1, sel = 0, player = null, ladOpen = false, cache = {}, which = "prism", P = { prism: true, pgold: 0, tgold: 0, mgem: 1, lamP: 1.0, crewP: 1.2, lam: 1.25, foe: 0.8, mate: 1, crew: 1.2, base: 40, pad: 5 };

  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;"); }
  function nm(b) { var n = G.bodies[b].name; return NAME[n] || n.charAt(0).toUpperCase() + n.slice(1); }
  function json(u) { return cache[u] || (cache[u] = fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); })); }
  function F(b, r) { return G.frames[Math.max(1, Math.min(G.rounds, r)) - 1][b]; }
  var tkGo = window.NovaPlayer.chase(); // the following camera eases after its champion
  function W(b) { // where to draw a champion now: while the game plays it slides from this round's tile to the next, so it walks instead of jumping
    var p = player ? player.pos() : round, r = Math.floor(p), f = p - r, a = F(b, r), n = f > 0 && r < G.rounds ? F(b, r + 1) : null;
    return n && a[ALIVE] && n[ALIVE] && Math.max(Math.abs(n[X] - a[X]), Math.abs(n[Y] - a[Y])) <= 3 ? [a[X] + (n[X] - a[X]) * f, a[Y] + (n[Y] - a[Y]) * f] : [a[X], a[Y]]; }
  function cheb(a, b) { return Math.max(Math.abs(a[X] - b[X]), Math.abs(a[Y] - b[Y])); }
  function acts(r, b) { return G.acts[r + ":" + b] || []; }

  /* ---- what the game data says about camps ---- */
  function prepare() {
    G.gn = {}; G.gOf = {}; G.groups.forEach(function (g) { g[4].forEach(function (c) { G.gOf[c] = g[0]; }); });
    G.campEv = {}; G.groupEv = {}; G.capEv = {}; // per camp: rounds it died; per group: [round, "down" | "up"]; per group: [round a capture started, team]
    G.events.forEach(function (e) {
      if (e[1] === "camp_death") (G.campEv[e[2]] = G.campEv[e[2]] || []).push(e[0]);
      if (e[1] === "capture_start") (G.capEv[e[2]] = G.capEv[e[2]] || []).push([e[0], e[3]]);
      if (e[1] === "capture") (G.groupEv[e[2]] = G.groupEv[e[2]] || []).push([e[0], 0, e[3]]);
      if (e[1] === "group_respawn") (G.groupEv[e[2]] = G.groupEv[e[2]] || []).push([e[0], 1]);
    });
    // each champion's intent at every round: the next thing it really did (hit a camp, tribute, recall)
    G.first = G.bodies.map(function (_, b) { for (var r = 1; r <= G.rounds; r++) { var a = acts(r, b); for (var i = 0; i < a.length; i++) if (a[i][0] === "a" && a[i][1] === 2 && G.gOf[a[i][2]] !== undefined) return [G.gOf[a[i][2]], r]; } return null; });
    G.intent = G.bodies.map(function (_, b) {
      var out = new Array(G.rounds + 2).fill(null), cur = null, at = 0;
      for (var r = G.rounds; r >= 1; r--) {
        var f = F(b, r); if (!f[ALIVE]) { cur = null; }
        acts(r, b).forEach(function (a) {
          if (a[0] === "a" && a[1] === 2 && G.gOf[a[2]] !== undefined) { cur = ["camp", G.gOf[a[2]]]; at = r; }
          else if (a[0] === "t") { cur = ["bank"]; at = r; }
        });
        out[r] = cur && at - r <= 140 ? cur : null;
      }
      return out;
    });
  }
  function lastRespawn(g, r) { var t = 0; (G.groupEv[g] || []).forEach(function (e) { if (e[0] <= r && e[1] === 1) t = e[0]; }); return t; }
  function campDead(c, r) { var g = G.gOf[c], rs = lastRespawn(g, r), dead = false; (G.campEv[c] || []).forEach(function (t) { if (t <= r && t > rs) dead = true; }); return dead; }
  function groupUp(g, r) { return G.groups[g][4].some(function (c) { return !campDead(c, r); }); }

  /* ---- walking distance on the real map ---- */
  function walk(from) {
    var w = map.w, h = map.h, d = new Int16Array(w * h).fill(-1), q = [from[X], from[Y]], i = 0; d[from[Y] * w + from[X]] = 0;
    while (i < q.length) { var cx = q[i++], cy = q[i++], dc = d[cy * w + cx];
      for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) { var nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h || d[ny * w + nx] >= 0) continue;
        var t = map.rows[ny][nx]; if (t === "#" || t === "o" || t === "A" || "weLMgd".indexOf(t) >= 0) continue; d[ny * w + nx] = dc + 1; q.push(nx, ny); } }
    return d;
  }
  function distTo(d, tiles) { var best = 9999; tiles.forEach(function (t) { for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) { var x = t[0] + dx, y = t[1] + dy; if (x < 0 || y < 0 || x >= map.w || y >= map.h) continue; var v = d[y * map.w + x]; if (v >= 0 && v < best) best = v; } }); return best; }
  function tilesOf(g) { return G.groups[g][4].map(function (c) { return [G.camps[c][2], G.camps[c][3]]; }); }
  function centre(g) { var t = tilesOf(g), x = 0, y = 0; t.forEach(function (p) { x += p[0]; y += p[1]; }); return [x / t.length, y / t.length]; }

  /* ---- the camp score: worth x chance - time x (a share of my best rate) ---- */
  function rank(b, r) {
    var me = F(b, r), tm = G.bodies[b].team, d = walk(me), rows = [], bestRate = 0;
    var isP = P.prism && G.bodies[b].name === "prism", hasP = P.prism && !isP && G.bodies.some(function (o, i) { return o.team === tm && o.name === "prism" && F(i, r)[ALIVE]; }); // the Prism plan: gems are hers
    G.groups.forEach(function (g) {
      if (!groupUp(g[0], r)) return; var tiles = tilesOf(g[0]), dist = distTo(d, tiles); if (dist > 9000) return;
      var hp = 0; g[4].forEach(function (c) { if (!campDead(c, r)) hp += G.camps[c][5]; });
      var worth = g[1] * (isP ? 1 : hasP ? P.mgem : 1) + g[2] * 0.5 * (G.bodies[b].name === "vesper_vale" ? 1.33 : 1) * (isP ? P.pgold : hasP ? P.tgold : 1), c0 = centre(g[0]), chance = 1, why = [];
      var foeNear = G.bodies.some(function (o, i) { var f = F(i, r); return o.team !== tm && f[ALIVE] && Math.max(Math.abs(f[X] - c0[0]), Math.abs(f[Y] - c0[1])) <= 6; });
      if (foeNear) { chance *= P.foe; why.push("enemy near"); }
      var claimed = G.bodies.some(function (o, i) { var it = G.intent[i][r]; return i !== b && o.team === tm && F(i, r)[ALIVE] && it && it[0] === "camp" && it[1] === g[0]; });
      if (claimed && hp < 4000) { chance *= P.mate; why.push("a teammate is going too"); } else if (claimed) { chance *= (isP || hasP ? P.crewP : P.crew); why.push("crew forming"); }
      var time = dist + hp / (me[STR] * 2 + me[FOC] * 0.5 + P.base) + P.pad;
      rows.push({ g: g[0], worth: worth, chance: chance, time: time, dist: dist, why: why }); bestRate = Math.max(bestRate, worth * chance / time);
    });
    var m = bestRate * (isP || hasP ? P.lamP : P.lam); rows.forEach(function (x) { x.s = x.worth * x.chance - m * x.time; });
    rows.sort(function (a, c) { return c.s - a.s; }); return { rows: rows, m: m };
  }

  /* ---- the fight tests, first that fits decides ---- */
  function fight(b, r) {
    var me = F(b, r), tm = G.bodies[b].team, al = [], fo = [], near = 99, nearest = -1;
    G.bodies.forEach(function (o, i) { var f = F(i, r); if (!f[ALIVE]) return; var dd = cheb(me, f); if (o.team === tm) { if (dd <= 6) al.push(i); } else { if (dd < near) { near = dd; nearest = i; } if (dd <= 6) fo.push(i); } });
    if (!fo.length) return { none: true, near: near, nearest: nearest };
    var pw = function (ids) { var h = 0, s = 0; ids.forEach(function (i) { var f = F(i, r); h += f[HP]; s += f[STR] + f[FOC]; }); return h * s; };
    var ratio = pw(al) / Math.max(1, pw(fo)), rng = function (i) { return RANGED[G.bodies[i].name] ? 3 : 1; }, my = rng(b);
    var kill = fo.some(function (i) { var f = F(i, r); return cheb(me, f) <= my + 1 && f[HP] <= me[STR] + (me[CD0] === 0 ? 1.5 * me[FOC] : 0); });
    var mate = al.some(function (i) { return i !== b && cheb(me, F(i, r)) <= 3; });
    var contact = al.some(function (i) { return i !== b && fo.some(function (j) { return cheb(F(i, r), F(j, r)) <= rng(i); }); });
    var caught = fo.some(function (j) { return !RANGED[G.bodies[j].name] && cheb(me, F(j, r)) <= 1; });
    var inReach = fo.some(function (j) { return cheb(me, F(j, r)) <= rng(j) + 1; });
    var T = [
      [LAD[0], kill, "Fight"],
      [LAD[1], ratio >= 1.2, mate || contact ? "Fight" : "Stay calm: stronger, but no teammate is committed"],
      [LAD[2], contact && ratio >= 0.8, "Fight"],
      [LAD[3], caught, ratio >= 0.5 ? "Fight back" : "Run"],
      [LAD[4], inReach, ratio >= 1 ? "Close in" : "Get out"],
      [LAD[5], ratio < 0.7 && near <= 5, "Run"],
      [LAD[6], fo.length > al.length && ratio < 1 && near <= 6, "Run"],
      [LAD[7], true, "Stay calm and keep farming"]];
    var hit = 0; while (!T[hit][1]) hit++;
    return { tests: T, hit: hit, ratio: ratio, us: al, them: fo, near: near, nearest: nearest };
  }
  /* ---- drawing ---- */
  var tkB = null, tkR = null; // the shared board (NovaPlayer.board), and the ranking the board was last drawn with
  function chPie(b, r, f) { // a channel as a disc that fills, worked out from the frames: how far through it the champion is at round r
    var s = r, n;
    if (f[CH] === 2 || f[CH] === 4) { while (s > 1 && F(b, s - 1)[CH] === f[CH]) s--; n = f[CH] === 4 ? 3 : Math.max(1, Math.ceil(F(b, s)[GEMS] / 10)); return [(r - s + 1) / n, f[CH] === 4 ? "#f2f6ff" : "#b07cff"]; } // a tribute takes a turn for every ten gems it started with, a teleport three
    if (f[CH] !== 1) return null;
    while (s > 1 && r - s < 6 && !acts(s, b).some(function (a) { return a[0] === "rc"; }) && F(b, s - 1)[CH] === 1) s--; // a recall counts from the turn it was started; nova restarts one most turns, so most stay near empty
    for (n = s + 1; n <= Math.min(G.rounds, s + 6); n++) { var q = F(b, n), q0 = F(b, n - 1); if (Math.max(Math.abs(q[X] - q0[X]), Math.abs(q[Y] - q0[Y])) > 2) break; if (q[CH] !== 1 || acts(n, b).some(function (a) { return a[0] === "rc"; })) { n = 0; break; } } // it lands with a jump home, 5 turns on (3 with Home)
    return [(r - s + 1) / (n && n <= G.rounds ? n - s : 5), "#f2f6ff"];
  }
  function capPie(b, r, f) { // a capture as the visualiser shows it: a disc in the team's colour on the champion holding a dead camp, filling until the camp pays
    var tm = G.bodies[b].team, g = -1, cs = null, end = 0; G.camps.forEach(function (cp) { if (cp[2] === f[X] && cp[3] === f[Y]) g = G.gOf[cp[0]]; }); if (g < 0) return null;
    (G.capEv[g] || []).forEach(function (e) { if (e[0] <= r && e[1] === tm) cs = e; }); if (!cs) return null;
    (G.groupEv[g] || []).forEach(function (e) { if (e[1] === 0 && e[0] >= cs[0] && (!end || e[0] < end)) end = e[0]; }); if (end && end <= r) return null; // already paid
    return lastRespawn(g, r) > cs[0] ? null : [(r - cs[0] + 1) / ((end || cs[0] + 5) - cs[0]), TEAM[tm]];
  }
  function campState(c, r) { // a dead camp: waiting to be captured (its reward shows), or captured and filling towards its respawn
    var g = G.gOf[c], rs = lastRespawn(g, r), cap = null, up = nextUp(g, r); (G.groupEv[g] || []).forEach(function (e) { if (e[1] === 0 && e[0] > rs && e[0] <= r) cap = e; });
    return cap ? { pie: (r - cap[0]) / Math.max(1, (up || cap[0] + G.groups[g][3]) - cap[0]) } : { gems: G.groups[g][1] > 0, gold: G.groups[g][2] > 0 };
  }
  var cam = null, tkFollow = false, tkAt = null, tkCamp = null; // tkCamp: the camp group clicked on the board, or null. the board's camera, whether it follows the chosen champion, and tile -> screen for clicks
  function drawMap(R) {
    if (!tkB || !pic) return; var skip = {}, skipKey = 0, fm = F(sel, round);
    G.camps.forEach(function (cp) { if (campDead(cp[0], round)) { skip[cp[3] * map.w + cp[2]] = 1; skipKey = (skipKey * 31 + cp[0] + 1) % 1000003; } }); // the camps that are dead at this round are left out of the sharp picture
    var v = tkB.begin({ centre: tkFollow ? tkGo(W(sel), player ? player.pos() : round, !!player && player.playing(), which + ":" + sel) : null, skip: skip, skipKey: skipKey }); if (!v) return; var c = v.c, at = v.at; tkAt = at;
    G.camps.forEach(function (cp) { if (!campDead(cp[0], round)) return; var p = at(cp[2], cp[3]), cs = campState(cp[0], round); // a dead camp, as the visualiser marks it
      window.NovaArt.dead(c, p[0], p[1], p[2], cs); }); // not yet captured: what it will pay, gems and gold. Captured: a black disc filling in yellow until the camp returns
    if (tkCamp !== null && G.groups[tkCamp]) tilesOf(tkCamp).forEach(function (q) { tkB.camp(q[0], q[1], { rim: "#ffd23f" }); }); // the camp group clicked on the board: a yellow rim round each of its camps, as in the Games viewer
    var me = F(sel, round), mw = W(sel), mp = at(mw[0], mw[1]);
    var marks = [], opening = round <= openEnd();
    if (opening) G.bodies.forEach(function (o, b) { var f = F(b, round), fr = G.first[b]; if (o.team !== G.bodies[sel].team || !f[ALIVE] || !fr || round > fr[1]) return; var g0 = centre(fr[0]), p0 = at(f[X], f[Y]), p1 = at(g0[0], g0[1]); c.lineCap = "round"; c.strokeStyle = "rgba(10,10,14,0.85)"; c.lineWidth = 6; c.beginPath(); c.moveTo(p0[0], p0[1]); c.lineTo(p1[0], p1[1]); c.stroke(); c.strokeStyle = "#58b0ff"; c.lineWidth = 3; c.beginPath(); c.moveTo(p0[0], p0[1]); c.lineTo(p1[0], p1[1]); c.stroke(); });
    if (me[ALIVE] && R && !opening) R.rows.slice(0, 3).forEach(function (row, i) { var g = centre(row.g), p = at(g[0], g[1]); c.setLineDash([5, 5]); c.strokeStyle = "rgba(255,255,255,0.75)"; c.lineWidth = 1.5; c.beginPath(); c.moveTo(mp[0], mp[1]); c.lineTo(p[0], p[1]); c.stroke(); c.setLineDash([]);
      marks.push([p[0], p[1] - p[2] * 1.5, i + 1]); });
    var it = G.intent[sel][round];
    if (me[ALIVE] && (it || me[CH] === 2)) { var tg = me[CH] === 2 ? nearestAltar(me) : me[CH] === 1 && !acts(round, sel).length ? null : it[0] === "camp" ? centre(it[1]) : it[0] === "bank" ? nearestAltar(me) : null; if (tg) { var q = at(tg[0], tg[1]); c.strokeStyle = c.fillStyle = "#ffd23f"; c.lineWidth = 3; c.beginPath(); c.moveTo(mp[0], mp[1]); c.lineTo(q[0], q[1]); c.stroke();
      var an = Math.atan2(q[1] - mp[1], q[0] - mp[0]); c.beginPath(); c.moveTo(q[0], q[1]); c.lineTo(q[0] - 12 * Math.cos(an - 0.45), q[1] - 12 * Math.sin(an - 0.45)); c.lineTo(q[0] - 12 * Math.cos(an + 0.45), q[1] - 12 * Math.sin(an + 0.45)); c.fill(); } }
    for (var back = 2; back >= 0; back--) { var rr = round - back; if (rr < 1) continue; c.globalAlpha = [1, 0.5, 0.25][back]; // attacks stay for three rounds, fading
      G.bodies.forEach(function (o, b) { var f = F(b, rr); if (!f[ALIVE]) return; acts(rr, b).forEach(function (a) { if (a[0] !== "a" || a[1] !== 1) return; var t = F(a[2], rr), p0 = at(f[X], f[Y]), p1 = at(t[X], t[Y]); c.strokeStyle = "#ff3b30"; c.lineWidth = 4; c.lineCap = "round"; c.beginPath(); c.moveTo(p0[0], p0[1]); c.lineTo(p1[0], p1[1]); c.stroke(); }); }); }
    c.globalAlpha = 1;
    G.bodies.forEach(function (o, b) { var f = F(b, round), foe = null; if (!f[ALIVE]) return;
      G.bodies.forEach(function (o2, b2) { var f2 = F(b2, round); if (o2.team !== o.team && f2[ALIVE] && (!foe || cheb(f2, f) < cheb(foe, f))) foe = f2; }); // a sprite faces its nearest enemy
      var w = W(b); tkB.unit({ id: o.team === 0 ? b : undefined, key: b, name: nm(b), face: ART[o.name] || o.name, x: w[0], y: w[1], colour: TEAM[o.team], sel: b === sel ? "#ffd23f" : false, flip: foe ? foe[X] < f[X] : o.team === 1, hp: f[HP] / f[MAX], stun: !!f[STUN], pie: chPie(b, round, f) || capPie(b, round, f), gems: f[GEMS] }); }); // a token from far out, the game's sprite close up; the one you follow has a yellow rim
    marks.forEach(function (m) { c.fillStyle = "#fff"; c.fillRect(m[0] - 9, m[1] - 9, 18, 18); c.fillStyle = "#17171a"; c.font = "700 12px 'IBM Plex Mono', monospace"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(m[2], m[0], m[1] + 0.5); }); // camp ranks: white squares, on top, unlike the round purple gem badges
  }
  function nearestAltar(me) { var best = null; G.altars.forEach(function (a) { if (!best || Math.abs(a[0] - me[X]) + Math.abs(a[1] - me[Y]) < Math.abs(best[0] - me[X]) + Math.abs(best[1] - me[Y])) best = a; }); return best; }

  var LAD = ["A kill is available this turn", "We are clearly stronger (1.2 to 1 or better)", "A teammate is already trading blows", "A melee enemy has caught me", "I am standing in their reach", "We are weaker and they are close", "Outnumbered and not ahead", "None of the above"];
  /* ---- words for things ---- */
  var KIND = { w: ["wolf", "wolves", "wolf"], e: ["elk", "elk", "elk"], L: ["golem", "golems", "golem"], M: ["monolith", "monoliths", "monolith"], g: ["gem cluster", "gem clusters", "gem"], d: ["gold cluster", "gold clusters", "gold"] };
  function gname(g) { // "2 wolves, top left"
    if (G.gn[g]) return G.gn[g]; var n = {}, order = [], c = centre(g);
    tilesOf(g).forEach(function (t) { var k = map.rows[t[1]][t[0]]; if (!KIND[k]) return; if (!n[k]) order.push(k); n[k] = (n[k] || 0) + 1; }); order.sort(function (p, q) { return "MLewgd".indexOf(p) - "MLewgd".indexOf(q); });
    var what = order.map(function (k) { return n[k] > 1 ? n[k] + " " + KIND[k][1] : KIND[k][0]; }).join(" + ") || "camp";
    var sp = pic.tile(Math.round(c[0]), Math.round(c[1])), fx = sp[0] / pic.canvas.width, fy = sp[1] / pic.canvas.height; // where it is drawn, not its map row
    var v = fy < 0.36 ? "top" : fy > 0.64 ? "bottom" : "middle", hz = fx < 0.36 ? "left" : fx > 0.64 ? "right" : "centre";
    return (G.gn[g] = { what: what.charAt(0).toUpperCase() + what.slice(1), where: v === "middle" && hz === "centre" ? "centre" : v + " " + hz, icon: order.length ? KIND[order[0]][2] : "gem" });
  }
  function low(t) { return /^I /.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1); }
  function pic2(b, cls) { return '<img class="tk-face ' + (cls || "") + '" src="' + window.NovaFace.src(ART[G.bodies[b].name] || G.bodies[b].name) + '" alt="">'; }
  function nextUp(g, r) { var t = null; (G.groupEv[g] || []).forEach(function (e) { if (e[1] === 1 && e[0] > r && (t === null || e[0] < t)) t = e[0]; }); return t; }
  function status(b, r) { // one plain phrase for what a champion is really doing, and a tone for its colour. Only real actions decide it.
    var f = F(b, r), it = G.intent[b][r], a = acts(r, b);
    if (!f[ALIVE]) return ["dead, waiting to come back", "dead"];
    if (f[CH] === 2) return ["handing in " + f[GEMS] + " gems at the altar", "bank"]; // the tribute channel, which runs for several rounds with no other action
    var hitC = a.filter(function (x) { return x[0] === "a" && x[1] === 1; });
    if (hitC.length) return ["fighting their " + nm(hitC[0][2]), "fight"];
    var hitCamp = a.filter(function (x) { return x[0] === "a" && x[1] === 2 && G.gOf[x[2]] !== undefined; });
    if (hitCamp.length) { var gc = gname(G.gOf[hitCamp[0][2]]); return ["clearing " + gc.what.toLowerCase() + ", " + gc.where, "farm"]; }
    if (f[CH] === 4) return ["teleporting with a crystal", "walk"];
    if (f[CH] === 1 && !a.length) return ["recalling home", "bank"]; // a recall the turn did not cancel
    if (it && it[0] === "camp") { var g = gname(it[1]), name = g.what.toLowerCase() + ", " + g.where;
      if (!groupUp(it[1], r)) { var up = nextUp(it[1], r); return ["heading to " + name + (up ? ", back in " + (up - r) + (up - r === 1 ? " round" : " rounds") : ""), "walk"]; }
      return ["walking to " + name, "walk"]; }
    if (it && it[0] === "bank") return [f[GEMS] ? "carrying " + f[GEMS] + " gems to the altar" : "walking to the altar", "bank"];
    return ["looking for the next target", "walk"];
  }
  function openEnd() { var e = 1; G.bodies.forEach(function (o, b) { if (o.team === G.bodies[sel].team && G.first[b]) e = Math.max(e, Math.min(G.first[b][1], 45)); }); return e; } // the opening lasts until each champion's first hit
  function draftCard() { // tell, then show: what the draft worked out before round 1, and the champions following it
    var tm = G.bodies[sel].team, names = G.bodies.filter(function (o) { return o.team === tm; }).map(function (o) { return o.name; });
    var gemC = names.indexOf("prism") >= 0 ? "prism" : names.indexOf("marcella") >= 0 ? "marcella" : null, goldC = names.indexOf("vesper_vale") >= 0 ? "vesper_vale" : null;
    if (!G.d0) G.d0 = G.bodies.map(function (o, b) { return G.first[b] ? distTo(walk(F(b, 1)), tilesOf(G.first[b][0])) : null; });
    var rows = ""; G.bodies.forEach(function (o, b) { if (o.team !== tm) return; var fr = G.first[b], g = fr ? gname(fr[0]) : null, role = o.name === gemC ? "gem carrier" : o.name === goldC ? "gold carrier" : o.name === "cassi" || o.name === "issac" ? "one pick, two bodies" : "";
      rows += '<div class="tk-dr">' + pic2(b) + "<span><b>" + esc(nm(b)) + "</b>" + (role ? " <em>" + role + "</em>" : "") + "<small>" + (g ? "first camp: " + esc(g.what.toLowerCase()) + ", " + esc(g.where) + (G.d0[b] < 9000 ? " · " + G.d0[b] + " steps on foot" : "") : "no camp of its own") + "</small></span></div>"; });
    return '<div class="tk-card tk-draft"><h5>Before round 1: what the draft left behind</h5><p>The draft saw this whole map, picked this team, and played the opening out in advance. Each champion reads its first camp and the true walking distance from the 1,024 bytes, and sets off with no thinking of its own. The blue lines on the map are those first trips.</p>' + rows + "</div>";
  }
  var MOMENTS = {
    prism: [[1, "The draft's plan", "prism"], [300, "342 gems, still holding", "prism"], [600, "713 gems: Focus 1,175", "prism"], [704, "She banks 772 and wins", "prism"]],
    win: [[1, "The draft's plan", "vesper_vale"], [590, "Varg banks 200", "varg"], [848, "Heart of Ruin banks 204", "heart_of_ruin"], [923, "Vesper Vale banks 223 to win", "vesper_vale"]],
    loss: [[1, "The draft's plan", "marcella"], [105, "A fight we should not take", "marcella"], [1926, "The end: 582 to 1,003", "marcella"]],
    marshland: [[1, "The draft's plan", "prism"], [221, "Over 300 gems, nothing banked", "prism"], [651, "862 gems, walking away from the altar", "prism"], [694, "Caught, two rounds from the end", "prism"]],
    tears: [[1, "The draft's plan", "prism"], [400, "246 gems on Prism, nothing banked", "prism"], [484, "The end: 472 gems still in bags", "prism"]],
    rift: [[1, "The draft's plan", "prism"], [400, "Prism holds 533", "prism"], [588, "They take the lead for good", "prism"], [608, "The end: 200 unbanked", "vendetta"]],
    spin: [[1, "The draft's plan", "marcella"], [862, "We lead 912 to 861", "vendetta"], [965, "They bank last and win by 28", "vendetta"]],
    blocks: [[1, "The draft's plan", "marcella"], [150, "No camp cleared yet", "marcella"], [532, "Marcella dies carrying 60", "marcella"]] };
  function moments() { $("tk-title").textContent = G.title; $("tk-moments").innerHTML = (MOMENTS[which] || []).map(function (m) { return '<button type="button" data-r="' + Math.min(m[0], G.rounds) + '" data-c="' + m[2] + '">R' + m[0] + " · " + esc(m[1]) + "</button>"; }).join(""); }
  function banked(r) { var t = [0, 0]; G.events.forEach(function (e) { if (e[1] === "tribute" && e[0] <= r) t[e[3]] += e[4]; }); return t; }
  function roster() {
    var tm = G.bodies[sel].team, h = "";
    G.bodies.forEach(function (o, i) { if (o.team !== tm) return; var f = F(i, round), st = status(i, round);
      h += '<button type="button" class="tk-strip is-' + st[1] + '" data-b="' + i + '" aria-pressed="' + (i === sel) + '">' + pic2(i) + '<span class="who"><b>' + esc(nm(i)) + "</b><em>" + esc(st[0]) + '</em></span><span class="hp"><i style="width:' + (f[ALIVE] ? Math.round(100 * f[HP] / Math.max(1, f[MAX])) : 0) + '%"></i></span><span class="gm">' + (f[ALIVE] && f[GEMS] ? f[GEMS] + " gems" : "") + "</span></button>"; });
    $("tk-champs").innerHTML = h;
  }
  function panel(R) {
    var me = F(sel, round), it = G.intent[sel][round], sc = banked(round), st = status(sel, round), name = esc(nm(sel));
    $("tk-score").innerHTML = 'Gems banked <b style="color:' + TEAM[0] + '">' + sc[0].toLocaleString("en-GB") + '</b> <span>' + esc(G.teams[0]) + ' · ' + esc(G.teams[1]) + '</span> <b style="color:' + TEAM[1] + '">' + sc[1].toLocaleString("en-GB") + "</b>";
    roster();
    var alive = !!me[ALIVE], fg = alive ? fight(sel, round) : { none: true, nearest: -1 }, why = "", rows0 = R ? R.rows : [];
    if (!alive) why = "It comes back after 60 rounds. It still gets its turns, and spends them shopping and working out paths for later.";
    else if (st[1] === "fight") { var v = fg.none ? "" : fg.tests[fg.hit][2]; why = fg.none ? "" : /Fight|Close/.test(v) ? "Check " + (fg.hit + 1) + " below decided it: " + low(fg.tests[fg.hit][0]) + "." : "Our copy of the rules says \u201c" + v.split(":")[0] + "\u201d here, and the real bot fought. The real rules have more cases than the eight below."; }
    else if (me[CH] === 1 && st[1] === "bank" && me[CH] !== 2 && st[0] === "recalling home") why = "Home heals it to full and opens the shop.";
    else if (st[1] !== "bank" && !fg.none && /^(Fight|Close)/.test(fg.tests[fg.hit][2])) why = "Our copy of the rules says \u201c" + fg.tests[fg.hit][2] + "\u201d here, and the real bot carried on with this. The real rules weigh more than the eight below.";
    else if (!it && st[1] === "walk") why = "Nothing worth the walk is standing. It waits near where the next camp comes back.";
    else if (st[1] === "bank") why = "Gems only count once they are handed in at an altar. Until then, dying gives the whole bag to the killer.";
    else if (it && it[0] === "camp" && rows0.length) { var ix = rows0.map(function (x) { return x.g; }).indexOf(it[1]); why = ix === 0 ? "Of all the camps still standing, it pays the most for the walk." : ix > 0 ? "Our copy of the score ranks it number " + (ix + 1) + ". The real bot weighs more than we show." : "It is going where a camp is about to come back."; }
    var isP = G.bodies[sel].name === "prism", stats = alive ? "Health " + me[HP].toLocaleString("en-GB") + " of " + me[MAX].toLocaleString("en-GB") + (me[MAX] > (BASEHP[G.bodies[sel].name] || 1e9) * 1.3 ? " (" + BASEHP[G.bodies[sel].name].toLocaleString("en-GB") + " at the start, the rest bought)" : "") + " · Strength " + me[STR].toLocaleString("en-GB") + " · Focus " + me[FOC].toLocaleString("en-GB") + (isP && me[GEMS] ? " <b>(" + Math.round(1.5 * me[GEMS]).toLocaleString("en-GB") + " of it from the " + me[GEMS].toLocaleString("en-GB") + " gems she carries)</b>" : "") : "&nbsp;";
    var h = (round <= openEnd() ? draftCard() : "") + '<div class="tk-card tk-head is-' + st[1] + '">' + pic2(sel, "big") + "<div><h5>" + name + " is " + esc(alive ? st[0] : "dead") + "</h5><p>" + (esc(why) || "&nbsp;") + '</p><p class="tk-stats">' + stats + "</p></div></div>";

    // every card below keeps the same shape whatever the round, so nothing jumps while the game plays
    h += '<div class="tk-card"><h5>Should it fight?</h5>';
    if (fg.none) h += '<div class="tk-tug idle"><em>' + (alive ? "No enemy within 6 tiles" : "Dead") + '</em></div><p class="tk-verdict is-none"><b>Nothing to decide</b> ' + (fg.nearest >= 0 ? "The nearest is their " + esc(nm(fg.nearest)) + ", " + fg.near + " tiles away." : "") + ' <button type="button" class="tk-link" data-fight="1">Jump to ' + esc(nm(sel)) + "'s next fight</button></p>";
    else { var share = 100 * fg.ratio / (1 + fg.ratio);
      h += '<div class="tk-tug"><span class="us" style="width:' + share.toFixed(1) + '%">' + fg.us.map(function (i) { return pic2(i); }).join("") + '</span><span class="them">' + fg.them.map(function (i) { return pic2(i); }).join("") + '</span><i title="Strong enough to start a fight"></i></div>' +
        '<p class="tk-verdict ' + (/^(Fight|Close)/.test(fg.tests[fg.hit][2]) ? "is-go" : /^(Run|Get out)/.test(fg.tests[fg.hit][2]) ? "is-run" : "is-none") + '"><b>' + esc(fg.tests[fg.hit][2]) + "</b> " + esc(fg.tests[fg.hit][0]) + ".</p>"; }
    h += '<details class="tk-more"' + (ladOpen ? " open" : "") + '><summary>The eight checks, in order</summary><ol class="tk-lad">' + LAD.map(function (t, i) { var hit = fg.none ? -1 : fg.hit; return '<li class="' + (i === hit ? "hit" : hit >= 0 && i < hit ? "no" : "skip") + '"><span>' + esc(t) + "</span>" + (i === hit ? "<b>" + esc(fg.tests[i][2]) + "</b>" : hit >= 0 && i < hit ? "<em>no</em>" : "") + "</li>"; }).join("") + "</ol></details></div>";

    var rows = rows0.slice(0, 4), mp = 1, mt = 1; rows.forEach(function (x) { mp = Math.max(mp, x.worth * x.chance); mt = Math.max(mt, x.time); }); while (rows.length < 4) rows.push(null);
    var teamP = G.bodies.some(function (o) { return o.team === G.bodies[sel].team && o.name === "prism"; });
    h += '<div class="tk-card"><h5>Which camp next?</h5>' + (teamP ? '<div class="tk-pm"><span class="seg"><button type="button" data-pm="1" aria-pressed="' + P.prism + '">Prism team: gems only</button><button type="button" data-pm="0" aria-pressed="' + !P.prism + '">Ordinary: gems + half the gold</button></span><small>' + (G.fit ? "Two ways to value a camp. In this game the real bot's choices match " + (G.fit[0] >= G.fit[1] ? "gems only" : "the ordinary one") + " more often (" + Math.max(G.fit[0], G.fit[1]) + "% against " + Math.min(G.fit[0], G.fit[1]) + "%)." : "Two ways to value a camp.") + "</small></div>" : "") + '<div class="tk-camps">' + rows.map(function (x, i) { if (!x) return '<div class="tk-camp none"><span class="n">' + (i + 1) + "</span><span></span><span class=\"nm\"><em>no other camp standing</em></span><span></span></div>"; return campRow(x, i); }).join("") + pickedRow() +
      '</div></div>';
    function campRow(x, i) {
      var g = gname(x.g), real = it && it[0] === "camp" && it[1] === x.g, pay = x.worth * x.chance, mine = x.g === tkCamp;
      return '<div class="tk-camp' + (real ? " real" : "") + (mine ? " picked" : "") + '"><span class="n">' + (i + 1) + '</span><img src="img/icons/' + g.icon + '.png" alt=""><span class="nm"><b>' + esc(g.what) + "</b><em>" + esc(g.where) + " · " + x.dist + (x.dist === 1 ? " step" : " steps") + (x.why.length ? " · " + esc(x.why.join(", ")) : "") + "</em></span>" +
        '<span class="bars"><span class="pay"><i style="width:' + Math.min(100, Math.max(3, 100 * pay / mp)) + '%"></i><u>worth ' + Math.round(pay) + '</u></span><span class="cost"><i style="width:' + Math.min(100, Math.max(3, 100 * x.time / mt)) + '%"></i><u>' + Math.round(x.time) + " turns</u></span></span>" + (real ? '<span class="tag">going here</span>' : mine ? '<span class="tag sel">selected</span>' : "") + "</div>"; }
    function pickedRow() { // the camp clicked on the board, when it is not one of the four above: its own rank, or why it has none
      if (tkCamp === null || !G.groups[tkCamp]) return ""; var ix = rows0.map(function (x) { return x.g; }).indexOf(tkCamp), g, cs, up, state;
      if (ix >= 0) return ix < 4 ? "" : campRow(rows0[ix], ix);
      g = gname(tkCamp);
      if (!groupUp(tkCamp, round)) { cs = campState(G.groups[tkCamp][4][0], round); up = nextUp(tkCamp, round);
        state = cs.pie !== undefined ? "captured, " + (up ? "back in " + (up - round) + (up - round === 1 ? " round" : " rounds") : "not back before the game ends") : "dead, its reward is waiting to be captured"; }
      else state = alive ? "cannot be reached on foot" : "no ranking while " + nm(sel) + " is dead";
      return '<div class="tk-camp picked wide"><span class="n">&ndash;</span><img src="img/icons/' + g.icon + '.png" alt=""><span class="nm"><b>' + esc(g.what) + "</b><em>" + esc(g.where + " · " + state) + '</em></span><span class="tag sel">selected</span></div>';
    }

    var tm = G.bodies[sel].team, news = ""; for (var k = G.events.length - 1; k >= 0; k--) { var e = G.events[k]; if (e[0] > round) continue; if (round - e[0] > 25) break; if (e[1] === "capture" && e[3] === tm) { news = "we took " + gname(e[2]).what.toLowerCase() + ", " + gname(e[2]).where; break; } if (e[1] === "death" && G.bodies[e[2]].team === tm) { news = nm(e[2]) + " has died"; break; } }
    h += '<div class="tk-card"><h5>What the team is told</h5><p>Champions cannot see each other\'s plans. Each posts its target, shown on its strip above, so two do not walk to the same small camp.</p><p class="tk-news">Latest news posted: <b>' + esc(news || "nothing new") + "</b></p></div>";
    $("tk-think").innerHTML = h; var d = $("tk-think").querySelector("details"); if (d) d.addEventListener("toggle", function () { ladOpen = d.open; });
  }
  function draw() { if (!G || !map || !pic || !$("strategy").classList.contains("active")) return; if (player) player.redraw(); var R = F(sel, round)[ALIVE] ? rank(sel, round) : null; tkR = R; drawMap(R); panel(R); }

  function key(r) { var f = F(sel, r); return f[ALIVE] ? status(sel, r)[1] + JSON.stringify(G.intent[sel][r]) : "dead"; }
  function decision(dir) { return function (from) { var cur = key(from), R = G.rounds; // the next round where the followed champion settles into something new for three rounds
    for (var r = from + dir; r >= 1 && r <= R; r += dir) { var k = key(r); if (k !== cur && k !== "dead" && key(Math.min(R, r + 1)) === k && key(Math.min(R, r + 2)) === k && key(Math.max(1, r - 1)) !== k) return r; } return null; }; }
  function ticks(c, w, h, X) { // the same marks as the Games viewer: our tributes and every death
    G.events.forEach(function (e) { if (e[1] === "death") { c.fillStyle = "#ff4d4d"; c.fillRect(X(e[0]) - 1, 2, 2, h - 4); } else if (e[1] === "tribute") { c.globalAlpha = 0.75; c.fillStyle = TEAM[G.bodies[e[2]] ? G.bodies[e[2]].team : 0]; c.fillRect(X(e[0]) - 1, 6, 2, h - 12); c.globalAlpha = 1; } });
  }
  function tally() { // how often the simplified score names the camp the bot really chose
    var n = 0, top1 = 0, top3 = 0;
    G.bodies.forEach(function (o, b) { if (o.team !== 0) return; var prev = null; for (var r = 2; r <= G.rounds; r += 1) { var it = G.intent[b][r], key = it && it[0] === "camp" ? it[1] : null; if (key !== null && key !== prev && F(b, r)[ALIVE]) { var rk = rank(b, r).rows.map(function (x) { return x.g; }), ix = rk.indexOf(key); if (ix >= 0) { n++; if (ix === 0) top1++; if (ix < 3) top3++; } } prev = key; } });
    return [n, top1, top3]; }
  function agreement() { // how often the copy names the camp the bot really chose; on a Prism team, with and without her rule
    var hasPrism = G.bodies.some(function (o) { return o.team === 0 && o.name === "prism"; }), keep = P.prism, pc = function (t) { return t[0] ? Math.round(100 * t[1] / t[0]) + "% first choice, " + Math.round(100 * t[2] / t[0]) + "% top three" : ""; };
    P.prism = true; var on = tally(); var txt = "The reasoning shown is a simplified copy of the bot's rules, run on the real game. Over " + on[0] + " camp choices here, the real bot agreed with the copy: " + pc(on) + ".";
    if (hasPrism) { P.prism = false; var off = tally(); txt = "The reasoning shown is a simplified copy of the bot's rules, run on the real game. This is a Prism team, so the camp card can score two ways. Counting gems only, the copy agrees with the real bot over " + on[0] + " choices: " + pc(on) + ". Counting gems plus half the gold: " + pc(off) + "."; }
    if (hasPrism && on[0]) G.fit = [Math.round(100 * on[1] / on[0]), Math.round(100 * off[1] / off[0])];
    P.prism = keep; $("tk-agree").textContent = on[0] ? txt : ""; draw();
  }
  function open(name) {
    which = name; player.pause(); document.querySelectorAll("#tk-games button").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.g === name); });
    json("data/think/" + name + ".json").then(function (g) { return json(g.mapfile || "data/pool/" + g.map + ".json").then(function (m) { return window.NovaMaps.picture(m).then(function (p) { G = g; map = m; pic = p; tkB.set(p, m.w, m.h); }); }); }).then(function () {
      if (!G.intent) prepare(); sel = 0; tkCamp = null; ["marcella", "vesper_vale", "prism"].forEach(function (want) { G.bodies.forEach(function (o, i) { if (o.team === 0 && o.name === want) sel = i; }); }); G.d0 = null; // follow the carrier
      moments(); player.load(G.rounds, 1); setTimeout(agreement, 60);
    }).catch(function () { $("tk-think").innerHTML = '<div class="tk-card"><p>This game could not be loaded.</p></div>'; });
  }
  window.NovaThink = { P: P, tally: tally, dbg: function () { return { G: G, rank: rank, groupUp: groupUp, F: F, centre: centre, gname: gname }; }, start: function () {
    if (!$("tk")) return; var loaded = false, go = function () { if (!loaded && $("strategy").classList.contains("active")) { loaded = true; open(which); } else draw(); };
    $("tk-games").addEventListener("click", function (e) { var b = e.target.closest("[data-g]"); if (b) open(b.dataset.g); });
    $("tk-think").addEventListener("click", function (e) { var b = e.target.closest("[data-pm]"), f = e.target.closest("[data-fight]"); if (b) { P.prism = b.dataset.pm === "1"; draw(); }
      if (f) { for (var r = round + 1; r <= G.rounds; r++) if (F(sel, r)[ALIVE] && !fight(sel, r).none) { player.seek(r); break; } } });
    $("tk-moments").addEventListener("click", function (e) { var b = e.target.closest("[data-r]"); if (!b) return; if (b.dataset.c) G.bodies.forEach(function (o, i) { if (o.team === 0 && o.name === b.dataset.c) sel = i; }); player.seek(+b.dataset.r); });
    $("tk-champs").addEventListener("click", function (e) { var b = e.target.closest("[data-b]"); if (b) { sel = +b.dataset.b; draw(); $("tk").focus({ preventScroll: true }); } });
    player = window.NovaPlayer.mount($("tk-bar"), { host: $("tk"), min: 1, onRound: function (r) { round = r; draw(); }, onFrame: function () { if (G && map && pic) drawMap(tkR); }, decorate: function (c, w, h, X) { if (G) ticks(c, w, h, X); }, tip: function (r, span) {
      if (!G) return ""; var best = null, bd = 1e9, nm = function (i) { var n = String((G.bodies[i] || {}).name || ""); return NAME[n] || n.charAt(0).toUpperCase() + n.slice(1).replace(/_/g, " "); };
      G.events.forEach(function (e) { if (e[1] !== "tribute" && e[1] !== "death") return; var d = Math.abs(e[0] - r); if (d <= span && d < bd) { bd = d; best = e; } });
      return best ? (best[1] === "tribute" ? best[4] + " gems banked by " + nm(best[2]) : nm(best[2]) + " dies") + (best[0] !== r ? ", round " + best[0] : "") : ""; }, jumps: { label: "decision", prev: decision(-1), next: decision(1) } });
    var tkTools = function () { var el = $("tk-tools"); if (!el) return; el.querySelector('[data-zoom="0"]').textContent = Math.round(cam.zoom() * 100) + "%"; el.querySelector("[data-follow]").setAttribute("aria-pressed", tkFollow); };
    tkB = window.NovaPlayer.board($("tk-map"), { max: 6, pad: 12, height: function () { return Math.max(280, Math.min(520, window.innerHeight - 280)); }, onHover: function () { if (G && map && pic) drawMap(tkR); }, onChange: function () { tkTools(); draw(); },
      onTap: function (hit) { var g = null; if (!G) return; if (hit && hit.ch !== undefined) { if (hit.ch !== sel) { sel = hit.ch; draw(); } return; } // click one of our champions on the board to follow its reasoning
        if (hit && hit.tile) G.camps.forEach(function (cp) { if (cp[2] === hit.tile[0] && cp[3] === hit.tile[1] && G.gOf[cp[0]] !== undefined) g = G.gOf[cp[0]]; }); // a camp: where it stands in the chosen champion's ranking. Empty ground clears it, as in the Games viewer
        tkCamp = g; draw(); } }); cam = tkB.cam;
    $("tk-map").addEventListener("pointermove", function (e) { var xy = $("tk-xy"), hit; if (!xy || cam.dragging()) return; hit = tkB.pick(e); // the hovered tile, as in the visualiser
      if (hit && hit.ch !== undefined) { var hf = F(hit.ch, round); hit = { tile: [hf[X], hf[Y]] }; } xy.textContent = hit && hit.tile ? "x: " + hit.tile[0] + ", y: " + hit.tile[1] : "x: \u2014, y: \u2014"; });
    $("tk-map").addEventListener("pointerleave", function () { if ($("tk-xy")) $("tk-xy").textContent = "x: \u2014, y: \u2014"; });
    if ($("tk-tools")) $("tk-tools").addEventListener("click", function (e) { var z = e.target.closest("[data-zoom]"); if (z) { if (+z.dataset.zoom) cam.step(+z.dataset.zoom); else cam.reset(); } else if (e.target.closest("[data-follow]")) { tkFollow = !tkFollow; draw(); } tkTools(); });
    window.NovaArt.ready(function () { draw(); }); // draw again once the sprite sheet is in
    var stage = document.querySelector(".tk-stage"), fit = function () { if (stage.offsetHeight) stage.classList.toggle("fits", stage.offsetHeight + 112 <= window.innerHeight); }; // the map column follows the reader only where all of it fits under the page's bars
    if (stage) { window.addEventListener("resize", fit); if ("ResizeObserver" in window) new ResizeObserver(fit).observe(stage); else setTimeout(fit, 0); }
    window.addEventListener("hashchange", function () { setTimeout(go, 0); }); window.addEventListener("resize", function () { player.redraw(); draw(); }); setTimeout(go, 0);
  } };
})();
