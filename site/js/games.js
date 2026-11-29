// Game viewer on the Results tab: replays a real ladder game from its match summary. The summary lists every event
// with its round and tile, plus per-round totals, but no per-round positions, so champions are shown where they
// last did something rather than walking.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var TEAM = ["#58b0ff", "#ff6b5a"], ICON = { w: "wolf", e: "elk", L: "golem", M: "monolith", g: "gem", d: "gold", A: "altar" };
  var index = null, game = null, map = null, pic = null, round = 0, player = null, icons = {}, cache = {};
  var CLEAR = 0, TRIBUTE = 1, KILL = 2, DEATH = 3, LOSS = 4, WARD = 5, FADE = 30, RESPAWN = 60;
  var sel = null, camp = null, layers = { wards: true, camps: false, deaths: false }, wards = [], cam = null, follow = null, vis = null, view = null; // follow: the champion the camera goes after, or null // view: the shared board (NovaPlayer.board)
  var EYE = '<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3" fill="currentColor"/></svg>';
  var CAMI = '<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.5" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
  // What one champion can see at this round, as near as a match summary allows: 8 tiles around where it last acted and 6 around the
  // ward it last placed, with walls blocking the line. A dead champion keeps only its ward. Bushes are not modelled.
  function sight(ci) {
    var me = null, ward = null, dead = false;
    game.events.forEach(function (e) { if (e[2] !== ci || e[0] > round) return; if (e[1] === WARD) ward = e; if (e[1] !== LOSS) { me = e; dead = e[1] === DEATH && round - e[0] < RESPAWN; } });
    if (game.track) { var tr0 = trk(ci, round); dead = !tr0 || !tr0[4]; me = dead ? null : [0, 0, 0, tr0[1], tr0[2]]; } // its real tile this round, where the game has its path
    if (!me && !ward) return null; var out = new Uint8Array(map.w * map.h);
    var lit = function (ox, oy, rad) {
      for (var y = Math.max(0, oy - rad); y <= Math.min(map.h - 1, oy + rad); y++) for (var x = Math.max(0, ox - rad); x <= Math.min(map.w - 1, ox + rad); x++) {
        if (out[y * map.w + x]) continue; var n = Math.max(Math.abs(x - ox), Math.abs(y - oy)), ok = true;
        for (var s = 1; s < n && ok; s++) if ((map.rows[Math.round(oy + (y - oy) * s / n)] || "")[Math.round(ox + (x - ox) * s / n)] === "#") ok = false;
        if (ok) out[y * map.w + x] = 1;
      }
    };
    if (me && !dead) lit(me[3], me[4], 8); if (ward) lit(ward[3], ward[4], 6); return out;
  }
  var CAMP = { w: "Wolf camp", e: "Elk camp", L: "Golem camp", M: "Monolith", g: "Gem cluster", d: "Gold cluster", A: "Altar" };

  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;"); }
  function at(steps, r) { var v = 0; for (var i = 0; i < steps.length && steps[i][0] <= r; i++) v = steps[i][1]; return v; } // a stepped line read at a round
  function json(url) { return cache[url] || (cache[url] = fetch(url).then(function (r) { if (!r.ok) throw new Error(url + " " + r.status); return r.json(); })); }
  function icon(name) { if (!icons[name]) { icons[name] = new Image(); icons[name].onload = draw; icons[name].src = "img/icons/" + name + ".png"; } return icons[name]; }

  var PORT = { "Ryth": "ryth", "Vesper Vale": "vesper", "Vendetta": "vendetta", "Cassi": "cassi", "Issac": "issac", "Cassi & Issac": "cassi", "Stellar": "stellar", "Prism": "prism", "Marcella": "marcella", "Willow": "willow", "Ren": "ren", "Varg": "varg", "Tavi": "tavi", "Heart of Ruin": "heart" };
  function carried(ci) { return at(game.champs[ci].bag, round); } // the gems a champion holds at this round
  // Where a champion really is. game.track holds every champion's path, cut from the game's replay: rows of [round, x, y, health %,
  // alive, channel, how far the channel has got %, stunned], one each time something changed, trailing zeros left off. trk(ci, r) is a champion's row at a round. whereAt(ci) is where to draw it
  // now: while the game plays it slides from this round's tile to the next, so a champion walks instead of jumping.
  var trkI = [];
  function trk(ci, r) { var rows = game.track.b[ci], i = trkI[ci] || 0; if (!rows || !rows.length) return null; if (i >= rows.length || rows[i][0] > r) i = 0; while (i + 1 < rows.length && rows[i + 1][0] <= r) i++; trkI[ci] = i; return rows[i][0] <= r ? rows[i] : null; }
  function whereAt(ci) { // -> [x, y, health 0..1, channel, the way it is heading (-1 left, 1 right, 0 still), the channel's progress 0..1, stunned] or null when it is dead or not yet in the game
    var t = player ? player.pos() : round, r = Math.floor(t), f = t - r, a = trk(ci, r), b = f > 0 ? trk(ci, r + 1) : null; if (!a || !a[4]) return null;
    if (b && b[4] && Math.max(Math.abs(b[1] - a[1]), Math.abs(b[2] - a[2])) <= 3) return [a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, a[3] / 100, a[5] || 0, b[1] < a[1] ? -1 : b[1] > a[1] ? 1 : 0, (a[6] || 0) / 100, a[7] || 0]; // a step and a dash together cover three tiles in a turn: that slides. A recall, a teleport or a respawn is a jump
    return [a[1], a[2], a[3] / 100, a[5] || 0, 0, (a[6] || 0) / 100, a[7] || 0];
  }
  // The rest of what the replay gives (game.track): every camp's health, every attack and every capture.
  //   camps [x, y, full health]; chp [round, camp, health] from that round on; hits [round, champion, cast, x, y, then kind (1 a champion,
  //   2 a camp), which, health taken, for each thing it touched]; caps [first round, last round, team, done, gems, gold, the group's camps];
  //   groups [gems, gold, rounds to respawn, its camps]; cdie [round, camp] a camp killed in that round; ups [round, group] a group back in that round.
  var cmpRows = [], cmpI = [], hitsBy = {}, numsBy = {}, grpOf = [], dieBy = [], paidBy = [], upBy = [], camGo = window.NovaPlayer.chase();
  function prepTrack() { var T = game.track; trkI = []; cmpRows = []; cmpI = []; hitsBy = {}; numsBy = {}; grpOf = []; dieBy = []; paidBy = []; upBy = []; if (!T || !T.camps) return;
    (T.groups || []).forEach(function (gr, gi) { for (var i = 3; i < gr.length; i++) grpOf[gr[i]] = gi; paidBy[gi] = []; upBy[gi] = []; }); // each camp's group; each group's paid captures and returns, in order
    (T.cdie || []).forEach(function (q) { (dieBy[q[1]] = dieBy[q[1]] || []).push(q[0]); }); (T.ups || []).forEach(function (q) { upBy[q[1]].push(q[0]); });
    if (T.groups) T.caps.forEach(function (q) { if (q[3]) paidBy[grpOf[q[6]]].push(q[1]); });
    T.camps.forEach(function (cp, id) { cmpRows[id] = []; }); T.chp.forEach(function (q) { cmpRows[q[1]].push(q); });
    T.hits.forEach(function (h) { (hitsBy[h[0]] = hitsBy[h[0]] || []).push(h); }); }
  function campHp(id, r) { var rows = cmpRows[id], i = cmpI[id] || 0, full = game.track.camps[id][2]; if (!rows.length) return full; if (i >= rows.length || rows[i][0] > r) i = 0; while (i + 1 < rows.length && rows[i + 1][0] <= r) i++; cmpI[id] = i; return rows[i][0] <= r ? rows[i][2] : full; } // a camp's health at the start of a round
  function campOn(x, y) { var cs = game.track && game.track.camps, i; if (cs) for (i = 0; i < cs.length; i++) if (cs[i][0] === x && cs[i][1] === y) return i; return -1; } // the camp on a tile, or -1
  function deadState(id, t) { // a dead camp at a time: { gems, gold } while its group's reward still lies there for whoever captures it, or { pie: 0..1, back: round } once it is captured and on its way back
    var T = game.track, gi = grpOf[id], gr = T.groups && T.groups[gi], r = Math.floor(t), D = 0, P = 0, E = 0; if (!gr) return null;
    (dieBy[id] || []).forEach(function (d) { if (d < r) D = d; }); // this death: the last time it was killed before this round
    paidBy[gi].forEach(function (p2) { if (!P && p2 > D && p2 <= r) P = p2; }); if (!P) return { gems: gr[0] > 0, gold: gr[1] > 0 };
    upBy[gi].forEach(function (e) { if (!E && e >= P) E = e; }); E = E ? E + 1 : P + gr[2] + 1; // a group back in round E shows from E + 1; the game may end first
    return { pie: Math.max(0, Math.min(1, (t - P) / Math.max(1, E - P))), back: E }; }
  function taken(r) { // what each thing lost in a round, all its hits added up: [kind, which, health, the team that hit it]
    var out = numsBy[r], by = {}; if (out) return out; out = numsBy[r] = [];
    (hitsBy[r] || []).forEach(function (h) { for (var j = 5; j < h.length; j += 3) { var key = h[j] + ":" + h[j + 1], q = by[key]; if (!q) { q = by[key] = [h[j], h[j + 1], 0, game.champs[h[1]].team]; out.push(q); } q[2] += h[j + 2]; } });
    return out; }
  function overlay() { // over the board, as the visualiser has them: the tribute bar, filling from each side towards 1,000
    var el = $("gv-trib"); if (!el || !game) return; var a = at(game.teams[0].race, now()), b = at(game.teams[1].race, now());
    el.querySelector("i").style.width = Math.min(50, a / 20) + "%"; el.querySelector("u").style.width = Math.min(50, b / 20) + "%"; el.title = game.teams[0].name + " " + a + " \u00b7 first to 1,000 \u00b7 " + b + " " + game.teams[1].name;
  }
  function fit(cv, w, h) { // size a canvas to its box at the screen's pixel density
    var dpr = Math.min(2, window.devicePixelRatio || 1); cv.style.height = h + "px";
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    var c = cv.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h); return c;
  }

  function drawBoard() {
    if (!view || !map || !pic) return; var lp = null, tNow = player ? player.pos() : round; // the camera goes after a followed champion
    if (follow !== null) { if (game.track) { var fw = whereAt(follow); if (fw) { fw = camGo([fw[0], fw[1]], tNow, !!player && player.playing(), game.id + ":" + follow); lp = [0, 0, 0, fw[0], fw[1]]; } } else game.events.forEach(function (e) { if (e[2] === follow && e[0] <= round && e[1] !== LOSS) lp = e; }); }
    var T = game.track && game.track.camps ? game.track : null, skip = null, skipKey = 0, chpNow = [];
    if (T) { skip = {}; T.camps.forEach(function (cp, id) { var h = chpNow[id] = campHp(id, round); if (h <= 0) { skip[cp[1] * map.w + cp[0]] = 1; skipKey = (skipKey * 31 + id + 1) % 1000003; } }); } // a dead camp leaves the board until it is back
    var v = view.begin({ centre: lp ? [lp[3], lp[4]] : null, skip: skip, skipKey: skipKey }); if (!v) return; var c = v.c, at = v.at; // at(x, y): the tile's place on screen and its width there
    var fog = vis !== null ? sight(vis) : null; // the view through one champion's eyes: everything it cannot see goes dark
    if (fog) { c.fillStyle = "rgba(6,6,10,0.8)"; for (var fy = 0; fy < map.h; fy++) for (var fx = 0; fx < map.w; fx++) { if (fog[fy * map.w + fx]) continue; var fp = at(fx, fy), fq = at(fx, fy + (fy + 1 < map.h ? 1 : -1)), fh = Math.abs(fq[1] - fp[1]) + 1, fw = fp[2] + 1; c.fillRect(fp[0] - fw / 2, fp[1] - fh / 2, fw, fh); } }
    var seen = {}, wardOf = {}; wards = []; // each champion's latest event so far, and its ward
    game.events.forEach(function (e) {
      if (e[0] > round) return; var age = round - e[0], tm = game.champs[e[2]].team;
      if (e[1] !== LOSS) seen[e[2]] = e;
      if (e[1] === WARD) wardOf[e[2]] = e; // a champion has one ward: where it last put it, until it places another
      if (age < FADE && e[1] === TRIBUTE) { var p = at(e[3], e[4]); c.globalAlpha = 1 - age / FADE; label(c, "+" + e[5], p[0], p[1] - p[2] * 2 - age * 0.3, TEAM[tm], 15); c.globalAlpha = 1; }
    });
    if (layers.wards) Object.keys(wardOf).forEach(function (id) { var e = wardOf[id], w = at(e[3], e[4]); if (fog && !fog[e[4] * map.w + e[3]]) return;
      if (!window.NovaArt.ward(c, w[0], w[1], w[2], TEAM[game.champs[id].team])) { c.fillStyle = TEAM[game.champs[id].team]; c.beginPath(); c.arc(w[0], w[1], Math.max(3, w[2] * 0.3), 0, 6.3); c.fill(); } wards.push([w[0], w[1] - 3, Math.max(8, w[2] * 0.5), +id, e[0]]); }); // the game's own ward marker: an orb in the team's colour between two wings
    if (layers.camps) { var own = {}; game.events.forEach(function (e) { if (e[1] === CLEAR && e[0] <= round) own[e[4] * map.w + e[3]] = game.champs[e[2]].team; }); // who last cleared each camp
      Object.keys(own).forEach(function (key) { var x = key % map.w, y = (key - x) / map.w; if (skip && skip[key]) return; view.camp(x, y, { holder: TEAM[own[key]] }); }); } // its token's ring turns that team's colour
    if (T) T.camps.forEach(function (cp, id) { var h = chpNow[id], ds, q; if (fog && !fog[cp[1] * map.w + cp[0]]) return;
      if (h > 0) { if (h < cp[2]) view.camp(cp[0], cp[1], { hp: h / cp[2] }); return; } // a hurt camp's health, over it
      ds = deadState(id, tNow); if (ds) { q = at(cp[0], cp[1]); window.NovaArt.dead(c, q[0], q[1], q[2], ds); } }); // a dead camp, as the visualiser marks it: what is still there to capture, then the clock until it is back
    if (layers.deaths) game.events.forEach(function (e) { if (e[1] !== DEATH || e[0] > round) return; var p = at(e[3], e[4]), s = Math.max(3, p[2] * 0.4); c.strokeStyle = TEAM[game.champs[e[2]].team]; c.globalAlpha = 0.8; c.lineWidth = 2; c.beginPath(); c.moveTo(p[0] - s, p[1] - s); c.lineTo(p[0] + s, p[1] + s); c.moveTo(p[0] + s, p[1] - s); c.lineTo(p[0] - s, p[1] + s); c.stroke(); c.globalAlpha = 1; });
    if (camp) view.camp(camp[0], camp[1], { rim: "#ffd23f" }); // the chosen camp: a yellow rim round its token
    if (sel !== null && game.track) { var pts = [], k0, q0, here = whereAt(sel); // where the chosen champion has walked over the last 24 rounds
      for (k0 = Math.max(1, round - 24); k0 <= round; k0++) { q0 = trk(sel, k0); if (q0 && q0[4] && (!pts.length || pts[pts.length - 1][0] !== q0[1] || pts[pts.length - 1][1] !== q0[2])) { if (pts.length && Math.max(Math.abs(pts[pts.length - 1][0] - q0[1]), Math.abs(pts[pts.length - 1][1] - q0[2])) > 3) pts = []; pts.push([q0[1], q0[2]]); } }
      if (here) pts.push([here[0], here[1]]);
      if (pts.length > 1) { c.strokeStyle = "#ffd23f"; c.lineWidth = 2; c.lineJoin = "round"; pts.forEach(function (pt, i) { if (!i) return; var a = at(pts[i - 1][0], pts[i - 1][1]), b = at(pt[0], pt[1]); c.globalAlpha = 0.15 + 0.75 * i / pts.length; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); }); c.globalAlpha = 1; } }
    else if (sel !== null) { var tr = game.events.filter(function (e) { return e[2] === sel && e[0] <= round && e[1] !== LOSS && e[1] !== WARD; }).slice(-14); // without a path: where its events were
      if (tr.length > 1) { c.strokeStyle = "#ffd23f"; c.lineWidth = 2; c.lineJoin = "round"; tr.forEach(function (e, i) { if (!i) return; var a = at(tr[i - 1][3], tr[i - 1][4]), b = at(e[3], e[4]); c.globalAlpha = 0.2 + 0.7 * i / tr.length; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.fillStyle = "#ffd23f"; c.beginPath(); c.arc(b[0], b[1], 2.5, 0, 6.3); c.fill(); }); c.globalAlpha = 1; } }
    if (game.track) { var tops = {}, capt = T ? capturing(tNow) : {}; // every living champion on its real tile, far rows first so a nearer one covers the one behind. tops: where each one's health bar starts. capt: how far each capturing champion's capture has got
      game.champs.map(function (ch, id) { return [id, whereAt(id)]; }).filter(function (q) { return q[1]; }).sort(function (m, n) { return n[1][1] - m[1][1]; }).forEach(function (q) { var id = q[0], w = q[1], ch = game.champs[id];
        if (fog && !fog[Math.round(w[1]) * map.w + Math.round(w[0])]) return;
        tops[id] = view.unit({ id: id, name: ch.name, face: PORT[ch.name], x: w[0], y: w[1], colour: TEAM[ch.team], sel: id === sel, flip: w[4] ? w[4] < 0 : ch.team === 1, gems: carried(id), hp: w[2], stun: !!w[6],
          pie: w[3] === 2 ? [w[5], "#b07cff"] : w[3] && w[5] ? [w[5], "#f2f6ff"] : capt[id] !== undefined ? [capt[id], TEAM[ch.team]] : null }).top; }); // it faces the way it is walking. Its disc: purple for a tribute, white for a recall or a teleport, its team's colour for a capture, as in the walkthrough
      if (T) { strikes(c, at, fog, tNow, tops); rewards(c, at, fog, tNow, tops); }
      return; }
    Object.keys(seen).forEach(function (id) { // where each champion last did something; a death greys it out with a cross
      var e = seen[id], age = round - e[0], mine = +id === sel; if (age > 45 && !mine) return; var ch = game.champs[id], p = at(e[3], e[4]), r = Math.max(11, p[2] * 1.3), dead = e[1] === DEATH, cy = p[1] - p[2] * 0.3;
      if (dead) return; // a dead champion leaves the board, as in the official visualiser; its portrait counts down instead
      if (fog && !fog[e[4] * map.w + e[3]]) return;
      view.unit({ id: +id, name: ch.name, face: PORT[ch.name], x: e[3], y: e[4], colour: TEAM[ch.team], sel: mine, flip: ch.team === 1, gems: carried(+id), alpha: Math.max(mine ? 0.6 : 0, 1 - age / 60) }); // a token from far out, the game's sprite close up; the chosen one has a white rim
    });
  }
  // A capture: a team's champion standing on a dead group's tiles for five rounds (three with a Capture emblem). The champion
  // doing it carries a disc in its team's colour that fills as the capture runs. When it lands, what it paid rises off that
  // champion: gems in purple, gold in gold.
  function onGroup(q, r) { // the champions of a capture's team that stand on its group's tiles at a round
    var tiles = {}, i, out = []; for (i = 6; i < q.length; i++) tiles[game.track.camps[q[i]][0] + "," + game.track.camps[q[i]][1]] = 1;
    game.champs.forEach(function (ch, id) { var a = ch.team === q[2] ? trk(id, r) : null; if (a && a[4] && tiles[a[1] + "," + a[2]]) out.push(id); }); return out; }
  function capturing(t) { var out = {}, r = Math.floor(t); // champion -> how far its capture has got, 0..1
    game.track.caps.forEach(function (q) { if (t < q[0] || t >= q[1]) return; onGroup(q, r).forEach(function (id) { out[id] = Math.min(1, (t - q[0]) / (q[3] ? q[1] - q[0] : 5)); }); }); return out; }
  function rewards(c, at, fog, t, tops) {
    game.track.caps.forEach(function (q) { var age = t - q[1], txt = q[4] ? "+" + q[4] : q[5] ? "+" + q[5] : "", w, p, y, size; if (!q[3] || !txt || age < 0 || age >= 8) return;
      if (q.who === undefined) q.who = onGroup(q, q[1]).concat(onGroup(q, q[1] - 1))[0]; // who took it: still on the group as the round it pays begins
      w = q.who !== undefined ? whereAt(q.who) : null; if (!w) { w = [0, 0]; for (var i = 6; i < q.length; i++) { w[0] += game.track.camps[q[i]][0] / (q.length - 6); w[1] += game.track.camps[q[i]][1] / (q.length - 6); } }
      if (fog && !fog[Math.round(w[1]) * map.w + Math.round(w[0])]) return; p = at(w[0], w[1]); size = Math.max(11, Math.min(16, p[2] * 0.42));
      y = (q.who !== undefined && tops[q.who] !== undefined ? tops[q.who] : p[1] - p[2] * 1.4) - size * 0.75 - age * size * 0.35;
      c.globalAlpha = Math.max(0, 1 - age / 8); label(c, txt, p[0], y, q[4] ? "#c9a2ff" : "#ffd166", size); c.globalAlpha = 1; });
  }
  // Attacks. A hit made in round R flies while that round plays: a slash from next to its target, a bolt from further off, a
  // thicker one for an ability. What it took then rises off the target and fades over three rounds, one number a target: red off a champion, green for
  // healing, gold off a camp (only from close up, where there is room). Paused, a thin line joins each of the last round's hits
  // to what it hit.
  function strikes(c, at, fog, t, tops) {
    var R = Math.floor(t), f = t - R, T = game.track, live = hitsBy[R] || [], dark = function (x, y) { return fog && !fog[Math.round(y) * map.w + Math.round(x)]; };
    var spot = function (kind, id) { var w; if (kind === 2) return T.camps[id] ? [T.camps[id][0], T.camps[id][1]] : null; w = whereAt(id); return w ? [w[0], w[1]] : null; };
    var ends = function (h) { var from = whereAt(h[1]), to = (h.length > 5 ? spot(h[5], h[6]) : null) || [h[3], h[4]], a, b; if (!from || (dark(to[0], to[1]) && dark(from[0], from[1]))) return null;
      a = at(from[0], from[1]); b = at(to[0], to[1]); return [a[0], a[1] - a[2] * 0.45, b[0], b[1] - b[2] * 0.35, b[2], Math.max(Math.abs(from[0] - to[0]), Math.abs(from[1] - to[1]))]; }; // from its chest to the target's body
    c.save(); c.lineCap = "round";
    if (f > 0) live.forEach(function (h, i) { var q = (f - 0.45 * i / live.length) / 0.5, e, col, lw, ang, k, hx, hy, tx, ty, s; if (q < 0 || q > 1.3) return; e = ends(h); if (!e) return; // each in its turn, half a round in flight
      col = TEAM[game.champs[h[1]].team]; lw = Math.max(2, e[4] * (h[2] ? 0.16 : 0.1)); ang = Math.atan2(e[3] - e[1], e[2] - e[0]);
      if (q > 1) { k = (q - 1) / 0.3; s = e[4] * (0.25 + 0.35 * k); c.globalAlpha = 1 - k; c.strokeStyle = "#fff"; c.lineWidth = Math.max(1.5, lw * 0.7); c.beginPath(); // it lands: a spark
        [0.5, 1.6, 2.7, 3.8, 4.9, 6].forEach(function (d) { c.moveTo(e[2] + Math.cos(d) * s * 0.45, e[3] + Math.sin(d) * s * 0.45); c.lineTo(e[2] + Math.cos(d) * s, e[3] + Math.sin(d) * s); }); c.stroke(); return; }
      if (!h[2] && e[5] <= 1.5) { s = e[4] * 0.62; k = ang + Math.PI - 1.1; c.lineWidth = lw * 1.6; c.strokeStyle = col; c.globalAlpha = 0.9; c.beginPath(); c.arc(e[2], e[3], s, k, k + 2.2 * q); c.stroke(); // next to it: a slash sweeps across the side it is hit from
        c.lineWidth = lw * 0.7; c.strokeStyle = "#fff"; c.beginPath(); c.arc(e[2], e[3], s, k + 2.2 * Math.max(0, q - 0.4), k + 2.2 * q); c.stroke(); return; }
      hx = e[0] + (e[2] - e[0]) * q; hy = e[1] + (e[3] - e[1]) * q; k = Math.max(0, q - 0.4); tx = e[0] + (e[2] - e[0]) * k; ty = e[1] + (e[3] - e[1]) * k; // from further off: a bolt with a short tail
      c.globalAlpha = 0.9; c.strokeStyle = col; c.lineWidth = lw * 1.5; c.beginPath(); c.moveTo(tx, ty); c.lineTo(hx, hy); c.stroke(); c.strokeStyle = "#fff"; c.lineWidth = lw * 0.6; c.beginPath(); c.moveTo((tx + hx) / 2, (ty + hy) / 2); c.lineTo(hx, hy); c.stroke(); });
    if (f === 0 && player && !player.playing()) (hitsBy[R - 1] || []).forEach(function (h) { var e = ends(h); if (!e) return; c.globalAlpha = 0.55; c.strokeStyle = TEAM[game.champs[h[1]].team]; c.lineWidth = 1.5; c.beginPath(); c.moveTo(e[0], e[1]); c.lineTo(e[2], e[3]); c.stroke(); c.fillStyle = "#fff"; c.beginPath(); c.arc(e[2], e[3], 2, 0, 6.3); c.fill(); }); // paused: who hit what in the round just played
    c.restore();
    var put = []; // where numbers already are: one that would land on another steps up a line
    var shown = {}; // one number a target: its newest round's total, until a newer one takes its place
    [1, 2, 3].forEach(function (back) { var r = R - back, age = t - r - 1; if (r < 1) return; taken(r).forEach(function (q) { var s = spot(q[0], q[1]), p, size, txt, x, y, w, n; if (!q[2] || shown[q[0] + ":" + q[1]] || !s || dark(s[0], s[1])) return; p = at(s[0], s[1]); if (q[0] === 2 && p[2] < 24) return; shown[q[0] + ":" + q[1]] = 1;
      size = Math.max(11, Math.min(16, p[2] * 0.42)); txt = (q[2] > 0 ? "−" : "+") + Math.abs(q[2]); x = p[0]; y = (q[0] === 1 && tops[q[1]] !== undefined ? tops[q[1]] : p[1] - p[2] * 1.9) - size * 0.75 - age * Math.max(size, p[2] * 0.3); w = txt.length * size * 0.62;
      for (n = 0; n < 6 && put.some(function (o) { return Math.abs(o[0] - x) < (o[2] + w) / 2 && Math.abs(o[1] - y) < size * 0.9; }); n++) y -= size; put.push([x, y, w]);
      c.globalAlpha = Math.max(0, 1 - age / 3); label(c, txt, x, y, q[2] < 0 ? "#7be08a" : q[0] === 2 ? "#ffd166" : "#ff8a75", size); }); });
    c.globalAlpha = 1;
  }
  // Key moments worked out from the events: big tributes, kills that took a bag, lead changes, and the finish.
  function moments() {
    var out = [], lead = -1, sc = [0, 0], T = function (i) { return game.teams[i].us ? "BattleCats" : game.teams[i].name; };
    var loss = {}; game.events.forEach(function (e) { if (e[1] === LOSS) loss[e[0] + ":" + e[2]] = e[5]; });
    game.events.forEach(function (e) {
      var ch = game.champs[e[2]], tm = ch.team;
      if (e[1] === TRIBUTE) { sc[tm] += e[5]; var now = sc[0] === sc[1] ? lead : sc[0] > sc[1] ? 0 : 1;
        if (now !== lead && lead >= 0) out.push([e[0], tm, "lead", T(tm) + " take the lead, " + sc[tm] + " to " + sc[1 - tm]]); else if (e[5] >= 150) out.push([e[0], tm, "bank", ch.name + " tributes " + e[5] + " gems for " + T(tm)]);
        lead = now; }
      if (e[1] === DEATH) { var bag = loss[e[0] + ":" + e[2]] || 0; if (bag >= 40) out.push([e[0], 1 - tm, "kill", ch.name + " (" + T(tm) + ") dies carrying " + bag + " gems"]); }
    });
    var deaths = game.events.filter(function (e) { return e[1] === DEATH; }), i = 0, lost; // fights: two or more deaths close together
    while (i < deaths.length) { var j = i; while (j + 1 < deaths.length && deaths[j + 1][0] - deaths[j][0] <= 25) j++;
      if (j > i) { lost = [0, 0]; for (var q = i; q <= j; q++) lost[game.champs[deaths[q][2]].team]++; var win = lost[0] === lost[1] ? -1 : lost[0] < lost[1] ? 0 : 1;
        out.push([deaths[i][0], win < 0 ? 0 : win, "fight", "Fight, " + (deaths[i][0] === deaths[j][0] ? "round " + deaths[i][0] : "rounds " + deaths[i][0] + " to " + Math.min(game.rounds, deaths[j][0])) + ": " + T(0) + " lose " + lost[0] + (lost[0] === 1 ? " champion, " : " champions, ") + T(1) + " lose " + lost[1], Math.min(game.rounds, deaths[j][0])]); }
      i = j + 1; }
    var w = game.teams[0].result === "win" ? 0 : 1, n0 = out.length, late; out = out.filter(function (m) { return !(m[2] === "lead" && m[0] >= game.rounds - 1); }); late = out.length < n0;
    out.push([game.rounds, w, "end", T(w) + " win " + game.teams[w].gems.toLocaleString("en-GB") + " to " + game.teams[1 - w].gems.toLocaleString("en-GB") + (late ? ", overtaking with the final tribute" : "")]);
    (game.highlights || []).forEach(function (h) { out.push([h.round, h.team === "B" ? 1 : 0, "note", h.text]); }); // extra moments read from the official visualiser, when the game file has them
    out.forEach(function (m) { if (m[0] > game.rounds) m[0] = game.rounds; }); var ord = { end: 1 };
    out.sort(function (a, b) { return a[0] - b[0] || (ord[a[2]] || 0) - (ord[b[2]] || 0); });
    var rank = { end: 0, lead: 1, fight: 2, kill: 3, note: 3, bank: 4 }; // when there are too many, the less decisive kinds go first
    if (out.length > 12) { var leads = out.filter(function (m) { return m[2] === "lead"; }), keep = leads.slice(-1), rest = out.filter(function (m) { return keep.indexOf(m) < 0; }); // the lead change that stuck always stays; of the rest, the latest lead changes first
      out = keep.concat(rest.sort(function (a, b) { return rank[a[2]] - rank[b[2]] || (a[2] === "lead" ? b[0] - a[0] : a[0] - b[0]); }).slice(0, 12 - keep.length)).sort(function (a, b) { return a[0] - b[0] || (ord[a[2]] || 0) - (ord[b[2]] || 0); }); }
    return out;
  }
  // One or two plain sentences on what decided the game, worked out from the events.
  function verdict() {
    var T = function (i) { return game.teams[i].us ? "BattleCats" : game.teams[i].name; }, w = game.teams[0].result === "win" ? 0 : 1, l = 1 - w;
    var lostGems = [0, 0], deaths = [0, 0], camps = [0, 0], sc = [0, 0], lead = -1, lastFlip = 0, flips = 0, big = [0, 0];
    game.events.forEach(function (e) { var tm = game.champs[e[2]].team;
      if (e[1] === LOSS) lostGems[tm] += e[5]; if (e[1] === DEATH) deaths[tm]++; if (e[1] === CLEAR) camps[tm]++;
      if (e[1] === TRIBUTE) { sc[tm] += e[5]; big[tm] = Math.max(big[tm], e[5]); var now = sc[0] === sc[1] ? lead : sc[0] > sc[1] ? 0 : 1; if (now !== lead) { if (lead >= 0) flips++; lastFlip = e[0]; lead = now; } } });
    var margin = game.teams[w].gems - game.teams[l].gems, parts = [], n = function (v) { return v.toLocaleString("en-GB"); };
    var lastBank = 0; game.events.forEach(function (e) { if (e[1] === TRIBUTE && game.champs[e[2]].team === w) lastBank = e[5]; });
    var atEnd = lastFlip >= game.rounds - 1, late = lastFlip >= game.rounds * 0.9, score = n(game.teams[w].gems) + " to " + n(game.teams[l].gems);
    if (atEnd) parts.push(T(w) + " were behind until the final turn, then banked " + n(lastBank) + " gems in one tribute to win " + score + "." + (lastBank >= 200 ? " Carrying a big bag to the end is a gamble: one death on the way and it is gone." : " It came down to who banked last."));
    else {
      parts.push(flips === 0 ? T(w) + " led from their first tribute and were never caught, winning " + score + "." : T(w) + " went ahead for good at round " + lastFlip + " of " + game.rounds + (late ? ", close to the end," : "") + " after " + flips + (flips === 1 ? " lead change" : " lead changes") + ", and won " + score + ".");
      var drop = [0, ""], held = 0; game.events.forEach(function (e) { if (e[1] === LOSS && game.champs[e[2]].team === l && e[5] > drop[0]) drop = [e[5], game.champs[e[2]].name]; });
      game.champs.forEach(function (c) { if (c.team === l) held += at(c.bag, 1e9); });
      if (drop[0] >= 300) parts.push("One death decided it: " + drop[1] + " died carrying " + n(drop[0]) + " gems that " + T(l) + " had collected and never banked.");
      else if (held >= 150 && held >= margin) parts.push(T(l) + " finished with " + n(held) + " gems still in their bags, more than the " + n(margin) + "-gem margin. They were out-banked, not out-collected.");
      else if (held >= 300) parts.push(T(l) + " finished with " + n(held) + " gems still in their bags and unbanked.");
      else if (lostGems[l] - lostGems[w] > margin && lostGems[l] >= 60) parts.push("Deaths decided it: " + T(l) + " dropped " + n(lostGems[l]) + " carried gems when champions died, against " + n(lostGems[w]) + " for " + T(w) + ", more than the " + n(margin) + "-gem margin.");
      else if (big[w] >= 200 && big[w] >= margin) parts.push("One trip decided it: a single " + n(big[w]) + "-gem tribute by " + T(w) + " was worth more than the " + n(margin) + "-gem margin.");
      else if (camps[w] >= camps[l] * 1.25 && camps[w] - camps[l] >= 6) parts.push("It was won on farming: " + T(w) + " cleared " + camps[w] + " camps to " + camps[l] + ".");
      else if (deaths[l] - deaths[w] >= 3) parts.push("The fights went one way: " + T(l) + " lost " + deaths[l] + " champions to " + deaths[w] + ".");
      else parts.push("It was close on every count: " + camps[w] + " camps cleared to " + camps[l] + ", and " + deaths[w] + " deaths to " + deaths[l] + ".");
    }
    return parts.join(" ");
  }
  function drawMoments() {
    $("gv-why").innerHTML = "<b>What decided it.</b> " + esc(verdict());
    $("gv-moments").innerHTML = (game.summary ? '<p class="gv-why">' + esc(game.summary) + "</p>" : "") + '<ol class="gv-keys">' + game.moments.map(function (m) {
      return '<li><button type="button" data-round="' + m[0] + '"' + (m[4] ? ' data-end="' + m[4] + '" title="Plays this fight through"' : "") + '><span>R' + m[0] + '</span><i class="dot" style="background:' + TEAM[m[1]] + '"></i>' + esc(m[3]) + "</button></li>"; }).join("") + "</ol>";
  }
  function label(c, txt, x, y, col, size) { c.font = "700 " + size + "px 'IBM Plex Mono', monospace"; c.textAlign = "center"; c.textBaseline = "middle"; c.lineWidth = 3; c.strokeStyle = "rgba(0,0,0,0.8)"; c.strokeText(txt, x, y); c.fillStyle = col; c.fillText(txt, x, y); }

  function drawRace() {
    var cv = $("gv-race"), w = cv.clientWidth || cv.parentNode.clientWidth, h = 130; if (!w) return; var c = fit(cv, w, h), L = 34, B = 16, R = 6, Tp = 8;
    var top = Math.max(1000, game.teams[0].gems, game.teams[1].gems), X = function (r) { return L + (w - L - R) * r / game.rounds; }, Y = function (v) { return h - B - (h - B - Tp) * v / top; }, ink = "#9a969b";
    c.strokeStyle = ink; c.globalAlpha = 0.4; c.lineWidth = 1; c.setLineDash([3, 4]); [500, 1000].forEach(function (v) { c.beginPath(); c.moveTo(L, Y(v)); c.lineTo(w - R, Y(v)); c.stroke(); }); c.setLineDash([]); c.globalAlpha = 1;
    c.fillStyle = ink; c.font = "10px 'IBM Plex Mono', monospace"; c.textAlign = "right"; c.textBaseline = "middle"; c.fillText("1,000", L - 4, Y(1000)); c.fillText("500", L - 4, Y(500)); c.fillText("0", L - 4, Y(0));
    c.textAlign = "left"; c.textBaseline = "top"; c.fillText("R1", L, h - B + 3); c.textAlign = "right"; c.fillText("R" + game.rounds, w - R, h - B + 3);
    game.teams.forEach(function (tm, i) {
      c.strokeStyle = TEAM[i]; c.lineWidth = 2; c.beginPath(); c.moveTo(X(0), Y(0)); var v = 0;
      tm.race.forEach(function (s) { c.lineTo(X(s[0]), Y(v)); v = s[1]; c.lineTo(X(s[0]), Y(v)); }); c.lineTo(X(game.rounds), Y(v)); c.stroke();
      c.setLineDash([3, 3]); c.globalAlpha = 0.65; c.lineWidth = 1.2; c.beginPath(); c.moveTo(X(0), Y(0)); // dashed: banked plus what the team is carrying
      for (var rr = 1, stp = Math.max(1, Math.round(game.rounds / 140)); rr <= game.rounds; rr += stp) { var tv = at(tm.race, rr); for (var q = 0; q < game.champs.length; q++) if (game.champs[q].team === i) tv += at(game.champs[q].bag, rr); c.lineTo(X(rr), Y(Math.min(top, tv))); }
      c.stroke(); c.setLineDash([]); c.globalAlpha = 1; c.lineWidth = 2;
      c.fillStyle = TEAM[i]; c.beginPath(); c.arc(X(round), Y(at(tm.race, now())), 3.5, 0, 6.3); c.fill();
    });
    c.strokeStyle = "#fff"; c.globalAlpha = 0.5; c.beginPath(); c.moveTo(X(round), Tp); c.lineTo(X(round), h - B); c.stroke(); c.globalAlpha = 1;
  }
  function tipAt(r, span) { // the tribute or death nearest this round on the timeline, in words
    if (!game) return ""; var hit = [], best = 1e9;
    game.events.forEach(function (e) { if (e[1] !== TRIBUTE && e[1] !== DEATH) return; var d = Math.abs(e[0] - r); if (d > span) return; if (d < best) { best = d; hit = []; } if (d === best) hit.push(e); });
    if (!hit.length) return ""; var e0 = hit[0], ch = game.champs[e0[2]];
    return (e0[1] === TRIBUTE ? e0[5] + " gems tributed by " + ch.name : ch.name + " dies") + (e0[0] !== r ? ", round " + e0[0] : "") + (hit.length > 1 ? ", and " + (hit.length - 1) + " more" : "");
  }
  function ticks(c, w, h, X) { // on the shared timeline: a tick for every tribute and death, a pin for each key moment
    (game.moments || []).forEach(function (m) { c.fillStyle = "#ffd23f"; c.beginPath(); c.arc(X(m[0]), 3, 3, 0, 6.3); c.fill(); });
    if (sel !== null) game.events.forEach(function (e) { if (e[2] === sel && e[1] !== LOSS && e[1] !== WARD) { c.fillStyle = "#ffd23f"; c.fillRect(X(e[0]) - 1, h - 4, 2, 4); } });
    game.events.forEach(function (e) { if (e[1] !== TRIBUTE && e[1] !== DEATH) return; c.fillStyle = e[1] === DEATH ? "#ff4d4d" : TEAM[game.champs[e[2]].team]; c.globalAlpha = e[1] === DEATH ? 1 : 0.75; c.fillRect(X(e[0]) - 1, e[1] === DEATH ? 2 : 6, 2, e[1] === DEATH ? h - 4 : h - 12); });
  }

  function panels() {
    var tot = [0, 1].map(function (i) { var o = { gems: at(game.teams[i].race, now()), bag: 0, kills: 0, camps: 0 }; game.champs.forEach(function (ch) { if (ch.team === i) o.bag += at(ch.bag, round); }); return o; });
    game.events.forEach(function (e) { if (e[0] > now()) return; var tm = game.champs[e[2]].team; if (e[1] === KILL) tot[tm].kills++; if (e[1] === CLEAR) tot[tm].camps++; });
    var back = {}; game.events.forEach(function (e) { if (e[1] === DEATH && e[0] <= round && round - e[0] < RESPAWN) back[e[2]] = RESPAWN - (round - e[0]); }); // dead champions, and the rounds until each is back
    [0, 1].forEach(function (i) { var tm = game.teams[i];
      $(i ? "gv-tb" : "gv-ta").innerHTML = '<div class="gvx-name">' + esc(tm.name) + (tm.us ? " <em>us</em>" : "") + '</div><div class="gvx-faces">' + game.champs.filter(function (ch) { return ch.team === i; }).map(function (ch) {
        var k = PORT[ch.name], bag = at(ch.bag, round); var ci = game.champs.indexOf(ch); return '<div class="gvx-face"><span role="button" tabindex="0" data-ch="' + ci + '" class="' + (ci === sel ? "on " : "") + (back[ci] ? "dead" : "") + '" title="' + esc(ch.name) + (back[ci] ? ": dead, back in " + back[ci] + (back[ci] === 1 ? " round" : " rounds") : ": carrying " + bag) + '">' + (k ? window.NovaFace.img(k, esc(ch.name)) : "") + (back[ci] ? "<u>" + back[ci] + "</u>" : bag ? "<b>" + bag + "</b>" : "") + "</span>" + (game.track ? '<s class="gvx-hp"><i style="width:' + ((trk(ci, round) || [])[4] ? trk(ci, round)[3] : 0) + '%"></i></s>' : "") +
          '<i class="gvx-fi"><button type="button" data-eye="' + ci + '" aria-pressed="' + (vis === ci) + '" aria-label="See the board as ' + esc(ch.name) + ' sees it" title="See the board as ' + esc(ch.name) + ' sees it">' + EYE + '</button><button type="button" data-camf="' + ci + '" aria-pressed="' + (follow === ci) + '" aria-label="Follow ' + esc(ch.name) + ' with the camera" title="Follow ' + esc(ch.name) + ' with the camera">' + CAMI + "</button></i></div>"; }).join("") + "</div>"; });
    var a = tot[0].gems, b2 = tot[1].gems; $("gv-score").innerHTML = '<b class="a">' + a.toLocaleString("en-GB") + '</b><div class="gvx-prog"><i class="a" style="width:' + Math.min(50, a / 20) + '%"></i><i class="b" style="width:' + Math.min(50, b2 / 20) + '%"></i></div><b class="b">' + b2.toLocaleString("en-GB") + "</b>";
    $("gv-stats").innerHTML = [["Gems tributed", "gems"], ["Gems being carried", "bag"], ["Camps cleared", "camps"], ["Kills", "kills"]].map(function (r) { return '<div class="gvx-row"><b class="a">' + tot[0][r[1]].toLocaleString("en-GB") + "</b><span>" + r[0] + '</span><b class="b">' + tot[1][r[1]].toLocaleString("en-GB") + "</b></div>"; }).join("");
    var sofar = game.champs.map(function () { return { trib: 0, kills: 0, deaths: 0, camps: 0 }; });
    game.events.forEach(function (e) { if (e[0] > now()) return; var s = sofar[e[2]]; if (e[1] === TRIBUTE) s.trib += e[5]; else if (e[1] === KILL) s.kills++; else if (e[1] === DEATH) s.deaths++; else if (e[1] === CLEAR) s.camps++; });
    $("gv-champs").innerHTML = '<div class="tblwrap"><table><thead><tr><th>Champion</th><th>Carrying</th><th>Tributed</th><th>Camps</th><th>Kills</th><th>Deaths</th></tr></thead><tbody>' + game.champs.map(function (ch, ci) {
      var s = sofar[ci]; return '<tr data-ch="' + ci + '"' + (ci === sel ? ' class="on"' : "") + '><td><i class="dot" style="background:' + TEAM[ch.team] + '"></i>' + esc(ch.name) + (back[ci] ? ' <small>back in ' + back[ci] + "</small>" : "") + '</td><td class="n">' + at(ch.bag, round) + '</td><td class="n">' + s.trib + '</td><td class="n">' + s.camps + '</td><td class="n">' + s.kills + '</td><td class="n">' + s.deaths + "</td></tr>";
    }).join("") + "</tbody></table></div>";
    var feed = [], used = {}; // the last few deaths, with who did it and what the bag was worth
    for (var fi = game.events.length - 1; fi >= 0 && feed.length < 3; fi--) { var fe = game.events[fi]; if (fe[1] !== DEATH || fe[0] > now() || round - fe[0] > 30) continue;
      var vic = game.champs[fe[2]], killer = null, lost = 0;
      game.events.forEach(function (k, ki) { if (k[0] !== fe[0]) return; if (k[1] === KILL && !killer && !used[ki] && game.champs[k[2]].team !== vic.team) { killer = game.champs[k[2]]; used[ki] = 1; } if (k[1] === LOSS && k[2] === fe[2]) lost = k[5]; });
      feed.push('<li style="opacity:' + (1 - (round - fe[0]) / 40).toFixed(2) + ";border-color:" + TEAM[killer ? killer.team : 1 - vic.team] + '">' + (killer ? "<b>" + esc(killer.name) + "</b> killed " : "") + "<b>" + esc(vic.name) + "</b>" + (killer ? "" : " died") + (lost ? (killer ? " and took " : ", losing ") + lost + " gems" : "") + "</li>"); }
    if ($("gv-feed")) $("gv-feed").innerHTML = feed.join("");
    var rows = []; for (var i = game.events.length - 1; i >= 0 && rows.length < 40; i--) {
      var e = game.events[i]; if (e[0] > now() || (e[1] !== TRIBUTE && e[1] !== DEATH)) continue; var ch = game.champs[e[2]], tn = game.teams[ch.team].us ? "BattleCats" : game.teams[ch.team].name;
      rows.push('<li data-round="' + e[0] + '"' + (e[2] === sel ? ' class="on"' : "") + '><i class="dot" style="background:' + TEAM[ch.team] + '"></i><div>' + (e[1] === TRIBUTE ? e[5] + " gems tributed by " + esc(ch.name) + " · " + tn : esc(ch.name) + " (" + tn + ") dies") + "<small>Round " + e[0] + "</small></div></li>");
    }
    $("gv-log").innerHTML = rows.join("") || "<li><div>Nothing yet.</div></li>";
    inspector();
  }
  function doing(ci) { // a living champion's state in words: its health and what holds it
    var a = game.track ? trk(ci, round) : null; if (!a || !a[4]) return "Alive";
    return "Health " + a[3] + "%" + (a[7] ? " &middot; stunned" : a[5] === 2 ? " &middot; tributing gems" : a[5] === 1 && a[6] ? " &middot; recalling" : a[5] === 4 ? " &middot; teleporting" : game.track.caps && capturing(round)[ci] !== undefined ? " &middot; capturing a camp" : ""); }
  function campNow(x, y) { // a camp's health now, or when it is back, as the start of a sentence
    var id = campOn(x, y), h, ds, n; if (id < 0) return ""; h = campHp(id, round); if (h > 0) return "Health " + h.toLocaleString("en-GB") + " of " + game.track.camps[id][2].toLocaleString("en-GB") + " &middot; ";
    ds = deadState(id, round); if (!ds) return "Dead &middot; "; n = ds.back - round;
    return (ds.pie === undefined ? "Dead. Its " + (ds.gems && ds.gold ? "gems and gold are" : ds.gems ? "gems are" : "gold is") + " there to capture" : "Captured. Back in " + n + (n === 1 ? " round" : " rounds")) + " &middot; "; }
  // The side card for whatever is selected: a champion (click its token or portrait) or a camp (click its tile).
  function inspector() {
    var el = $("gv-insp"); if (!el) return;
    if (sel !== null) {
      var ch = game.champs[sel], tm = game.teams[ch.team], s = { trib: 0, kills: 0, deaths: 0, camps: 0, lost: 0 }, lastDeath = -1e9, last = null;
      game.events.forEach(function (e) { if (e[2] !== sel || e[0] > now()) return;
        if (e[1] === TRIBUTE) s.trib += e[5]; if (e[1] === KILL) s.kills++; if (e[1] === CLEAR) s.camps++; if (e[1] === LOSS) s.lost += e[5];
        if (e[1] === DEATH) { s.deaths++; lastDeath = e[0]; } if (e[1] !== LOSS) last = e; });
      var dead = round - lastDeath < RESPAWN, WHAT = ["cleared a camp", "tributed gems", "killed a champion", "died", "", "placed a ward"], k = PORT[ch.name];
      el.innerHTML = '<div class="gvi"><div class="gvi-head">' + (k ? '<span class="gvi-face">' + window.NovaFace.img(k, "") + "</span>" : "") + "<div><b>" + esc(ch.name) + "</b><small>" + esc(tm.us ? "BattleCats" : tm.name) + "</small></div>" +
        '<button type="button" data-ev="x" aria-label="Close">&times;</button></div>' +
        '<p class="gvi-st ' + (dead ? "dead" : "") + '">' + (dead ? "Dead. Back in " + (RESPAWN - (round - lastDeath)) + (RESPAWN - (round - lastDeath) === 1 ? " round" : " rounds") : doing(sel)) + (last ? " &middot; last " + WHAT[last[1]] + " in round " + last[0] + (round > last[0] ? ", " + (round - last[0]) + (round - last[0] === 1 ? " round ago" : " rounds ago") : "") : " &middot; nothing recorded yet") + "</p>" +
        '<dl class="gvi-grid">' + [["Carrying", at(ch.bag, round)], ["Tributed", s.trib], ["Lost on death", s.lost], ["Camps", s.camps], ["Kills", s.kills], ["Deaths", s.deaths]].map(function (r) { return "<div><dd>" + r[1].toLocaleString("en-GB") + "</dd><dt>" + r[0] + "</dt></div>"; }).join("") + "</dl>" +
        '<div class="gvi-jump"><button type="button" data-ev="-1">&lsaquo; Its last action</button><button type="button" data-ev="1">Its next action &rsaquo;</button></div>' +
        (game.track ? '<p class="gvi-key"><i></i>Its path over the last 24 rounds</p>' : "") + "</div>";
    } else if (camp) {
      var ch2 = (map.rows[camp[1]] || "")[camp[0]], cl = game.events.filter(function (e) { return e[1] === CLEAR && e[3] === camp[0] && e[4] === camp[1] && e[0] <= now(); });
      el.innerHTML = '<div class="gvi"><div class="gvi-head"><div><b>' + (CAMP[ch2] || "Camp") + "</b><small>tile " + camp[0] + ", " + camp[1] + '</small></div><button type="button" data-ev="x" aria-label="Close">&times;</button></div>' +
        '<p class="gvi-st">' + campNow(camp[0], camp[1]) + (cl.length ? "Cleared " + cl.length + (cl.length === 1 ? " time" : " times") + " so far" : "Not cleared yet") + "</p>" +
        '<ol class="gvi-list">' + cl.slice(-5).reverse().map(function (e) { var c2 = game.champs[e[2]]; return '<li data-round="' + e[0] + '"><i class="dot" style="background:' + TEAM[c2.team] + '"></i>Round ' + e[0] + ": " + esc(c2.name) + "</li>"; }).join("") + "</ol></div>";
    } else el.innerHTML = '<p class="gvi-none">Click a champion or a camp on the map to inspect it.</p>';
  }
  function champEvent(dir) { var best = null; game.events.forEach(function (e) { if (e[2] !== sel || e[1] === LOSS) return; if (dir > 0 ? e[0] > round && (best === null || e[0] < best) : e[0] < round && (best === null || e[0] > best)) best = e[0]; }); return best; }
  function pick(ev) { return view ? view.pick(ev) : null; } // what is under the pointer: a champion first, else the nearest tile
  function tools() {
    $("gv-tools").querySelectorAll("[data-layer]").forEach(function (b) { b.setAttribute("aria-pressed", !!layers[b.dataset.layer]); });
    $("gv-tools").querySelector('[data-zoom="0"]').textContent = Math.round((cam ? cam.zoom() : 1) * 100) + "%";
    var vb = $("gv-vis"); if (vb) { vb.hidden = vis === null; if (vis !== null) vb.textContent = "Seeing as " + game.champs[vis].name + ": 8 tiles around it and 6 around its ward"; }
  }
  function now() { return round >= game.rounds ? 1e9 : round; } // at the end, include what landed on the final turn
  function draw() { if (!game || !map || !$("games").classList.contains("active")) return; if (player) player.redraw(); drawBoard(); drawRace(); panels(); overlay(); }

  function moment(dir) { return function (r) { var best = null; (game.moments || []).forEach(function (m) { var t = Math.min(game.rounds, m[0]); if (dir > 0 ? t > r && (best === null || t < best) : t < r && (best === null || t > best)) best = t; }); return best; }; }

  function list(sel) { // three games a series, grouped under the series they came from
    var groups = [], by = {};
    index.forEach(function (g) { var k = g.series || "Games"; if (!by[k]) { by[k] = { name: k, score: g.seriesScore, games: [] }; groups.push(by[k]); } by[k].games.push(g); });
    $("gv-list").innerHTML = groups.map(function (G) {
      var sc = (G.score || "").split("-"), won = +sc[0] > +sc[1];
      return '<div class="gv-series"><h4>' + esc(G.name) + (G.score ? ' <span class="' + (won ? "win" : "loss") + '">series ' + (won ? "won " : "lost ") + esc(G.score) + "</span>" : "") + '</h4><div class="gv-row">' + G.games.map(function (g) {
        return '<button type="button" class="gv-pick" data-id="' + g.id + '" aria-pressed="' + (g.id === sel) + '">' + (g.tag ? "<em>" + esc(g.tag) + "</em>" : "") + "<span>" + esc(g.map.replace(/^\d+/, "").replace(/_/g, " ")) + '</span><small><b class="' + g.result + '">' + (g.result === "win" ? "Win" : "Loss") + "</b> " + g.score[0].toLocaleString("en-GB") + " to " + g.score[1].toLocaleString("en-GB") + " · " + g.rounds.toLocaleString("en-GB") + " rounds</small></button>";
      }).join("") + "</div></div>";
    }).join("");
  }
  function open(id) {
    player.pause(); list(id); sel = null; camp = null; vis = null; follow = null; if (cam) cam.reset(true);
    json("data/games/" + id + ".json").then(function (g) { return json(g.mapfile || "data/pool/" + g.map.replace(/_/g, "-") + ".json").then(function (m) { if (g.teams[1].us && !g.flipped) { g.teams.reverse(); g.champs.forEach(function (c) { c.team = 1 - c.team; }); if (g.track && g.track.caps) g.track.caps.forEach(function (q) { q[2] = 1 - q[2]; }); g.flipped = true; } // us on the left in blue, whichever seat we had
      return window.NovaMaps.picture(m).then(function (p) { game = g; map = m; pic = p; prepTrack(); view.set(p, m.w, m.h); if (!g.fixedRounds) { g.events.forEach(function (e) { if (e[0] > g.rounds) g.rounds = e[0]; }); g.fixedRounds = true; } // the summary counts completed rounds; the last tribute lands in the round after
        game.moments = moments(); drawMoments(); }); }); }).then(function () {
      $("gv-link").href = "https://2026a.battlecode.co.uk/game/visualiser/" + game.id; player.load(game.rounds, 1); // a game opens at its first round; the key moments above the board jump into it
    }).catch(function () { $("gv-log").hidden = false; $("gv-log").innerHTML = "<li><div>This game could not be loaded.</div></li>"; });
  }

  function start() {
    if (!$("gv-list")) return;
    json("data/games.json").then(function (d) {
      index = d.games || []; if (!index.length) { $("replays").hidden = true; return; }
      $("gv-list").addEventListener("click", function (e) { var b = e.target.closest("[data-id]"); if (b) open(b.dataset.id); });
      player = window.NovaPlayer.mount($("gv-bar"), { host: $("gv"), min: 1, onRound: function (r) { round = r; draw(); }, onFrame: function () { if (game && game.track) drawBoard(); }, decorate: function (c, w, h, X) { if (game) ticks(c, w, h, X); }, tip: tipAt, jumps: { label: "moment", prev: moment(-1), next: moment(1) } });
      $("gv-moments").addEventListener("click", function (e) { var b = e.target.closest("[data-round]"); if (!b) return; if (b.dataset.end) player.playTo(Math.max(1, +b.dataset.round - 3), +b.dataset.end + 3); else player.seek(+b.dataset.round); $("gv").scrollIntoView({ block: "nearest", behavior: "smooth" }); });
      $("gv").addEventListener("click", function (e) { // the eye and the camera under each portrait
        var ey = e.target.closest("[data-eye]"), cf = e.target.closest("[data-camf]"), ct = e.target.closest("[data-ctl]");
        if (ey) { vis = vis === +ey.dataset.eye ? null : +ey.dataset.eye; tools(); draw(); }
        else if (cf) { var ci = +cf.dataset.camf; if (follow === ci) { follow = null; if (cam.zoom() <= 1.01) cam.reset(true); } else { follow = ci; sel = ci; camp = null; } tools(); draw(); } // the camera goes after this champion at whatever zoom the board is at; pressed again it lets go, and a board that was not zoomed goes back to its place
        else if (ct) { var off = $("gv").classList.toggle("noctl"); ct.setAttribute("aria-pressed", !off); }
      });
      $("gv-race").addEventListener("click", function (e) { var b = this.getBoundingClientRect(), L = 34, R = 6; player.seek(Math.round((e.clientX - b.left - L) / Math.max(1, b.width - L - R) * game.rounds)); }); // click the chart to go to that round
      $("gv-champs").addEventListener("click", function (e) { var r = e.target.closest("[data-ch]"); if (r) { sel = sel === +r.dataset.ch ? null : +r.dataset.ch; camp = null; draw(); } });
      $("gv").addEventListener("keydown", function (e) { if (/INPUT|SELECT/.test(e.target.tagName)) return;
        if (e.key === "o" || e.key === "O") { var d = document.querySelector(".gv-more"); if (d) d.open = !d.open; }
        else if (e.key === "+" || e.key === "=") cam.step(1); else if (e.key === "-" || e.key === "_") cam.step(-1); else if (e.key === "0") cam.reset();
      });
      var cv = $("gv-map"), tip = $("gv-tip");
      $("gv").addEventListener("click", function (e) {
        var f = e.target.closest("[data-ch]"), ev = e.target.closest("[data-ev]"), li = e.target.closest("[data-round]"), z = e.target.closest("[data-zoom]"), ly = e.target.closest("[data-layer]"), fs = e.target.closest("[data-full]");
        if (f) { sel = sel === +f.dataset.ch ? null : +f.dataset.ch; camp = null; draw(); }
        else if (ev) { if (ev.dataset.ev === "x") { sel = null; camp = null; draw(); } else { var r = champEvent(+ev.dataset.ev); if (r !== null) player.seek(r); } }
        else if (li && !li.closest("#gv-moments")) player.seek(+li.dataset.round);
        else if (z) { if (+z.dataset.zoom) cam.step(+z.dataset.zoom); else cam.reset(); tools(); }
        else if (ly) { layers[ly.dataset.layer] = !layers[ly.dataset.layer]; tools(); draw(); }
        else if (fs) { if (document.fullscreenElement) document.exitFullscreen(); else if ($("gv").requestFullscreen) $("gv").requestFullscreen(); }
      });
      $("gv").addEventListener("keydown", function (e) { var f = e.target.closest && e.target.closest("[data-ch]"); if (f && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); e.stopPropagation(); f.click(); } }, true);
      document.addEventListener("fullscreenchange", function () { setTimeout(function () { player.redraw(); draw(); }, 60); });
      view = window.NovaPlayer.board(cv, { max: 6, height: function () { return document.fullscreenElement ? Math.max(260, window.innerHeight - 250) : Math.max(260, Math.min(620, window.innerHeight - 300)); }, onHover: drawBoard, onChange: function () { $("gv-wheel").hidden = true; tools(); draw(); }, onArm: function (on) { if (on) $("gv-wheel").hidden = true; },
        onTap: function (p) { // a click that was not a drag: select what is under it
          if (p && p.ch !== undefined) { sel = sel === p.ch ? null : p.ch; camp = null; } else if (p && /[weLMgd]/.test((map.rows[p.tile[1]] || "")[p.tile[0]] || "")) { camp = [p.tile[0], p.tile[1]]; sel = null; } else { camp = null; }
          draw(); } }); cam = view.cam;
      cv.addEventListener("pointermove", function (e) {
        if (cam.dragging()) { tip.hidden = true; return; }
        var p = pick(e), b = cv.getBoundingClientRect(), txt = "";
        var wd = null; if (!(p && p.ch !== undefined)) wards.forEach(function (w) { if (Math.hypot(w[0] - (e.clientX - b.left), w[1] - (e.clientY - b.top)) <= w[2]) wd = w; });
        if (wd) txt = game.champs[wd[3]].name + "'s ward, placed in round " + wd[4] + ". It sees 6 tiles around it and stays until " + game.champs[wd[3]].name + " places another.";
        else if (p && p.ch !== undefined) { var ch = game.champs[p.ch]; txt = ch.name + " \u00b7 carrying " + at(ch.bag, round); }
        else if (p) { var t = (map.rows[p.tile[1]] || "")[p.tile[0]]; txt = (CAMP[t] ? CAMP[t] + " \u00b7 " : "") + "tile " + p.tile[0] + ", " + p.tile[1]; }
        cv.style.cursor = p && (p.ch !== undefined || CAMP[(map.rows[p.tile[1]] || "")[p.tile[0]]]) ? "pointer" : cam.zoom() > 1 ? "grab" : "default";
        $("gv-xy").textContent = p && p.tile ? "x: " + p.tile[0] + ", y: " + p.tile[1] : "x: \u2014, y: \u2014"; // the hovered tile, top right, as in the visualiser
        tip.hidden = !txt; if (txt) { tip.textContent = txt; tip.style.left = Math.min(b.width - 150, e.clientX - b.left + 14) + "px"; tip.style.top = (e.clientY - b.top + 14) + "px"; }
      });
      cv.addEventListener("pointerleave", function () { tip.hidden = true; $("gv-xy").textContent = "x: \u2014, y: \u2014"; });
      tools(); window.NovaArt.ready(draw); // draw again once the sprite sheet is in
      window.addEventListener("resize", function () { player.redraw(); draw(); }); window.addEventListener("hashchange", function () { setTimeout(draw, 0); }); document.addEventListener("nova:theme", draw);
      open(index[0].id);
    }).catch(function () { $("replays").hidden = true; });
  }
  window.NovaGames = { start: start };
})();
