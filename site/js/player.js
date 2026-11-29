// One transport for every replay on the site: the Games viewer and the Strategy walkthrough both mount this, so
// they play, pause, step and scrub the same way. A viewer decorates it through three hooks:
//   onRound(round)                 draw the viewer at this round
//   onFrame(position)              while playing, every frame between two rounds: position is the round plus how far it is towards the next
//   decorate(ctx, w, h, X)         draw its own marks on the timeline (X maps a round to a pixel)
//   jumps: { label, prev, next }   an extra pair of buttons; prev/next(round) return the round to go to, or null
//
//   var p = NovaPlayer.mount(barElement, { host: element, min: 0, rate: 8, onRound: f, decorate: f, jumps: {...} });
//   p.load(rounds, start)   p.seek(round)   p.pause()   p.round()   p.redraw()
// Keys on the host element: Space plays or pauses, Left and Right step one round (ten with Shift), Home and End go to the first and last round.
(function () {
  function mount(bar, o) {
    var min = o.min || 0, max = 1, round = min, pos = min, playing = false, last = 0, speed = 1, rate = o.rate || 8, SLOWEST = 0.125, FASTEST = 16;
    bar.classList.add("gvx-bar");
    bar.innerHTML = '<span class="pl-round"><label>Round <input type="number" class="pl-go" inputmode="numeric" aria-label="Go to round"></label><output></output></span><div class="gvx-line"><canvas aria-hidden="true"></canvas><input type="range" aria-label="Round"><div class="pl-tip" hidden></div></div>' +
      '<div class="gvx-ctl"><button type="button" data-do="home" aria-label="Back to the start" title="Back to the start">Start</button>' +
      '<button type="button" data-do="back" aria-label="Back one round" title="Back one round (Left arrow)">‹</button>' +
      '<button type="button" data-do="play" class="go" aria-label="Play">▶</button>' +
      '<button type="button" data-do="fwd" aria-label="Forward one round" title="Forward one round (Right arrow)">›</button>' +
      (o.jumps ? '<span class="pl-jump"><button type="button" data-do="jprev" aria-label="Previous ' + o.jumps.label + '">«</button><em>' + o.jumps.label + '</em><button type="button" data-do="jnext" aria-label="Next ' + o.jumps.label + '">»</button></span>' : "") +
      '<span class="pl-speeds" role="group" aria-label="Speed"><button type="button" data-rate="-1" aria-label="Half the speed" title="Half the speed">×0.5</button><button type="button" data-rate="0" class="pl-rate" aria-label="Speed: normal" title="Back to normal speed">1×</button><button type="button" data-rate="1" aria-label="Twice the speed" title="Twice the speed">×2</button></span></div>';
    var tipEl = bar.querySelector(".pl-tip"), stopAt = null, go = bar.querySelector(".pl-go"), out = bar.querySelector("output"), cv = bar.querySelector("canvas"), range = bar.querySelector('input[type="range"]'), playBtn = bar.querySelector('[data-do="play"]');

    function track() {
      var w = cv.parentNode.clientWidth, h = 22; if (!w) return; var dpr = Math.min(2, window.devicePixelRatio || 1);
      if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.height = h + "px"; }
      var c = cv.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
      var X = function (r) { return 8 + (w - 16) * (r - min) / Math.max(1, max - min); };
      c.fillStyle = "#3a383d"; c.fillRect(8, h / 2 - 1, w - 16, 2); c.fillStyle = "#ff8a75"; c.fillRect(8, h / 2 - 1, X(round) - 8, 2);
      if (o.decorate) { c.save(); o.decorate(c, w, h, X); c.restore(); }
      c.globalAlpha = 1; c.fillStyle = "#fff"; c.beginPath(); c.arc(X(round), h / 2, 6, 0, 6.3); c.fill();
    }
    function show() { out.textContent = "/ " + max; if (document.activeElement !== go) go.value = round; range.value = round; track(); o.onRound(round); }
    function seek(r) { round = Math.max(min, Math.min(max, Math.round(r))); pos = round; show(); }
    function setPlaying(on) {
      playing = on; last = 0; playBtn.textContent = on ? "❚❚" : "▶"; playBtn.setAttribute("aria-label", on ? "Pause" : round >= max ? "Replay" : "Play");
      if (on) { if (round >= max) seek(min); requestAnimationFrame(tick); }
    }
    function tick(now) {
      if (!playing) return; if (!bar.offsetParent) return setPlaying(false); // its tab was left
      var dt = Math.min(100, now - (last || now)); last = now; pos = Math.min(max, pos + dt / 1000 * rate * speed);
      if (Math.floor(pos) !== round) { round = Math.floor(pos); show(); } else if (o.onFrame) o.onFrame(pos); // between rounds: a viewer can slide what moves
      if (stopAt !== null && pos >= stopAt) { stopAt = null; return setPlaying(false); } // a range asked for by playTo has finished
      if (pos >= max) return setPlaying(false); requestAnimationFrame(tick);
    }
    function act(what) {
      stopAt = null; if (what === "play") return setPlaying(!playing);
      setPlaying(false);
      if (what === "home") seek(min); else if (what === "back") seek(round - 1); else if (what === "fwd") seek(round + 1);
      else if (what === "jprev" || what === "jnext") { var r = o.jumps[what === "jprev" ? "prev" : "next"](round); if (r !== null && r !== undefined) seek(r); }
    }
    bar.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      if (b.dataset.rate !== undefined) { var d = +b.dataset.rate, rb = bar.querySelector(".pl-rate"); speed = d ? Math.max(SLOWEST, Math.min(FASTEST, speed * (d > 0 ? 2 : 0.5))) : 1; // as on the visualiser: one button halves the rate, one doubles it, and the rate shows between them (press it for normal speed)
        rb.textContent = speed + "×"; rb.setAttribute("aria-label", "Speed: " + (speed === 1 ? "normal" : speed + " times")); bar.querySelector('[data-rate="-1"]').disabled = speed <= SLOWEST; bar.querySelector('[data-rate="1"]').disabled = speed >= FASTEST; } else act(b.dataset.do);
    });
    range.addEventListener("input", function () { stopAt = null; setPlaying(false); seek(+this.value); });
    range.addEventListener("pointermove", function (e) { // what is under the pointer on the timeline: the round, and the viewer's own note for it
      var b = range.getBoundingClientRect(), w = b.width, x = e.clientX - b.left, r = Math.max(min, Math.min(max, Math.round(min + (x - 8) / Math.max(1, w - 16) * (max - min)))), span = Math.max(1, Math.round(5 * (max - min) / Math.max(1, w - 16)));
      var note = o.tip ? o.tip(r, span) : ""; tipEl.textContent = "Round " + r + (note ? ": " + note : ""); tipEl.hidden = false; tipEl.style.left = Math.max(60, Math.min(w - 60, x)) + "px";
    });
    range.addEventListener("pointerleave", function () { tipEl.hidden = true; });
    go.addEventListener("change", function () { setPlaying(false); seek(+this.value || min); go.value = round; });
    go.addEventListener("keydown", function (e) { if (e.key === "Enter") { go.blur(); } });
    (o.host || bar).addEventListener("keydown", function (e) {
      var t = e.target.tagName; if (t === "INPUT" || t === "SELECT" || t === "TEXTAREA") return;
      if (e.key === " " && t !== "BUTTON" && t !== "SUMMARY") { e.preventDefault(); act("play"); }
      else if (e.key === "k" || e.key === "K") { e.preventDefault(); act("play"); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); setPlaying(false); seek(round - (e.shiftKey ? 10 : 1)); }
      else if (e.key === "ArrowRight") { e.preventDefault(); setPlaying(false); seek(round + (e.shiftKey ? 10 : 1)); }
      else if (e.key === "ArrowUp") { e.preventDefault(); setPlaying(false); seek(round - 1); }
      else if (e.key === "ArrowDown") { e.preventDefault(); setPlaying(false); seek(round + 1); }
      else if (e.key === "Home") { e.preventDefault(); act("home"); }
      else if (o.jumps && (e.key === "[" || e.key === "]")) { e.preventDefault(); act(e.key === "[" ? "jprev" : "jnext"); }
      else if (e.key === "End") { e.preventDefault(); setPlaying(false); seek(max); }
    });
    return {
      load: function (rounds, start) { setPlaying(false); max = rounds; range.min = min; range.max = max; go.min = min; go.max = max; seek(start === undefined ? min : start); setPlaying(false); }, // the second call names the button for the new game: Play, not Replay
      seek: function (r) { setPlaying(false); seek(r); }, pause: function () { setPlaying(false); },
      round: function () { return round; }, playing: function () { return playing; }, pos: function () { return playing ? Math.max(round, Math.min(round + 0.999, pos)) : round; }, redraw: track, // pos: the round plus the fraction played towards the next; the round itself when paused
      playTo: function (a, b) { setPlaying(false); seek(a); stopAt = Math.min(max, b); if (round < stopAt) setPlaying(true); }, // play one stretch, then stop
    };
  }
  // Round portraits: the official visualiser's own champion icons, one square picture a champion in img/face/ (Cassi and
  // Issac have one each). One place for every face shown small, as HTML (img) or on a canvas (load, then rect).
  var faceImgs = {};
  window.NovaFace = {
    src: function (key) { return "img/face/" + key + ".webp"; },
    load: function (key) { if (!faceImgs[key]) { faceImgs[key] = new Image(); faceImgs[key].nf = key; faceImgs[key].onload = function () { document.dispatchEvent(new Event("nova:art")); }; faceImgs[key].src = "img/face/" + key + ".webp"; } return faceImgs[key]; }, // the icon as an image, for a canvas token; every board redraws when art arrives
    img: function (key, alt) { return '<i class="pf"><img src="img/face/' + key + '.webp" alt="' + (alt || "") + '"></i>'; },
    rect: function (im) { var s = Math.min(im.naturalWidth, im.naturalHeight); return [(im.naturalWidth - s) / 2, (im.naturalHeight - s) / 2, s]; }, // the square to draw: all of it
  };
  // One camera for every board on the site, moving as the official visualiser's does: the wheel zooms at the cursor, a drag
  // pans, two fingers pinch. A wheel gesture that was already scrolling the page keeps scrolling it when it drifts over the
  // board, so the board never traps a reader on the way down; a click on the board makes the wheel the board's until Escape
  // or a click elsewhere.
  //   var cam = NovaPlayer.camera(canvas, { max: 5, onChange: redraw, onTap: function (event) {}, onArm: function (on) {} });
  //   in each draw:  var v = cam.place(boxWidth, pictureWidth, pictureHeight, fitScale, topMargin);   ->   { k, ox, oy }
  function camera(cv, o) {
    var zoom = 1, pan = [0, 0], armed = false, pts = {}, drag = null, pinch = null, moved = false, last = null, MAX = o.max || 5, MIN = 0.5;
    function place(box, sw, sh, k0, top) { last = { box: box, sw: sw, sh: sh, k0: k0, top: top }; var k = k0 * zoom; return { k: k, ox: (box - sw * k) / 2 + pan[0], oy: top + sh * (k0 - k) / 2 + pan[1] }; }
    function clamp() { // free movement, as on the Maps tab: the board can go most of the way off, never out of reach
      if (!last) return; var k = last.k0 * zoom, mx = (last.sw * k + last.box) / 2 - 70, my = (last.sh * k + last.sh * last.k0) / 2 - 50;
      pan[0] = Math.max(-mx, Math.min(mx, pan[0])); pan[1] = Math.max(-my, Math.min(my, pan[1])); cv.style.touchAction = zoom > 1.001 || armed ? "none" : "";
    }
    function zoomAt(z, cx, cy) { // the point of the picture under (cx, cy) stays under it
      if (!last) return; z = Math.max(MIN, Math.min(MAX, z)); var a = place(last.box, last.sw, last.sh, last.k0, last.top), px = (cx - a.ox) / a.k, py = (cy - a.oy) / a.k;
      zoom = z; var k = last.k0 * zoom; pan = [cx - px * k - (last.box - last.sw * k) / 2, cy - py * k - (last.top + last.sh * (last.k0 - k) / 2)]; clamp(); o.onChange();
    }
    var goal = null, raf = 0; // a zoom in progress: { z, x, y }
    function glide() { raf = 0; if (!goal) return; var z = zoom + (goal.z - zoom) * 0.32; if (Math.abs(goal.z - z) < 0.003 * goal.z) z = goal.z; zoomAt(z, goal.x, goal.y); if (goal && z !== goal.z) raf = requestAnimationFrame(glide); else goal = null; }
    function aim(z, x, y) { goal = { z: Math.max(MIN, Math.min(MAX, z)), x: x, y: y }; if (!raf) raf = requestAnimationFrame(glide); }
    function arm(on) { if (armed === on) return; armed = on; cv.classList.toggle("armed", on); if (o.onArm) o.onArm(on); }
    var pageWheel = 0; // when the wheel last scrolled the page from somewhere else
    window.addEventListener("wheel", function (e) { if (e.target !== cv) pageWheel = Date.now(); }, { passive: true, capture: true });
    cv.addEventListener("wheel", function (e) { if (!armed && Date.now() - pageWheel < 450) { pageWheel = Date.now(); return; } e.preventDefault(); var b = cv.getBoundingClientRect(); aim((goal ? goal.z : zoom) * Math.pow(1.0018, -Math.max(-300, Math.min(300, e.deltaY))), e.clientX - b.left, e.clientY - b.top); }, { passive: false });
    cv.addEventListener("pointerdown", function (e) {
      goal = null; pts[e.pointerId] = [e.clientX, e.clientY]; var ids = Object.keys(pts); moved = ids.length > 1; // a touch or a press takes over from a zoom in progress
      if (ids.length === 1) drag = { x: e.clientX, y: e.clientY, px: pan[0], py: pan[1] };
      else if (ids.length === 2) { var p0 = pts[ids[0]], p1 = pts[ids[1]]; pinch = { d: Math.hypot(p0[0] - p1[0], p0[1] - p1[1]) || 1, z: zoom }; drag = null; }
      try { cv.setPointerCapture(e.pointerId); } catch (x) { /* an old browser: the drag still works while over the board */ }
    });
    cv.addEventListener("pointermove", function (e) {
      if (!pts[e.pointerId]) return; pts[e.pointerId] = [e.clientX, e.clientY]; var ids = Object.keys(pts);
      if (pinch && ids.length >= 2) { var p0 = pts[ids[0]], p1 = pts[ids[1]], b = cv.getBoundingClientRect(); moved = true; zoomAt(pinch.z * Math.hypot(p0[0] - p1[0], p0[1] - p1[1]) / pinch.d, (p0[0] + p1[0]) / 2 - b.left, (p0[1] + p1[1]) / 2 - b.top); }
      else if (drag && (moved || Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 5)) { moved = true; if (zoom > 1.001 || armed || e.pointerType === "mouse") { cv.classList.add("grab"); pan = [drag.px + e.clientX - drag.x, drag.py + e.clientY - drag.y]; clamp(); o.onChange(); } }
    });
    function up(e) {
      if (!pts[e.pointerId]) return; delete pts[e.pointerId]; var left = Object.keys(pts).length; if (left < 2) pinch = null; if (left) return;
      cv.classList.remove("grab"); drag = null; if (!moved && e.type === "pointerup") { arm(true); if (o.onTap) o.onTap(e); }
    }
    cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
    document.addEventListener("pointerdown", function (e) { if (e.target !== cv && !(e.target.closest && e.target.closest(".gvx-tools"))) arm(false); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") arm(false); });
    return {
      place: place, zoom: function () { return zoom; }, dragging: function () { return moved && !!drag; },
      step: function (d) { if (last) aim((goal ? goal.z : zoom) * Math.pow(1.5, d), last.box / 2, last.top + last.sh * last.k0 / 2); },
      reset: function (quiet) { goal = null; zoom = 1; pan = [0, 0]; cv.style.touchAction = ""; if (!quiet) o.onChange(); },
      centre: function (px, py) { if (!last) return; var k = last.k0 * zoom; pan = [last.box / 2 - px * k - (last.box - last.sw * k) / 2, last.sh * last.k0 / 2 - py * k - last.sh * (last.k0 - k) / 2]; clamp(); }, // put a point of the picture in the middle
    };
  }

  /* ---- the game's own art, cut from the official visualiser's sprite sheets (img/game/) ---- */
  // characters.png stacks its rows top to bottom. A sprite is [row, column, width, height, foot x, foot y] in sheet pixels; the game draws 40 sheet pixels to a tile.
  var CH_Y = [0, 63, 126, 185, 263, 316, 368, 418, 468, 516, 558, 600, 642, 672, 699, 724, 748, 772, 796, 817, 868, 928, 989];
  var SPRITE = { "Tavi": [0, 0, 41, 63, 20, 60], "Marcella": [1, 0, 37, 63, 15, 61], "Ryth": [4, 0, 46, 53, 26, 52], "Stellar": [5, 0, 35, 52, 16, 50], "Vendetta": [6, 0, 31, 50, 20, 48], "Prism": [7, 1, 28, 50, 14, 49], "Vesper Vale": [8, 0, 27, 48, 13, 48],
    "Willow": [11, 0, 29, 42, 20, 41], "Cassi": [12, 0, 38, 30, 19, 29], "Issac": [14, 0, 33, 25, 18, 24], "Ren": [19, 0, 39, 51, 23, 50], "Varg": [20, 0, 59, 60, 26, 59], "Heart of Ruin": [22, 0, 53, 43, 20, 42],
    "ward": [15, 0, 16, 24, 7, 23], "altar": [2, 0, 18, 59, 8, 54], "base": [18, 0, 26, 21, 12, 7], "golem": [3, 0, 52, 78, 25, 77], "monolith": [7, 0, 28, 50, 14, 49], "gem": [9, 0, 43, 42, 19, 41], "gold": [10, 0, 43, 42, 19, 41], "wolf": [13, 0, 48, 27, 24, 26], "elk": [21, 0, 66, 61, 37, 60] };
  // abilities.png, 16px cells: row 0 is gems, recall, move, attack, shop, ward; then a row a champion: passive, spell 1, spell 2
  var AB_ROW = { "Ryth": 1, "Vesper Vale": 2, "Vendetta": 3, "Cassi": 4, "Issac": 5, "Stellar": 6, "Prism": 7, "Marcella": 8, "Willow": 9, "Ren": 10, "Heart of Ruin": 11, "Varg": 12, "Tavi": 13 };
  // items.png, 16px cells: seven families a block, each row its emblems then its shards as Strength, Health, Focus; the last row holds the consumables
  var FAMILIES = ["Monster", "Power", "Durability", "Treasure", "Jungle", "Home", "Bruiser", "Tribute", "Capture", "Prospector", "Hunter", "Skirmish", "Greed", "Collectors"];
  var sheet = null, waiting = [], masks = {}, cells = {};
  function mask(name, colour) { // a sprite's silhouette in one colour, for an outline
    var key = name + colour, f = SPRITE[name], img = sheet && sheet.ok ? sheet : null; if (masks[key] || !img) return masks[key] || null;
    var cv = document.createElement("canvas"), c = cv.getContext("2d"); cv.width = f[2]; cv.height = f[3]; c.drawImage(img, f[1] * f[2], CH_Y[f[0]], f[2], f[3], 0, 0, f[2], f[3]); c.globalCompositeOperation = "source-in"; c.fillStyle = colour; c.fillRect(0, 0, f[2], f[3]); return (masks[key] = cv);
  }
  var edges = {};
  function edge(name, colour, n) { // a sprite's outline alone, n sheet pixels wide: drawn over a sprite the scene has already drawn, it rings it without covering it
    var key = name + colour + n, m = mask(name, colour), f = SPRITE[name], cv, c, dx, dy; if (edges[key] || !m) return edges[key] || null;
    cv = document.createElement("canvas"); cv.width = f[2] + 2 * n; cv.height = f[3] + 2 * n; c = cv.getContext("2d");
    for (dy = -n; dy <= n; dy++) for (dx = -n; dx <= n; dx++) if (Math.abs(dx) + Math.abs(dy) <= n) c.drawImage(m, n + dx, n + dy);
    c.globalCompositeOperation = "destination-out"; c.drawImage(m, n, n); return (edges[key] = cv);
  }
  function artSheet(cb) { if (!sheet) { sheet = new Image(); sheet.onload = function () { sheet.ok = true; waiting.forEach(function (f) { f(); }); waiting = []; }; sheet.src = "img/game/characters.png"; } if (sheet.ok) return sheet; if (cb) waiting.push(cb); return null; }
  window.NovaArt = { SPRITE: SPRITE, AB_ROW: AB_ROW, FAMILIES: FAMILIES, PER_TILE: 40,
    spr: function (name, cls) { var f = SPRITE[name]; return '<i class="sp-img' + (cls ? " " + cls : "") + '" style="--w:' + f[2] + ";--h:" + f[3] + ";--ax:" + f[4] + ";--ay:" + f[5] + ";--sx:" + f[1] * f[2] + ";--sy:" + CH_Y[f[0]] + '"></i>'; }, // an element; its size comes from the board's --k
    ab: function (col, row) { return '<i class="ga" style="--c:' + col + ";--r:" + row + '"></i>'; },
    ui: function (i, label) { return '<i class="gu" style="--c:' + i + '"' + (label ? ' role="img" aria-label="' + label + '"' : ' aria-hidden="true"') + "></i>"; }, // ui.png's row of small icons: 0 gold, 1 gems, 15 Strength, 16 Health, 17 Focus
    item: function (fam, st, emblem) { if (fam === "lock" || fam === "crystal") return '<i class="gi" style="--c:' + (fam === "lock" ? 1 : 2) + ';--r:7"></i>'; var j = Math.max(0, FAMILIES.indexOf(fam)); return '<i class="gi" style="--c:' + ((j < 7 ? 0 : 6) + (emblem ? 0 : 3) + [1, 0, 2][st]) + ";--r:" + j % 7 + '"></i>'; }, // st: 0 Health, 1 Strength, 2 Focus
    ready: artSheet,
    pie: function (c, x, y, r, frac, colour) { // on a canvas: a timer as the visualiser draws one, a black disc with a wedge that grows clockwise from the top
      c.save(); c.fillStyle = "#0e0e10"; c.beginPath(); c.arc(x, y, r, 0, 6.3); c.fill(); c.fillStyle = colour; c.beginPath(); c.moveTo(x, y); c.arc(x, y, r * 0.82, -1.5708, -1.5708 + 6.2832 * Math.max(0, Math.min(1, frac))); c.closePath(); c.fill(); c.strokeStyle = "#0e0e10"; c.lineWidth = Math.max(1.5, r * 0.22); c.beginPath(); c.arc(x, y, r, 0, 6.3); c.stroke(); c.restore(); },
    ward: function (c, x, y, tile, colour, alpha) { // on a canvas: a ward as the game draws one, a glowing orb in its team's colour between two white wings, over a tile centred on (x, y)
      var img = artSheet(); if (!img) return false; var k = Math.max(0.85, tile / 40), m = mask("ward", colour), a = alpha === undefined ? 1 : alpha, put = function (src, sx, sy) { c.drawImage(src, sx, sy, 16, 24, x - 7.5 * k, y - 16 * k, 16 * k, 24 * k); };
      c.save(); c.imageSmoothingEnabled = false; c.globalAlpha = a * 0.5; put(img, 16, CH_Y[16]); c.globalAlpha = a; if (m) put(m, 0, 0); c.globalAlpha = a * 0.5; put(img, 0, CH_Y[15]); c.globalAlpha = a; put(img, 32, CH_Y[15]); c.restore(); return true; },
    cell: function (c, sheetName, col, row, x, y, size) { // on a canvas: one 16px cell of items.png, abilities.png or ui.png, centred on (x, y)
      var im = cells[sheetName]; if (!im) { im = cells[sheetName] = new Image(); im.onload = function () { document.dispatchEvent(new Event("nova:art")); }; im.src = "img/game/" + sheetName + ".png"; } if (!im.complete || !im.naturalWidth) return false;
      c.save(); c.imageSmoothingEnabled = false; c.drawImage(im, col * 16, sheetName === "ui" ? 873 : row * 16, 16, 16, x - size / 2, y - size / 2, size, size); c.restore(); return true; },
    dead: function (c, x, y, tile, s) { // on a canvas: a dead camp's tile, as the visualiser marks it. s = { gems, gold }: what still lies there, waiting for a capture; or { pie: 0..1 } once it is captured: a black disc filling in yellow until the camp is back
      var sz = Math.max(8, tile * 0.42); if (s.pie !== undefined) { window.NovaArt.pie(c, x, y, Math.max(4, tile * 0.2), s.pie, "#ffc21f"); return; }
      if (s.gems) window.NovaArt.cell(c, "ui", 1, 0, x - (s.gold ? sz * 0.18 : 0), y - sz * 0.15, sz); if (s.gold) window.NovaArt.cell(c, "ui", 0, 0, x + (s.gems ? sz * 0.3 : 0), y + sz * 0.2, sz); },
    bar: function (c, x, y, w, h, frac, colour, shield) { // on a canvas: a health bar as the visualiser draws one, a dark backing with the fill in its owner's colour. (x, y) is the middle of its top edge; shield, 0..1, is a pale strip along the top
      c.fillStyle = "#101012"; c.fillRect(x - w / 2 - 1, y - 1, w + 2, h + 2); c.fillStyle = colour; c.fillRect(x - w / 2, y, w * Math.max(0, Math.min(1, frac)), h);
      if (shield) { c.fillStyle = "#bfe4ff"; c.fillRect(x - w / 2, y, w * Math.min(1, shield), h * 0.35); } },
    stars: function (c, x, y, t) { // on a canvas: the ring of stars over a stunned head, centred on (x, y), for a body t pixels wide
      var i, ax, ay; c.save(); c.font = "400 " + Math.max(8, t * 0.24) + "px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.lineWidth = 2; c.strokeStyle = "#3a2a00"; c.fillStyle = "#ffd84a";
      for (i = 0; i < 4; i++) { ax = x + (i - 1.5) * t * 0.2; ay = y - (i === 1 || i === 2 ? t * 0.09 : 0); c.strokeText("★", ax, ay); c.fillText("★", ax, ay); } c.restore(); },
    // On a canvas: a champion's token. The shared token (NovaMaps.token) with the champion's face and a ring in its team's colour;
    // over it a health bar in that colour, as the visualiser draws one, then a purple badge for the gems it carries, a channel's
    // disc and a stun's stars.
    // o = { x, y, r, face: a NovaFace key, colour, hp: 0..1, shield: 0..1, stun, gems, pie: [fraction, colour], rim: colour when hovered or chosen, alpha }
    champion: function (c, o) {
      var im = o.face ? window.NovaFace.load(o.face) : null, x = o.x, y = o.y, r = o.r, gr, bh = Math.max(3, r * 0.24), bt = y - r - Math.max(4, r * 0.3) - bh; // bt: the top of its health bar, clear of a rim
      window.NovaMaps.token(c, { x: x, y: y, r: r, fill: "#202023", ring: o.colour, rim: o.rim, alpha: o.alpha,
        art: im && im.complete && im.naturalWidth ? function (c2) { var fr = window.NovaFace.rect(im), q = r * 0.88; c2.drawImage(im, fr[0], fr[1], fr[2], fr[2], x - q, y - q, q * 2, q * 2); } : null });
      c.save(); if (o.alpha !== undefined) c.globalAlpha *= o.alpha;
      if (o.hp !== undefined) window.NovaArt.bar(c, x, bt, r * 1.8, bh, o.hp, o.colour, o.shield);
      if (o.stun) window.NovaArt.stars(c, x, bt - r * 0.4, r * 1.6);
      if (o.gems) { gr = Math.max(6, r * 0.5); c.font = "700 " + Math.max(7, Math.round(gr * 1.05)) + "px 'IBM Plex Mono', monospace"; var bx = x + r * 0.9, by = y - r * 0.45, hw = Math.max(0, (c.measureText(String(o.gems)).width + gr * 0.9) / 2 - gr); // the badge is a disc for a short number and stretches into a pill for a long one
        c.fillStyle = "#7a4be0"; c.beginPath(); c.arc(bx - hw, by, gr, Math.PI / 2, Math.PI * 1.5); c.arc(bx + hw, by, gr, -Math.PI / 2, Math.PI / 2); c.closePath(); c.fill(); c.fillStyle = "#fff"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(o.gems, bx, by + 0.5); }
      if (o.pie) window.NovaArt.pie(c, x - r * 0.72, y + r * 0.72, Math.max(5, r * 0.44), o.pie[0], o.pie[1]);
      c.restore(); },
    // On a canvas: what a board adds to a monster camp or an altar. The scene draws the camp itself; this marks it. From far out
    // its token (NovaMaps.token, gold-ringed) gets a rim when it is hovered or chosen, and its ring turns the colour of the team
    // that holds it. Close up, where the camp is a sprite, the same marks are an outline round the sprite, as the visualiser
    // highlights one. o = { x, y: its tile's centre on screen, tile: the tile's width there, foot: [x, y, tile width] where the
    // sprite stands, kind: the map's letter, rim, line: the outline's colour if not the rim's, holder, sprite: 0..1,
    // hp: 0..1, a gold health bar over it }
    monster: function (c, o) {
      var T = window.NovaMaps.token, r = o.tile * (T.size(o.kind) || 0.8), cy = o.y - r * 0.25, sp = o.sprite || 0, lw = Math.max(1.5, r * 0.2), col = o.rim ? o.line || o.rim : o.holder, S, k, n, e;
      c.save();
      if (sp < 1) { c.globalAlpha = 1 - sp;
        if (o.holder) { c.lineWidth = lw; c.strokeStyle = o.holder; c.beginPath(); c.arc(o.x, cy, r - lw / 2, 0, 6.3); c.stroke(); c.lineWidth = 1; c.strokeStyle = "rgba(40,25,0,0.7)"; c.beginPath(); c.arc(o.x, cy, r, 0, 6.3); c.stroke(); }
        if (o.rim) T(c, { x: o.x, y: cy, r: r, body: false, rim: o.rim }); }
      if (sp > 0 && col && o.foot && (S = T.sprite(o.kind)) && artSheet()) { k = o.foot[2] / S.px; n = k < 1.4 ? 2 : 1; e = edge(S.name, col, n); // an outline about two pixels wide at any zoom
        if (e) { c.globalAlpha = sp; c.imageSmoothingEnabled = false; c.drawImage(e, o.foot[0] - (S.fx + n) * k, o.foot[1] - S.lift * o.foot[2] - (S.fy + n) * k, e.width * k, e.height * k); } }
      if (o.hp !== undefined) { var bh = Math.max(3, r * 0.24); S = T.sprite(o.kind); // its health: over the token from far out, over the sprite close up
        if (sp < 1) { c.globalAlpha = 1 - sp; window.NovaArt.bar(c, o.x, cy - r - Math.max(4, r * 0.3) - bh, r * 1.8, bh, o.hp, T.CAMP); }
        if (sp > 0 && o.foot && S) { k = o.foot[2] / S.px; c.globalAlpha = sp; window.NovaArt.bar(c, o.foot[0], o.foot[1] - S.lift * o.foot[2] - S.fy * k - o.tile * 0.22, o.tile * 0.8, Math.max(3, o.tile * 0.1), o.hp, T.CAMP); } }
      c.restore(); },
    // On a canvas: a champion as the game draws it close up. o = { name, x, y: its tile's centre on screen, tile: the tile's width there,
    // colour: the team's, sel: outlined in its team's colour (chosen or hovered), flip, hp: 0..1, shield: 0..1, stun, pie: [fraction, colour], gems, alpha }.
    // False until the sheet has loaded, so the caller can draw a token meanwhile.
    unit: function (c, o) {
      var img = artSheet(), f = SPRITE[o.name]; if (!img || !f) return false;
      var t = o.tile, k = t / 40, th = t * 0.78, fy = o.y + th * 0.26, top = fy - f[5] * k, a = o.alpha === undefined ? 1 : o.alpha, sx = f[1] * f[2], sy = CH_Y[f[0]], i, bw, bh, m;
      var put = function (src, dx, dy) { c.drawImage(src, src === img ? sx : 0, src === img ? sy : 0, f[2], f[3], -f[4] * k + dx, -f[5] * k + dy, f[2] * k, f[3] * k); };
      c.save(); c.imageSmoothingEnabled = false;
      c.globalAlpha = a * 0.4; c.fillStyle = o.colour; c.fillRect(o.x - t / 2, o.y - th / 2, t, th); // its tile, tinted in the team's colour
      if (c.filter !== undefined) { c.save(); c.globalAlpha = a * 0.26; c.filter = "brightness(0)"; c.translate(o.x, fy); c.transform(1, 0, -0.8, 0.5, 0, 0); if (o.flip) c.scale(-1, 1); put(img, 0, 0); c.restore(); } // its shadow, cast to the right
      c.globalAlpha = a; c.translate(o.x, fy); if (o.flip) c.scale(-1, 1);
      if (o.sel) { m = mask(o.name, o.colour); if (m) { var e = Math.max(1.5, k); put(m, e, 0); put(m, -e, 0); put(m, 0, e); put(m, 0, -e); } } // the chosen or hovered champion: an outline round its silhouette, in its team's colour, as the visualiser draws it
      put(img, 0, 0); c.restore(); c.save(); c.globalAlpha = a;
      if (o.hp !== undefined) window.NovaArt.bar(c, o.x, top - t * 0.22, t * 0.8, Math.max(3, t * 0.1), o.hp, o.colour, o.shield);
      if (o.stun) window.NovaArt.stars(c, o.x, top - t * 0.42, t);
      if (o.pie) window.NovaArt.pie(c, o.x, fy - f[5] * k * 0.45, Math.max(5, t * 0.2), o.pie[0], o.pie[1]); // a channel: a disc on the champion that fills, as the visualiser shows a recall
      if (o.gems) { var gs = Math.max(8, t * 0.2); c.font = "700 " + gs + "px 'IBM Plex Mono', monospace"; var tw = c.measureText(String(o.gems)).width + gs * 0.9; c.fillStyle = "rgba(23,23,25,0.9)"; c.fillRect(o.x + t * 0.14, fy - gs * 0.9, tw, gs * 1.5); c.fillStyle = "#b07cff"; c.beginPath(); c.arc(o.x + t * 0.14 + gs * 0.42, fy - gs * 0.15, gs * 0.26, 0, 6.3); c.fill(); c.fillStyle = "#fff"; c.textAlign = "left"; c.textBaseline = "middle"; c.fillText(String(o.gems), o.x + t * 0.14 + gs * 0.8, fy - gs * 0.12); }
      c.restore(); return true; },
    patch: function (box, html) { // redraw keyed children in place: an element that is still there keeps its node, so a move slides instead of jumping
      var tmp = document.createElement("div"), old = {}, seen = {}; tmp.innerHTML = html;
      Array.prototype.forEach.call(box.children, function (el) { old[el.dataset.u] = el; });
      Array.prototype.slice.call(tmp.children).forEach(function (el) { var k = el.dataset.u, o = old[k]; seen[k] = 1; if (o) { o.className = el.className; o.style.cssText = el.style.cssText; if (o.innerHTML !== el.innerHTML) o.innerHTML = el.innerHTML; } else box.appendChild(el); });
      Object.keys(old).forEach(function (k) { if (!seen[k]) box.removeChild(old[k]); }); },
    draw: function (c, name, x, y, tile, flip, alpha) { // on a canvas: the sprite with its foot at (x, y), for tiles `tile` pixels wide. False until the sheet has loaded
      var img = artSheet(), f = SPRITE[name]; if (!img || !f) return false; var k = tile / 40; c.save(); c.imageSmoothingEnabled = false; if (alpha !== undefined) c.globalAlpha = alpha; c.translate(x, y); if (flip) c.scale(-1, 1);
      c.drawImage(img, f[1] * f[2], CH_Y[f[0]], f[2], f[3], -f[4] * k, -f[5] * k, f[2] * k, f[3] * k); c.restore(); return true; } };
  // The board under a replay's camera, kept sharp and steady while it moves. pic is NovaMaps.picture()'s result.
  //  - At rest the scene is drawn at the screen's own resolution, a third larger than the screen on every side.
  //  - A camp that is dead at the replay's round is on none of the pictures: neither the sharp frame nor the whole board a moving view falls back on.
  //  - While the view moves, that last sharp frame is slid and scaled to where it now belongs, so a pan shows the same crisp
  //    sprites it showed at rest; only what lies beyond its margin comes from the stored picture, stretched.
  //  - Past about 26 pixels a tile camps and altars are the game's sprites, as the official visualiser switches between 24
  //    and 27. While zooming through that range the tokens fade into the sprites; at rest it is one or the other.
  function backdrop(pic, onSharp) {
    var sharp = null, S = null, want = "", timer = 0, since = 0, next = null, share = 0, painted = 0, cost = 0, LO = 23, HI = 29, SWITCH = 26, REST = 110, LONGEST = 420;
    var spare = null, paint = function (q) { var cv = spare || document.createElement("canvas"), old = sharp, t0 = performance.now(); // the view asked for, on the canvas the frame before last used
      pic.redraw(q.lod, { scale: q.k * q.dpr, tx: (q.ox + q.mx) * q.dpr, ty: (q.oy + q.my) * q.dpr, w: Math.round((q.box + 2 * q.mx) * q.dpr), h: Math.round((q.h + 2 * q.my) * q.dpr), skip: q.skip }, cv); sharp = cv; spare = old; S = q; painted = performance.now(); cost = painted - t0; };
    var render = function () { timer = 0; try { paint(next); onSharp(); } catch (e) { want = ""; } };
    var wholes = {}, whole = function (lod, skip, key) { // the whole board without the camps that are dead: what a moving view shows where its sharp frame does not reach. Drawn again only when a camp dies or comes back
      var w = wholes[lod]; if (w && w.key === key) return w.cv; if (!pic.redraw || (!key && lod === "icons")) return lod === "icons" ? pic.canvas : null;
      w = w || (wholes[lod] = { cv: document.createElement("canvas"), key: null });
      try { pic.redraw(lod, { scale: 1, tx: 0, ty: 0, w: pic.canvas.width, h: pic.canvas.height, skip: skip }, w.cv); w.key = key; return w.cv; } catch (e) { w.key = null; return lod === "icons" ? pic.canvas : null; } };
    var mix = function () { return share; }; // how much of a sprite to show: one answer for the whole view, so camps, altars and champions switch together
    return { mix: mix,
      draw: function (c, box, h, k, ox, oy, skip, skipKey) { // skip: the camp tiles to leave out (dead at this round), with a short key that changes when they do
        var dpr = Math.min(2, window.devicePixelRatio || 1), tile = pic.size * k, lod = tile >= SWITCH ? "sprites" : "icons", key = skipKey || "", vid = [box, h, k.toFixed(4), ox.toFixed(1), oy.toFixed(1), lod, dpr].join("|"), id = vid + "|" + key, W = pic.canvas.width * k, H = pic.canvas.height * k, m = dpr > 1.5 ? 0.22 : 0.34, t, r, ws;
        if (sharp && S.id !== id && S.skipKey !== key && S.lod === lod && S.dpr === dpr && (S.vid === vid || tile <= LO || tile >= HI) && pic.redraw && performance.now() - painted > (cost > 12 ? 120 : 0)) { // a camp has died or come back: the sharp frame is drawn again at once, so the camp leaves or returns on the frame it should (on a slow machine, at most eight times a second)
          try { paint({ id: id, vid: vid, k: k, ox: ox, oy: oy, mx: Math.round(box * m), my: Math.round(h * m), box: box, h: h, lod: lod, dpr: dpr, skip: skip, skipKey: key }); clearTimeout(timer); timer = 0; want = id; } catch (e) { /* the moving view below draws it */ } }
        if (sharp && S.id === id) { share = lod === "sprites" ? 1 : 0; c.drawImage(sharp, -S.mx, -S.my, sharp.width / dpr, sharp.height / dpr); return true; } // at rest: one or the other
        c.imageSmoothingEnabled = true; c.imageSmoothingQuality = "high"; t = share = Math.max(0, Math.min(1, (tile - LO) / (HI - LO))); // moving: tokens fade into sprites through the switch
        ws = t > 0 ? whole("sprites", skip, key) : null; // the whole scene in sprites, for the margins of a moving view
        if (t < 1 || !ws) c.drawImage(whole("icons", skip, key), ox, oy, W, H);
        if (ws) { c.globalAlpha = t; c.drawImage(ws, ox, oy, W, H); c.globalAlpha = 1; }
        var held = !!(sharp && S.lod === lod && (t === 0 || t === 1) && S.dpr === dpr); // the last sharp frame still fits this view's kind
        if (held) { r = k / S.k; c.drawImage(sharp, ox - (S.ox + S.mx) * r, oy - (S.oy + S.my) * r, sharp.width / dpr * r, sharp.height / dpr * r); }
        var stale = !held || S.skipKey !== key || ox - (S.ox + S.mx) * r > 0 || oy - (S.oy + S.my) * r > 0 || ox - (S.ox + S.mx) * r + sharp.width / dpr * r < box || oy - (S.oy + S.my) * r + sharp.height / dpr * r < h; // what is showing is not all sharp, or shows a camp that has died or come back
        if (pic.redraw && want !== id) { var nowT = Date.now(); want = id; // a new view: draw it sharp once it rests. A camera following a champion never rests: then, once what is showing has gone stale, within LONGEST ms
          next = { id: id, vid: vid, k: k, ox: ox, oy: oy, mx: Math.round(box * m), my: Math.round(h * m), box: box, h: h, lod: lod, dpr: dpr, skip: skip, skipKey: key };
          if (!timer || !stale) { clearTimeout(timer); since = nowT; timer = setTimeout(render, REST); } else if (nowT - since < LONGEST - REST) { clearTimeout(timer); timer = setTimeout(render, REST); } }
        return held && S.skipKey === key; } }; // true when what is showing is sharp and leaves the dead camps out
  }
  // One board view for the replays and the sandbox: the Maps renderer's scene under the shared camera, kept sharp by backdrop(),
  // with champions drawn on top as tokens or as the game's sprites, and the thing under the pointer found the same way everywhere.
  //   var B = NovaPlayer.board(canvas, { max, pad, height: function () { return tallest; }, frame: function (pic) { return [x, y, w, h]; },
  //                                      onChange: redraw, onTap: function (hit, event) {}, onArm: function (on) {} });
  //   B.set(picture, mapWidth, mapHeight)        a new scene: NovaMaps.picture()'s result. frame() may crop it to the part to show
  //   var v = B.begin({ centre: [x, y], skip, skipKey })   sizes the canvas, places the camera, draws the board; null while hidden.
  //                                              v = { c, at(x, y) -> [screen x, screen y, tile width there], sharp, k, box, h }
  //   B.unit({ x, y, id, key, name, face, colour, sel, hp, gems, pie, ... })   a champion on a tile: its token (NovaArt.champion)
  //                                              while tiles are small, the game's sprite (NovaArt.unit) once they are big enough,
  //                                              fading across the switch. id makes it clickable; key (id unless given) lets it be
  //                                              hovered. sel is true or a colour: the rim round the chosen one
  //   B.camp(x, y, { rim: colour, holder: colour, hp: 0..1 })   marks the camp or altar the scene drew on that tile (NovaArt.monster):
  //                                              a rim round its token from far out, an outline round its sprite close up
  //   B.pick(event) -> { ch: id } | { tile: [x, y], unit: letter } | { tile: [x, y] } | null
  // Whatever is under the pointer (a champion, a camp, an altar) gets the visualiser's rim, or close up an outline round its sprite;
  // onHover, else onChange, redraws for it, and for a sharp frame that has just arrived.
  function board(cv, o) {
    var pic = null, back = null, mw = 0, mh = 0, view = null, hits = [], fr = null, camps = [], hov = null, skipNow = null, artT = 0, sharpT = 0, begun = 0, HOVER = window.NovaMaps.token.HOVER; // begun: when the board was last drawn. A sharp frame that arrives while a game is playing is picked up by the next frame's own drawing
    var redraw = function () { if (o.onHover) o.onHover(); else if (o.onChange) o.onChange(); }; // paint the board again and nothing else: for the pointer's rim, a face that has loaded, a sharp frame that has arrived
    var cam = camera(cv, { max: o.max || 6, onChange: function () { if (o.onChange) o.onChange(); }, onArm: o.onArm, onTap: function (e) { if (o.onTap) o.onTap(pick(e), e); } });
    function fit(w, h) { var dpr = Math.min(2, window.devicePixelRatio || 1); cv.style.height = h + "px"; if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); } var c = cv.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h); return c; }
    function begin(q) {
      var box = cv.parentNode.clientWidth; if (!box || !pic) { view = null; return null; } q = q || {}; begun = performance.now();
      var F = fr || [0, 0, pic.canvas.width, pic.canvas.height], lim = o.height ? o.height() : Math.max(260, Math.min(540, window.innerHeight - 300)), k = Math.min((box - (o.pad === undefined ? 16 : o.pad)) / F[2], lim / F[3]), hc = F[3] * k + 8, c = fit(box, hc), pl, ox, oy, cp;
      if (q.centre) { cp = pic.tile(q.centre[0], q.centre[1]); cam.centre(cp[0] - F[0], cp[1] - F[1]); }
      pl = cam.place(box, F[2], F[3], k, 4); k = pl.k; ox = pl.ox - F[0] * k; oy = pl.oy - F[1] * k;
      var sharp = back.draw(c, box, hc, k, ox, oy, q.skip, q.skipKey); hits = []; skipNow = q.skip || null;
      view = { c: c, k: k, ox: ox, oy: oy, sharp: sharp, box: box, h: hc, at: function (x, y) { var t = pic.tile(x, y); return [ox + t[0] * k, oy + t[1] * k, pic.size * k * t[2]]; } };
      if (hov && hov.unit) camp(hov.tile[0], hov.tile[1], { rim: HOVER, line: window.NovaMaps.token.CAMP }); // the camp or altar under the pointer: a rim round its token, an outline round its sprite
      return view;
    }
    function camp(x, y, d) { // mark the camp or altar the scene drew on this tile
      var i, cp = null, t; for (i = 0; i < camps.length; i++) if (camps[i][0] === x && camps[i][1] === y) cp = camps[i]; if (!cp || !view) return;
      t = view.at(x, y); window.NovaArt.monster(view.c, { x: t[0], y: t[1], tile: t[2], foot: view.at(x, y - 0.34), kind: cp[2], rim: d.rim, line: d.line, holder: d.holder, hp: d.hp, sprite: back.mix(t[2]) }); // a sprite stands a third of a tile nearer than the tile's centre
    }
    function unit(u) {
      var t = view.at(u.x, u.y), a = u.alpha === undefined ? 1 : u.alpha, sp = window.NovaArt.ready() && back ? back.mix(t[2]) : 0, r = Math.max(u.rmin || 11, t[2] * (u.rk || 0.84)), cy = t[1] - r * 0.25, s; // the token: the size and place the scene gives a camp's token, so the two sit alike
      var key = u.key !== undefined ? u.key : u.id, hot = key !== undefined && !!hov && hov.ch === key;
      if (sp < 1) window.NovaArt.champion(view.c, { x: t[0], y: cy, r: r, face: u.face, colour: u.colour, hp: u.hp, shield: u.shield, stun: u.stun, gems: u.gems, pie: u.pie, rim: hot ? HOVER : u.sel ? (typeof u.sel === "string" ? u.sel : "#ffffff") : null, alpha: a * (1 - sp) });
      if (sp > 0) { s = {}; Object.keys(u).forEach(function (k2) { s[k2] = u[k2]; }); s.x = t[0]; s.y = t[1]; s.tile = t[2]; s.alpha = a * sp; s.sel = !!u.sel || hot; window.NovaArt.unit(view.c, s); }
      if (key !== undefined) hits.push(sp >= 0.5 ? [t[0], t[1] - t[2] * 0.4, t[2] * 0.8, u.id, key] : [t[0], cy, r, u.id, key]);
      var f = window.NovaArt.SPRITE[u.name], tokTop = cy - r - Math.max(4, r * 0.3) - Math.max(3, r * 0.24); // top: the top of its health bar, for whatever is drawn over its head
      return { p: t, sp: sp, r: r, cy: cy, top: sp >= 0.5 && f ? t[1] + t[2] * 0.2028 - f[5] * t[2] / 40 - t[2] * 0.22 : tokTop };
    }
    function under(e, all) { // what the pointer is on: a champion's token or sprite first, then a camp's or an altar's. all: also what cannot be clicked
      var b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, i, t, r, tok = !back || back.mix() < 0.5; if (!view) return null;
      for (i = hits.length - 1; i >= 0; i--) if ((all || hits[i][3] !== undefined) && Math.hypot(hits[i][0] - x, hits[i][1] - y) <= hits[i][2] + 2) return { ch: all ? hits[i][4] : hits[i][3] };
      if (tok || all) for (i = 0; i < camps.length; i++) { if (skipNow && skipNow[camps[i][1] * mw + camps[i][0]]) continue; t = view.at(camps[i][0], camps[i][1]); r = t[2] * camps[i][3];
        if (tok ? Math.hypot(t[0] - x, t[1] - r * 0.25 - y) <= r : Math.abs(t[0] - x) <= t[2] * 0.5 && y <= t[1] + t[2] * 0.4 && y >= t[1] - t[2] * 1.1) return { tile: [camps[i][0], camps[i][1]], unit: camps[i][2] }; }
      return null;
    }
    function pick(e) { // a champion's token or sprite first, then a camp's token, else the nearest tile
      if (!view) return null; var b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, best = null, bd = 1e9, tx, ty, q, d, hit = under(e, false); if (hit) return hit;
      for (ty = 0; ty < mh; ty++) for (tx = 0; tx < mw; tx++) { q = view.at(tx, ty); d = Math.hypot(q[0] - x, q[1] - y); if (d < bd) { bd = d; best = [tx, ty, q[2]]; } }
      return best && bd <= best[2] * 0.9 ? { tile: best } : null;
    }
    var hkey = function (h) { return !h ? "" : h.unit ? "t" + h.tile[0] + "," + h.tile[1] : "c" + h.ch; };
    cv.addEventListener("pointermove", function (e) { if (e.pointerType === "touch" || !view) return; var h = cam.dragging() ? null : under(e, true); if (hkey(h) === hkey(hov)) return; hov = h; redraw(); }); // the rim follows the pointer
    cv.addEventListener("pointerleave", function () { if (hov) { hov = null; redraw(); } });
    document.addEventListener("nova:art", function () { if (!view || artT) return; artT = requestAnimationFrame(function () { artT = 0; redraw(); }); }); // a face or a sheet has arrived
    return { cam: cam, begin: begin, unit: unit, camp: camp, pick: pick, hover: function () { return hov; }, set: function (pc, w, h) { pic = pc; mw = w; mh = h; camps = pc.units || []; hov = null; fr = o.frame ? o.frame(pc) : null; back = backdrop(pc, function () { if (sharpT) return; sharpT = requestAnimationFrame(function () { sharpT = 0; if (performance.now() - begun > 12) redraw(); }); }); },
      at: function (x, y) { return view ? view.at(x, y) : null; }, mix: function (tile) { return back ? back.mix(tile) : 0; }, ready: function () { return !!pic; } };
  }
  // A camera that follows something without stopping dead each time it does. chase() returns a function
  //   follow(target [x, y], position, playing, key) -> where to centre, [x, y]
  // While a game plays the camera closes a fixed share of the gap as the rounds go by (about two thirds in 1.2 rounds), so a
  // champion that stands still for a round slows the camera instead of halting it, and at any playback speed. A jump (a
  // recall, a teleport, a seek, a step, another thing to follow) puts the camera straight on the target. Pausing leaves it
  // where it is.
  function chase() {
    var at = null, was = null, tw = 0, kw = null, TAU = 1.2;
    return function (tg, pos, playing, key) { var a, fresh = !at || key !== kw || pos < tw || Math.max(Math.abs(tg[0] - was[0]), Math.abs(tg[1] - was[1])) > 1.5;
      if (fresh || (playing ? pos - tw > 1.5 : Math.abs(pos - tw) >= 1)) at = [tg[0], tg[1]];
      else if (playing) { a = 1 - Math.exp(-(pos - tw) / TAU); at[0] += (tg[0] - at[0]) * a; at[1] += (tg[1] - at[1]) * a; }
      was = [tg[0], tg[1]]; tw = pos; kw = key; return at; };
  }
  window.NovaPlayer = { mount: mount, camera: camera, backdrop: backdrop, board: board, chase: chase };
})();
