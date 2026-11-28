// Game viewer on the Results tab: replays a real ladder game from its match summary. The summary lists every event
// with its round and tile, plus per-round totals, but no per-round positions, so champions are shown where they
// last did something rather than walking.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var TEAM = ["#58b0ff", "#ff6b5a"], ICON = { w: "wolf", e: "elk", L: "golem", M: "monolith", g: "gem", d: "gold", A: "altar" };
  var index = null, game = null, map = null, pic = null, round = 0, playing = false, last = 0, icons = {}, cache = {};
  var CLEAR = 0, TRIBUTE = 1, KILL = 2, DEATH = 3, LOSS = 4, WARD = 5, FADE = 30;

  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;"); }
  function at(steps, r) { var v = 0; for (var i = 0; i < steps.length && steps[i][0] <= r; i++) v = steps[i][1]; return v; } // a stepped line read at a round
  function json(url) { return cache[url] || (cache[url] = fetch(url).then(function (r) { if (!r.ok) throw new Error(url + " " + r.status); return r.json(); })); }
  function icon(name) { if (!icons[name]) { icons[name] = new Image(); icons[name].onload = draw; icons[name].src = "img/icons/" + name + ".png"; } return icons[name]; }

  var PORT = { "Ryth": "ryth", "Vesper Vale": "vesper", "Vendetta": "vendetta", "Cassi": "cassi", "Issac": "cassi", "Cassi & Issac": "cassi", "Stellar": "stellar", "Prism": "prism", "Marcella": "marcella", "Willow": "willow", "Ren": "ren", "Varg": "varg", "Tavi": "tavi", "Heart of Ruin": "heart" };
  var faces = {}, speed = 8; // rounds a second at 1x: slow enough to follow a fight
  function face(name) { var k = PORT[name]; if (!k) return null; if (!faces[k]) { faces[k] = new Image(); faces[k].onload = draw; faces[k].src = "img/" + k + ".webp"; } return faces[k]; }
  function fit(cv, w, h) { // size a canvas to its box at the screen's pixel density
    var dpr = Math.min(2, window.devicePixelRatio || 1); cv.style.height = h + "px";
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    var c = cv.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h); return c;
  }
  function disc(c, im, x, y, r, ring, alpha) { // a round token: a picture in a coloured ring, as the visualiser draws them
    c.globalAlpha = alpha; c.fillStyle = "#1c1c20"; c.beginPath(); c.arc(x, y, r, 0, 6.3); c.fill();
    if (im && im.complete && im.naturalWidth) { c.save(); c.beginPath(); c.arc(x, y, r * 0.86, 0, 6.3); c.clip(); var s = Math.min(im.naturalWidth, im.naturalHeight), k = im.naturalWidth > im.naturalHeight * 1.2 ? 0.62 : 1; // portraits are wide: take the middle
      c.drawImage(im, (im.naturalWidth - s * k) / 2, (im.naturalHeight - s * k) * 0.3, s * k, s * k, x - r, y - r, r * 2, r * 2); c.restore(); }
    c.strokeStyle = ring; c.lineWidth = Math.max(1.5, r * 0.2); c.beginPath(); c.arc(x, y, r * 0.92, 0, 6.3); c.stroke(); c.globalAlpha = 1;
  }

  function drawBoard() {
    var cv = $("gv-map"), box = cv.parentNode.clientWidth; if (!box || !map || !pic) return;
    var src = pic.canvas, k = Math.min((box - 16) / src.width, Math.max(260, Math.min(540, window.innerHeight - 300)) / src.height), W = src.width * k, H = src.height * k, c = fit(cv, box, H + 8), ox = (box - W) / 2, oy = 4;
    c.imageSmoothingQuality = "high"; c.drawImage(src, ox, oy, W, H);
    var at = function (x, y) { var p = pic.tile(x, y); return [ox + p[0] * k, oy + p[1] * k, pic.size * k * p[2]]; }; // screen x, y and tile size there
    var cleared = {}; // camp tiles cleared a short while ago, and by which team
    game.events.forEach(function (e) { if (e[1] === CLEAR && e[0] <= round && round - e[0] < FADE * 1.5) cleared[e[4] * map.w + e[3]] = [game.champs[e[2]].team, 1 - (round - e[0]) / (FADE * 1.5)]; });
    Object.keys(cleared).forEach(function (key) { var x = key % map.w, y = (key - x) / map.w, p = at(x, y), r = Math.max(5, p[2] * 0.9), h = cleared[key];
      c.globalAlpha = 0.6 * h[1]; c.fillStyle = "#101014"; c.beginPath(); c.arc(p[0], p[1] - p[2] * 0.2, r, 0, 6.3); c.fill();
      c.globalAlpha = h[1]; c.strokeStyle = TEAM[h[0]]; c.lineWidth = Math.max(2, r * 0.3); c.stroke(); c.globalAlpha = 1; });
    var seen = {}; // each champion's latest event so far
    game.events.forEach(function (e) {
      if (e[0] > round) return; var age = round - e[0], tm = game.champs[e[2]].team;
      if (e[1] !== LOSS) seen[e[2]] = e;
      if (e[1] === WARD && age < 100) { var w = at(e[3], e[4]); c.fillStyle = TEAM[tm]; c.globalAlpha = 0.5 * (1 - age / 100); c.beginPath(); c.arc(w[0], w[1], Math.max(2, w[2] * 0.3), 0, 6.3); c.fill(); c.globalAlpha = 1; }
      if (age < FADE && e[1] === TRIBUTE) { var p = at(e[3], e[4]); c.globalAlpha = 1 - age / FADE; label(c, "+" + e[5], p[0], p[1] - p[2] * 2 - age * 0.3, TEAM[tm], 15); c.globalAlpha = 1; }
    });
    Object.keys(seen).forEach(function (id) { // where each champion last did something; a death greys it out with a cross
      var e = seen[id], age = round - e[0]; if (age > 45) return; var ch = game.champs[id], p = at(e[3], e[4]), r = Math.max(11, p[2] * 1.3), dead = e[1] === DEATH, cy = p[1] - p[2] * 0.3;
      disc(c, face(ch.name), p[0], cy, r, dead ? "#888" : TEAM[ch.team], (1 - age / 60) * (dead ? 0.75 : 1));
      if (dead) { c.strokeStyle = "#ff5a4a"; c.lineWidth = 2.5; c.beginPath(); c.moveTo(p[0] - r * 0.6, cy - r * 0.6); c.lineTo(p[0] + r * 0.6, cy + r * 0.6); c.moveTo(p[0] + r * 0.6, cy - r * 0.6); c.lineTo(p[0] - r * 0.6, cy + r * 0.6); c.stroke(); }
    });
  }
  // Key moments worked out from the events: big tributes, kills that took a bag, lead changes, and the finish.
  function moments() {
    var out = [], lead = -1, sc = [0, 0], T = function (i) { return game.teams[i].us ? "BattleCats" : game.teams[i].name; };
    var loss = {}; game.events.forEach(function (e) { if (e[1] === LOSS) loss[e[0] + ":" + e[2]] = e[5]; });
    game.events.forEach(function (e) {
      var ch = game.champs[e[2]], tm = ch.team;
      if (e[1] === TRIBUTE) { sc[tm] += e[5]; var now = sc[0] === sc[1] ? lead : sc[0] > sc[1] ? 0 : 1;
        if (now !== lead && lead >= 0) out.push([e[0], tm, "lead", T(tm) + " take the lead, " + sc[tm] + " to " + sc[1 - tm]]); else if (e[5] >= 150) out.push([e[0], tm, "bank", ch.name + " banks " + e[5] + " gems for " + T(tm)]);
        lead = now; }
      if (e[1] === DEATH) { var lost = loss[e[0] + ":" + e[2]] || 0; if (lost >= 40) out.push([e[0], 1 - tm, "kill", ch.name + " (" + T(tm) + ") dies carrying " + lost + " gems"]); }
    });
    var deaths = game.events.filter(function (e) { return e[1] === DEATH; }), i = 0; // fights: two or more deaths close together
    while (i < deaths.length) { var j = i; while (j + 1 < deaths.length && deaths[j + 1][0] - deaths[j][0] <= 25) j++;
      if (j > i) { var lost = [0, 0]; for (var q = i; q <= j; q++) lost[game.champs[deaths[q][2]].team]++; var win = lost[0] === lost[1] ? -1 : lost[0] < lost[1] ? 0 : 1;
        out.push([deaths[i][0], win < 0 ? 0 : win, "fight", "Fight, " + (deaths[i][0] === deaths[j][0] ? "round " + deaths[i][0] : "rounds " + deaths[i][0] + " to " + deaths[j][0]) + ": " + T(0) + " lose " + lost[0] + ", " + T(1) + " lose " + lost[1]]); }
      i = j + 1; }
    var w = game.teams[0].result === "win" ? 0 : 1, n0 = out.length, late; out = out.filter(function (m) { return !(m[2] === "lead" && m[0] >= game.rounds - 1); }); late = out.length < n0;
    out.push([game.rounds, w, "end", T(w) + " win " + game.teams[w].gems.toLocaleString() + " to " + game.teams[1 - w].gems.toLocaleString() + (late ? ", overtaking with the final tribute" : "")]);
    (game.highlights || []).forEach(function (h) { out.push([h.round, h.team === "B" ? 1 : 0, "note", h.text]); }); // extra moments read from the official visualiser, when the game file has them
    out.sort(function (a, b) { return a[0] - b[0]; });
    var rank = { end: 0, lead: 1, fight: 2, kill: 3, note: 3, bank: 4 }; // when there are too many, the less decisive kinds go first
    if (out.length > 12) out = out.slice().sort(function (a, b) { return rank[a[2]] - rank[b[2]] || a[0] - b[0]; }).slice(0, 12).sort(function (a, b) { return a[0] - b[0]; });
    return out;
  }
  // One or two plain sentences on what decided the game, worked out from the events.
  function verdict() {
    var T = function (i) { return game.teams[i].us ? "BattleCats" : game.teams[i].name; }, w = game.teams[0].result === "win" ? 0 : 1, l = 1 - w;
    var lostGems = [0, 0], deaths = [0, 0], camps = [0, 0], sc = [0, 0], lead = -1, lastFlip = 0, flips = 0, big = [0, 0];
    game.events.forEach(function (e) { var tm = game.champs[e[2]].team;
      if (e[1] === LOSS) lostGems[tm] += e[5]; if (e[1] === DEATH) deaths[tm]++; if (e[1] === CLEAR) camps[tm]++;
      if (e[1] === TRIBUTE) { sc[tm] += e[5]; big[tm] = Math.max(big[tm], e[5]); var now = sc[0] === sc[1] ? lead : sc[0] > sc[1] ? 0 : 1; if (now !== lead) { if (lead >= 0) flips++; lastFlip = e[0]; lead = now; } } });
    var margin = game.teams[w].gems - game.teams[l].gems, parts = [], n = function (v) { return v.toLocaleString(); };
    var lastBank = 0; game.events.forEach(function (e) { if (e[1] === TRIBUTE && game.champs[e[2]].team === w) lastBank = e[5]; });
    var atEnd = lastFlip >= game.rounds - 1, late = lastFlip >= game.rounds * 0.9, score = n(game.teams[w].gems) + " to " + n(game.teams[l].gems);
    if (atEnd) parts.push(T(w) + " were behind until the final turn, then banked " + n(lastBank) + " gems in one tribute to win " + score + "." + (lastBank >= 200 ? " Carrying a big bag to the end is a gamble: one death on the way and it is gone." : " It came down to who banked last."));
    else {
      parts.push(flips === 0 ? T(w) + " led from their first tribute and were never caught, winning " + score + "." : T(w) + " went ahead for good at round " + lastFlip + " of " + game.rounds + (late ? ", close to the end," : "") + " after " + flips + (flips === 1 ? " lead change" : " lead changes") + ", and won " + score + ".");
      if (lostGems[l] - lostGems[w] > margin && lostGems[l] >= 60) parts.push("Deaths decided it: " + T(l) + " dropped " + n(lostGems[l]) + " carried gems when champions died, against " + n(lostGems[w]) + " for " + T(w) + ", more than the " + n(margin) + "-gem margin.");
      else if (big[w] >= 200 && big[w] >= margin) parts.push("One trip decided it: a single " + n(big[w]) + "-gem tribute by " + T(w) + " was worth more than the " + n(margin) + "-gem margin.");
      else if (camps[w] >= camps[l] * 1.25 && camps[w] - camps[l] >= 6) parts.push("It was won on farming: " + T(w) + " cleared " + camps[w] + " camps to " + camps[l] + ".");
      else if (deaths[l] - deaths[w] >= 3) parts.push("The fights went one way: " + T(l) + " lost " + deaths[l] + " champions to " + deaths[w] + ".");
      else parts.push("Nothing separated the teams but pace: " + camps[w] + " camps cleared to " + camps[l] + " and " + deaths[w] + " deaths to " + deaths[l] + ".");
    }
    return parts.join(" ");
  }
  function drawMoments() {
    $("gv-why").innerHTML = "<b>What decided it.</b> " + esc(verdict());
    $("gv-moments").innerHTML = (game.summary ? '<p class="gv-why">' + esc(game.summary) + "</p>" : "") + '<ol class="gv-keys">' + game.moments.map(function (m) {
      return '<li><button type="button" data-round="' + m[0] + '"><span>R' + m[0] + '</span><i class="dot" style="background:' + TEAM[m[1]] + '"></i>' + esc(m[3]) + "</button></li>"; }).join("") + "</ol>";
  }
  function label(c, txt, x, y, col, size) { c.font = "700 " + size + "px 'IBM Plex Mono', monospace"; c.textAlign = "center"; c.textBaseline = "middle"; c.lineWidth = 3; c.strokeStyle = "rgba(0,0,0,0.8)"; c.strokeText(txt, x, y); c.fillStyle = col; c.fillText(txt, x, y); }

  function drawRace() {
    var cv = $("gv-race"), w = cv.parentNode.clientWidth, h = 130; if (!w) return; var c = fit(cv, w, h), L = 34, B = 16, R = 6, Tp = 8;
    var top = Math.max(1000, game.teams[0].gems, game.teams[1].gems), X = function (r) { return L + (w - L - R) * r / game.rounds; }, Y = function (v) { return h - B - (h - B - Tp) * v / top; }, ink = "#9a969b";
    c.strokeStyle = ink; c.globalAlpha = 0.4; c.lineWidth = 1; c.setLineDash([3, 4]); [500, 1000].forEach(function (v) { c.beginPath(); c.moveTo(L, Y(v)); c.lineTo(w - R, Y(v)); c.stroke(); }); c.setLineDash([]); c.globalAlpha = 1;
    c.fillStyle = ink; c.font = "10px 'IBM Plex Mono', monospace"; c.textAlign = "right"; c.textBaseline = "middle"; c.fillText("1K", L - 4, Y(1000)); c.fillText("500", L - 4, Y(500)); c.fillText("0", L - 4, Y(0));
    c.textAlign = "left"; c.textBaseline = "top"; c.fillText("R1", L, h - B + 3); c.textAlign = "right"; c.fillText("R" + game.rounds, w - R, h - B + 3);
    game.teams.forEach(function (tm, i) {
      c.strokeStyle = TEAM[i]; c.lineWidth = 2; c.beginPath(); c.moveTo(X(0), Y(0)); var v = 0;
      tm.race.forEach(function (s) { c.lineTo(X(s[0]), Y(v)); v = s[1]; c.lineTo(X(s[0]), Y(v)); }); c.lineTo(X(game.rounds), Y(v)); c.stroke();
      c.fillStyle = TEAM[i]; c.beginPath(); c.arc(X(round), Y(at(tm.race, round)), 3.5, 0, 6.3); c.fill();
    });
    c.strokeStyle = "#fff"; c.globalAlpha = 0.5; c.beginPath(); c.moveTo(X(round), Tp); c.lineTo(X(round), h - B); c.stroke(); c.globalAlpha = 1;
  }
  function drawTicks() { // the timeline: a tick for every tribute and death, as on the visualiser
    var cv = $("gv-ticks"), w = cv.parentNode.clientWidth, h = 22; if (!w) return; var c = fit(cv, w, h), X = function (r) { return 8 + (w - 16) * r / game.rounds; };
    c.fillStyle = "#3a383d"; c.fillRect(8, h / 2 - 1, w - 16, 2); c.fillStyle = "#ff8a75"; c.fillRect(8, h / 2 - 1, X(round) - 8, 2);
    (game.moments || []).forEach(function (m) { c.fillStyle = "#ffd23f"; c.beginPath(); c.moveTo(X(m[0]), 0); c.lineTo(X(m[0]) - 4, -1); c.lineTo(X(m[0]) + 4, -1); c.arc(X(m[0]), 3, 3, 0, 6.3); c.fill(); });
    game.events.forEach(function (e) { if (e[1] !== TRIBUTE && e[1] !== DEATH) return; c.fillStyle = e[1] === DEATH ? "#ff4d4d" : TEAM[game.champs[e[2]].team]; c.globalAlpha = e[1] === DEATH ? 1 : 0.75; c.fillRect(X(e[0]) - 1, e[1] === DEATH ? 2 : 6, 2, e[1] === DEATH ? h - 4 : h - 12); });
    c.globalAlpha = 1; c.fillStyle = "#fff"; c.beginPath(); c.arc(X(round), h / 2, 6, 0, 6.3); c.fill();
  }

  function panels() {
    $("gv-ro").innerHTML = "Round <b>" + round + "</b> / " + game.rounds;
    var tot = [0, 1].map(function (i) { var o = { gems: at(game.teams[i].race, round), bag: 0, kills: 0, camps: 0 }; game.champs.forEach(function (ch) { if (ch.team === i) o.bag += at(ch.bag, round); }); return o; });
    game.events.forEach(function (e) { if (e[0] > round) return; var tm = game.champs[e[2]].team; if (e[1] === KILL) tot[tm].kills++; if (e[1] === CLEAR) tot[tm].camps++; });
    [0, 1].forEach(function (i) { var tm = game.teams[i];
      $(i ? "gv-tb" : "gv-ta").innerHTML = '<div class="gvx-name">' + esc(tm.name) + (tm.us ? " <em>us</em>" : "") + '</div><div class="gvx-faces">' + game.champs.filter(function (ch) { return ch.team === i; }).map(function (ch) {
        var k = PORT[ch.name], bag = at(ch.bag, round); return '<span title="' + esc(ch.name) + ": carrying " + bag + ', tributed ' + ch.tributed + ' in the game">' + (k ? '<img src="img/' + k + '.webp" alt="' + esc(ch.name) + '">' : "") + (bag ? "<b>" + bag + "</b>" : "") + "</span>"; }).join("") + "</div>"; });
    var a = tot[0].gems, b2 = tot[1].gems; $("gv-score").innerHTML = '<b class="a">' + a.toLocaleString() + '</b><div class="gvx-prog"><i class="a" style="width:' + Math.min(50, a / 20) + '%"></i><i class="b" style="width:' + Math.min(50, b2 / 20) + '%"></i></div><b class="b">' + b2.toLocaleString() + "</b>";
    $("gv-stats").innerHTML = [["Gems tributed", "gems"], ["Gems being carried", "bag"], ["Camps cleared", "camps"], ["Kills", "kills"]].map(function (r) { return '<div class="gvx-row"><b class="a">' + tot[0][r[1]].toLocaleString() + "</b><span>" + r[0] + '</span><b class="b">' + tot[1][r[1]].toLocaleString() + "</b></div>"; }).join("");
    $("gv-champs").innerHTML = '<div class="tblwrap"><table><thead><tr><th>Champion</th><th>Carrying now</th><th>Tributed</th><th>Kills</th><th>Deaths</th></tr></thead><tbody>' + game.champs.map(function (ch) {
      return '<tr><td><i class="dot" style="background:' + TEAM[ch.team] + '"></i>' + esc(ch.name) + '</td><td class="n">' + at(ch.bag, round) + '</td><td class="n">' + ch.tributed + '</td><td class="n">' + ch.kills + '</td><td class="n">' + ch.deaths + "</td></tr>";
    }).join("") + "</tbody></table></div>";
    var rows = []; for (var i = game.events.length - 1; i >= 0 && rows.length < 3; i--) {
      var e = game.events[i]; if (e[0] > round || round - e[0] > 90 || (e[1] !== TRIBUTE && e[1] !== DEATH)) continue; var ch = game.champs[e[2]], tn = game.teams[ch.team].us ? "BattleCats" : game.teams[ch.team].name;
      rows.unshift('<li><i class="dot" style="background:' + TEAM[ch.team] + '"></i><div>' + (e[1] === TRIBUTE ? e[5] + " gems banked by " + esc(ch.name) : esc(ch.name) + " killed") + " · " + tn + "<small>Round " + e[0] + "</small></div></li>");
    }
    $("gv-log").innerHTML = rows.join("") || "<li><div>Nothing in the last 90 rounds.</div></li>";
  }
  function draw() { if (!game || !map || !$("games").classList.contains("active")) return; drawBoard(); drawRace(); drawTicks(); panels(); }

  function tick(now) {
    if (!playing) return; var dt = Math.min(100, now - (last || now)); last = now;
    round = Math.min(game.rounds, round + dt / 1000 * speed); $("gv-r").value = Math.floor(round);
    if (round >= game.rounds) setPlaying(false);
    var keep = round; round = Math.floor(round); draw(); round = keep; requestAnimationFrame(tick);
  }
  function setPlaying(on) { playing = on; last = 0; if (!on) round = Math.floor(round); var done = game && round >= game.rounds; $("gv-play").textContent = on ? "❚❚" : "▶"; $("gv-play").setAttribute("aria-label", on ? "Pause" : done ? "Replay" : "Play"); if (on) { if (done) round = 0; requestAnimationFrame(tick); } }

  function list(sel) { // three games a series, grouped under the series they came from
    var groups = [], by = {};
    index.forEach(function (g) { var k = g.series || "Games"; if (!by[k]) { by[k] = { name: k, score: g.seriesScore, games: [] }; groups.push(by[k]); } by[k].games.push(g); });
    $("gv-list").innerHTML = groups.map(function (G) {
      var sc = (G.score || "").split("-"), won = +sc[0] > +sc[1];
      return '<div class="gv-series"><h4>' + esc(G.name) + (G.score ? ' <span class="' + (won ? "win" : "loss") + '">series ' + (won ? "won " : "lost ") + esc(G.score) + "</span>" : "") + '</h4><div class="gv-row">' + G.games.map(function (g) {
        return '<button type="button" class="gv-pick" data-id="' + g.id + '" aria-pressed="' + (g.id === sel) + '">' + (g.tag ? "<em>" + esc(g.tag) + "</em>" : "") + "<span>" + esc(g.map.replace(/^\d+/, "").replace(/_/g, " ")) + '</span><small><b class="' + g.result + '">' + (g.result === "win" ? "Win" : "Loss") + "</b> " + g.score[0].toLocaleString() + " to " + g.score[1].toLocaleString() + " · " + g.rounds + " rounds</small></button>";
      }).join("") + "</div></div>";
    }).join("");
  }
  function open(id) {
    setPlaying(false); list(id);
    json("data/games/" + id + ".json").then(function (g) { return json(g.mapfile || "data/pool/" + g.map.replace(/_/g, "-") + ".json").then(function (m) { if (g.teams[1].us && !g.flipped) { g.teams.reverse(); g.champs.forEach(function (c) { c.team = 1 - c.team; }); g.flipped = true; } // us on the left in blue, whichever seat we had
      return window.NovaMaps.picture(m).then(function (p) { game = g; map = m; pic = p; game.moments = moments(); drawMoments(); }); }); }).then(function () {
      round = 0; $("gv-r").max = game.rounds; $("gv-r").value = 0; $("gv-link").href = "https://2026a.battlecode.co.uk/game/visualiser/" + game.id; setPlaying(false); draw();
    }).catch(function () { $("gv-log").hidden = false; $("gv-log").innerHTML = "<li><div>This game could not be loaded.</div></li>"; });
  }

  function start() {
    if (!$("gv-list")) return;
    json("data/games.json").then(function (d) {
      index = d.games || []; if (!index.length) { $("replays").hidden = true; return; }
      $("gv-list").addEventListener("click", function (e) { var b = e.target.closest("[data-id]"); if (b) open(b.dataset.id); });
      $("gv-play").addEventListener("click", function () { setPlaying(!playing); });
      $("gv-r").addEventListener("input", function () { setPlaying(false); round = +this.value; draw(); });
      $("gv-moments").addEventListener("click", function (e) { var b = e.target.closest("[data-round]"); if (!b) return; setPlaying(false); round = Math.max(0, +b.dataset.round - 1); $("gv-r").value = round; draw(); $("gv").scrollIntoView({ block: "nearest", behavior: "smooth" }); });
      $("gv-restart").addEventListener("click", function () { setPlaying(false); round = 0; $("gv-r").value = 0; draw(); });
      $("gv-speeds").addEventListener("click", function (e) { var b = e.target.closest("[data-speed]"); if (!b) return; speed = +b.dataset.speed; this.querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-pressed", x === b); }); });
      $("gv").addEventListener("keydown", function (e) { if (e.key === " " && e.target.tagName !== "BUTTON") { e.preventDefault(); setPlaying(!playing); } });
      window.addEventListener("resize", draw); window.addEventListener("hashchange", function () { setTimeout(draw, 0); }); document.addEventListener("nova:theme", draw);
      open(index[0].id);
    }).catch(function () { $("replays").hidden = true; });
  }
  window.NovaGames = { start: start };
})();
