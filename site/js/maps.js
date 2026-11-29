// Map explorer. Draws maps in the style of the official visualiser: each map's own colour theme, stone walls from the
// official tile atlas, the official camp icons, and y pointing up as on the website.
// The bank is one JSON file per family (data/maps/<id>.json), fetched on demand and kept in memory.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var index = null, kind = "family", cur = null, idx = 0, cache = {}, sprites = null, shown = null, base = null, info = null, hover = null, pin = null, live = {}, liveNote = "";

  function img(src) { return new Promise(function (ok) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = function () { ok(null); }; i.src = src; }); }
  // The game's own standing sprites: [file, width, height, anchorX, anchorY] in sprite pixels. A tile is 25 sprite pixels.
  var UNITS = { A: ["altar", 18, 59, 8, 54], L: ["golem", 52, 78, 25, 77], M: ["monolith", 28, 50, 14, 49], g: ["gem", 43, 42, 19, 41], d: ["gold", 43, 42, 19, 41], w: ["wolf", 48, 27, 24, 26], e: ["elk", 66, 61, 37, 60] };
  function loadSprites() {
    if (sprites) return sprites;
    var keys = Object.keys(UNITS);
    return (sprites = Promise.all([img("img/tiles.png"), img("img/shrubs.png"), img("img/units/mark_gem.png"), img("img/units/mark_gold.png")].concat(keys.map(function (k) { return img("img/units/" + UNITS[k][0] + ".png"); }), keys.map(function (k) { return img("img/icons/" + UNITS[k][0] + ".png"); }))).then(function (a) {
      var units = {}, icons = {}, shades = {};
      keys.forEach(function (k, i) { units[k] = a[i + 4]; icons[k] = a[i + 4 + keys.length]; shades[k] = a[i + 4] ? tinted(a[i + 4], "#000") : null; });
      return { tiles: a[0], shrubs: a[1], gem: a[2], gold: a[3], units: units, icons: icons, shades: shades };
    }));
  }
  // The game's four grass-blade sprites (white, anchored at the bottom), tinted to a bush colour.
  var BLADES = [[0, 0, 24, 51], [0, 51, 15, 26], [0, 77, 20, 47], [0, 124, 10, 12]];
  function tinted(sheet, colour) {
    var c = document.createElement("canvas"); c.width = sheet.width; c.height = sheet.height;
    var x = c.getContext("2d"); x.drawImage(sheet, 0, 0);
    x.globalCompositeOperation = "multiply"; x.fillStyle = colour; x.fillRect(0, 0, c.width, c.height);
    x.globalCompositeOperation = "destination-in"; x.drawImage(sheet, 0, 0);
    return c;
  }
  function load(id) {
    if (cache[id]) return Promise.resolve(cache[id]);
    var pool = kind === "pool";
    return fetch("data/" + (pool ? "pool/" : "maps/") + id + ".json").then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) { cache[id] = pool ? [d] : d.maps; return cache[id]; });
  }

  /* ---- drawing ---- */
  function hash(x, y, k) { var n = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453; return n - Math.floor(n); }
  function noise(x, y, k) { // smooth value noise
    var xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    var a = hash(xi, yi, k), b = hash(xi + 1, yi, k), c = hash(xi, yi + 1, k), d = hash(xi + 1, yi + 1, k);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }
  function rgb(h) { return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)]; }
  function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function css(c) { return "rgb(" + Math.round(c[0]) + "," + Math.round(c[1]) + "," + Math.round(c[2]) + ")"; }

  // One blade, coloured as in the game: dark at the root, green up the stalk, pale at the tip.
  function blade(sheet, f, root, mid, tip) {
    var c = document.createElement("canvas"); c.width = f[2]; c.height = f[3];
    var x = c.getContext("2d"); x.drawImage(sheet, f[0], f[1], f[2], f[3], 0, 0, f[2], f[3]);
    var g = x.createLinearGradient(0, f[3], 0, 0); g.addColorStop(0, root); g.addColorStop(0.14, root); g.addColorStop(0.5, mid); g.addColorStop(1, tip);
    x.globalCompositeOperation = "multiply"; x.fillStyle = g; x.fillRect(0, 0, f[2], f[3]);
    x.globalCompositeOperation = "destination-in"; x.drawImage(sheet, f[0], f[1], f[2], f[3], 0, 0, f[2], f[3]);
    return c;
  }
  var VOID = "#1e1e22", RING = { g: "#e58be8", d: "#f0a51a", w: "#2b2433", e: "#2b2433", L: "#3a3440", M: "#2b2433", A: "#2a2a30" };
  // The one round token. Every far-view icon on the site is this disc: a soft shadow, a filled disc, the art clipped inside it, a
  // ring and a dark edge. What it stands for decides the rest: a monster's gold ring and an altar's grey one here, a champion's
  // team ring, health and gems in NovaArt.champion (js/player.js). The rim is the official visualiser's mark for the icon under
  // the pointer: a thin ring a small gap outside the token.
  //   token(c, { x, y, r, fill, ring, art: function (c, x, y, r) {}, health: 0..1, rim: colour, body: false for the rim alone, alpha })
  var TOKEN_K = { M: 0.86, A: 0.72 }; // a token's radius in tiles: 0.8 unless listed
  function token(c, o) {
    var x = o.x, y = o.y, r = o.r, lw = Math.max(1.5, r * 0.2), g = Math.max(1.5, r * 0.12), top = -Math.PI / 2;
    c.save(); if (o.alpha !== undefined) c.globalAlpha *= o.alpha;
    if (o.body !== false) {
      c.fillStyle = "rgba(0,0,0,0.35)"; c.beginPath(); c.ellipse(x + r * 0.1, y + r * 0.95, r * 0.9, r * 0.4, 0, 0, 6.3); c.fill();
      c.fillStyle = o.fill; c.beginPath(); c.arc(x, y, r, 0, 6.3); c.fill();
      if (o.art) { c.save(); c.beginPath(); c.arc(x, y, r * 0.86, 0, 6.3); c.clip(); o.art(c, x, y, r); c.restore(); }
      c.lineWidth = lw; c.strokeStyle = o.ring; c.beginPath(); c.arc(x, y, r - lw / 2, 0, 6.3); c.stroke();
      if (o.health !== undefined && o.health < 1) { c.strokeStyle = "rgba(0,0,0,0.6)"; c.beginPath(); c.arc(x, y, r - lw / 2, top, top + 6.2832 * (1 - Math.max(0, o.health))); c.stroke(); } // the ring empties clockwise from the top as health falls
      c.lineWidth = 1; c.strokeStyle = "rgba(40,25,0,0.7)"; c.beginPath(); c.arc(x, y, r, 0, 6.3); c.stroke();
    }
    if (o.rim) { c.lineWidth = g; c.strokeStyle = o.rim; c.beginPath(); c.arc(x, y, r + g * 1.5, 0, 6.3); c.stroke(); } // hovered or chosen: a rim one gap away
    c.restore();
  }
  token.HOVER = "#ff8777"; // the rim's colour under the pointer, as in the visualiser
  token.size = function (ch) { return UNITS[ch] ? TOKEN_K[ch] || 0.8 : 0; }; // the radius, in tiles, of the token the scene draws for a map letter; 0 for none
  token.CAMP = "#ffd166"; // the visualiser's highlight for a camp's sprite under the pointer
  token.sprite = function (ch) { var u = UNITS[ch]; return u ? { name: u[0], w: u[1], h: u[2], fx: u[3], fy: u[4], px: UNIT_PX, lift: ch === "A" ? 0.42 : 0 } : null; }; // the close-up sprite the scene draws for a map letter: its name in the art, its size and foot in sheet pixels, sheet pixels a tile, how high it floats in tiles
  function blur(src, w, h) { // 3x3 box blur of a tile field
    var out = new Float32Array(w * h);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var t = 0, n = 0;
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) { var nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < w && ny < h) { t += src[ny * w + nx]; n++; } }
      out[y * w + x] = t / n;
    }
    return out;
  }
  function sample(f, w, h, x, y) { // bilinear read of a tile field at tile coordinates (centres at +0.5)
    x = Math.max(0, Math.min(w - 1.001, x - 0.5)); y = Math.max(0, Math.min(h - 1.001, y - 0.5));
    var xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, i = yi * w + xi;
    return f[i] * (1 - fx) * (1 - fy) + f[i + 1] * fx * (1 - fy) + f[i + w] * (1 - fx) * fy + f[i + w + 1] * fx * fy;
  }
  function trails(m, inf) { // worn paths: the shortest walks from each spawn to every camp group and altar
    var w = m.w, h = m.h, mask = new Float32Array(w * h);
    function trace(d, x, y) {
      var guard = w * h;
      while (guard-- > 0) {
        var cur = d[y * w + x]; if (cur < 0) return; mask[y * w + x] = 1; if (cur === 0) return;
        var bx = -1, by = -1, best = cur;
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
          var nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          var v = d[ny * w + nx]; if (v >= 0 && (v < best || (v === best - 1 && dx * dy === 0))) { if (v < best || bx < 0) { best = v; bx = nx; by = ny; } }
        }
        if (bx < 0) return; x = bx; y = by;
      }
    }
    [inf.da, inf.db].forEach(function (d) {
      inf.groups.forEach(function (g) { trace(d, g.tiles[0][0], g.tiles[0][1]); });
      for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) if (m.rows[y][x] === "A") {
        var bx = -1, by = -1, best = 1e9;
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) { var nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue; var v = d[ny * w + nx]; if (v >= 0 && v < best) { best = v; bx = nx; by = ny; } }
        if (bx >= 0) trace(d, bx, by);
      }
    });
    for (var i = 0; i < mask.length; i++) { var c = m.rows[Math.floor(i / w)][i % w]; if (c === "#" || c === "o" || c === "1" || c === "2") mask[i] = 0; }
    var wide = new Float32Array(w * h); // two tiles wide before softening
    for (var y2 = 0; y2 < h; y2++) for (var x2 = 0; x2 < w; x2++) {
      var v2 = 0;
      for (var ey = 0; ey <= 1; ey++) for (var ex = 0; ex <= 1; ex++) { var qx = x2 + ex, qy = y2 + ey; if (qx < w && qy < h && mask[qy * w + qx] > v2) v2 = mask[qy * w + qx]; }
      var t2 = m.rows[y2][x2]; wide[y2 * w + x2] = t2 === "#" || t2 === "o" ? 0 : v2;
    }
    return blur(wide, w, h);
  }

  // The camera: the board lies on the ground and recedes, while walls, grass and monsters stand upright on it.
  // A ground point at flat pixel (fx, fy) and height `up` lands on screen at P.at(fx, fy, up); P.inv undoes it.
  // Measured from the official map editor (by reading its tile readout across the screen): the far edge of the board
  // is 0.725 as wide as the near edge, and a tile at the near edge is 1.27 times as tall as it is wide.
  var TILT_S = 1, TILT_C = 1.27, FAR = 0.725, P = null, composer = null, bases = {}, LOD_ZOOM = 1.25, UNIT_PX = 34.5;
  function camera(wpx, hpx, pad) {
    var F = hpx * FAR / (1 - FAR), cx = wpx / 2, Ht = hpx * TILT_C * F / (F + hpx * TILT_S);
    return { w: wpx, h: hpx, pad: pad, Ht: Ht, F: F,
      k: function (fy) { return F / (F + (hpx - fy) * TILT_S); },
      at: function (fx, fy, up) { var p = hpx - fy, k = F / (F + p * TILT_S); return [cx + (fx - cx) * k, pad + Ht - p * TILT_C * k - (up || 0) * k, k]; },
      inv: function (sx, sy) {
        var t = pad + Ht - sy; if (t < 0 || t > Ht) return null;
        var p = t * F / (TILT_C * F - t * TILT_S), k = F / (F + p * TILT_S); return [cx + (sx - cx) / k, hpx - p];
      } };
  }
  function quad(c, x0, y0, x1, y1, up) { // the ground rectangle between two flat corners, as a path on screen
    var a = P.at(x0, y0, up), b = P.at(x1, y0, up), d = P.at(x1, y1, up), e = P.at(x0, y1, up);
    c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(d[0], d[1]); c.lineTo(e[0], e[1]); c.closePath();
  }

  function draw(m, sp, seed, inf) {
    var s = Math.max(8, Math.min(32, Math.floor(1250 / Math.max(m.w, m.h)))), W = m.w, H = m.h, T = {}, k, i, X, Y, x, y, ch, px, py;
    for (k in m.theme) if (typeof m.theme[k] === "string") T[k] = rgb(m.theme[k]);
    var at = function (x, y) { return x < 0 || y < 0 || x >= W || y >= H ? " " : m.rows[y][x]; };
    var isBush = function (x, y) { return at(x, y) === "b" || inf.inb.has(y * W + x); }, HID = 0.56; // HID: how solid a monster standing in a bush is drawn

    /* 1. everything that lies flat on the ground, drawn straight down */
    var flat = document.createElement("canvas"); flat.width = W * s; flat.height = H * s;
    var c = flat.getContext("2d");
    var path = trails(m, inf), wallf = new Float32Array(W * H);
    for (i = 0; i < W * H; i++) wallf[i] = m.rows[Math.floor(i / W)][i % W] === "#" ? 1 : 0;
    var wallRaw = wallf; wallf = blur(wallf, W, H);
    var bushRaw = new Float32Array(W * H);
    for (i = 0; i < W * H; i++) bushRaw[i] = m.rows[Math.floor(i / W)][i % W] === "b" ? 1 : 0;
    inf.inb.forEach(function (ix) { bushRaw[ix] = 1; });
    var bushf = blur(bushRaw, W, H), wallSoft = blur(wallRaw, W, H);
    var Q = W * H > 5000 ? 2 : 3, g = document.createElement("canvas"); g.width = W * Q; g.height = H * Q;
    var gc = g.getContext("2d"), im = gc.createImageData(g.width, g.height), dirt = mix(T.dirtdark, [20, 14, 4], 0.3);
    for (var gy = 0; gy < g.height; gy++) for (var gx = 0; gx < g.width; gx++) {
      var tx = (gx + 0.5) / Q, ty = H - (gy + 0.5) / Q; // map space: y points up
      var n = noise(tx / 9, ty / 9, seed) * 0.65 + noise(tx / 3, ty / 3, seed + 4) * 0.35;
      var col = n > 0.5 ? mix(T.grass, T.hi, (n - 0.5) * 0.4) : mix(T.grass, T.shade, (0.5 - n) * 0.3);
      col = mix(col, T.nearwall, Math.min(0.5, sample(wallf, W, H, tx, ty) * 0.9));
      var p = sample(path, W, H, tx, ty) + (noise(tx * 1.3, ty * 1.3, seed + 8) - 0.5) * 0.12;
      p = Math.max(0, Math.min(1, (p - 0.42) / 0.26)); p = p * p * (3 - 2 * p);
      col = mix(col, dirt, p * 0.3);
      // the light comes from the front left, so walls and tall grass throw soft shadows to the right and away
      var ws = sample(wallSoft, W, H, tx - 0.42, ty - 0.16), bs = sample(bushf, W, H, tx - 0.3, ty - 0.1), bu = sample(bushf, W, H, tx, ty);
      col = mix(col, [8, 12, 6], Math.min(0.42, Math.max(0, ws - 0.12) * 0.75));
      col = mix(col, [10, 20, 12], Math.min(0.3, Math.max(0, bs - 0.15) * 0.5));
      col = mix(col, mix(T.bush, T.shade, 0.45), Math.min(0.62, Math.max(0, bu - 0.2) * 1.1)); // dark earth the grass grows from
      var gr = (hash(gx, gy, seed + 13) - 0.5) * 6 + (noise(tx * 2.2, ty * 2.2, seed + 17) - 0.5) * 10; col = [col[0] + gr, col[1] + gr, col[2] + gr * 0.7];
      var o = (gy * g.width + gx) * 4; im.data[o] = col[0]; im.data[o + 1] = col[1]; im.data[o + 2] = col[2]; im.data[o + 3] = 255;
    }
    gc.putImageData(im, 0, 0);
    c.imageSmoothingEnabled = true; c.drawImage(g, 0, 0, W * s, H * s);
    if (m.theme.flowers) for (Y = 0; Y < H; Y++) for (X = 0; X < W; X++) if (at(X, H - 1 - Y) === "." && hash(X, Y, seed + 5) < 0.02) {
      c.fillStyle = css(hash(X, Y, seed + 6) > 0.5 ? T.flowerA : T.flowerB); var f = Math.max(1.5, s / 10);
      c.fillRect(X * s + hash(X, Y, 1) * (s - f), Y * s + hash(X, Y, 2) * (s - f), f, f);
    }
    for (Y = 0; Y < H; Y++) for (X = 0; X < W; X++) {
      x = X; y = H - 1 - Y; ch = at(x, y); px = X * s; py = Y * s;
      if (ch === "1" || ch === "2") {
        var team = ch === "1" ? "70,150,255" : "255,84,74";
        c.fillStyle = "rgba(" + team + ",0.42)"; c.fillRect(px, py, s, s);
        c.fillStyle = "rgba(" + (ch === "1" ? "170,215,255" : "255,180,170") + ",0.85)";
        var r = Math.max(1, s * 0.11), cx0 = px + s / 2, cy0 = py + s / 2, q = s * 0.17;
        [[-q, 0], [q, 0], [0, -q], [0, q]].forEach(function (d) { c.beginPath(); c.arc(cx0 + d[0], cy0 + d[1], r, 0, 6.3); c.fill(); });
        c.fillStyle = "rgba(" + team + ",1)"; var e = Math.max(1.5, s * 0.1);
        if (at(x, y + 1) !== ch) c.fillRect(px, py, s, e);
        if (at(x, y - 1) !== ch) c.fillRect(px, py + s - e, s, e);
        if (at(x - 1, y) !== ch) c.fillRect(px, py, e, s);
        if (at(x + 1, y) !== ch) c.fillRect(px + s - e, py, e, s);
      } else if (ch === "A" && sp.tiles) { // the stone base the altar stands on
        c.imageSmoothingEnabled = false; var bs = s * 1.3; c.drawImage(sp.tiles, 0, 0, 29, 28, px + s / 2 - bs / 2, py + s / 2 - bs / 2, bs, bs * 28 / 29); c.imageSmoothingEnabled = true;
      }
    }
    // A soft yellow line joins the camps of one group, tile centre to tile centre, as on the website.
    c.strokeStyle = "rgba(255,214,70,0.62)"; c.lineWidth = Math.max(1.5, s * 0.13); c.lineCap = "round"; c.beginPath();
    for (Y = 0; Y < H; Y++) for (X = 0; X < W; X++) {
      y = H - 1 - Y; var gid = inf.grp[y * W + X]; if (gid < 0) continue; px = X * s + s / 2; py = Y * s + s / 2;
      if (X + 1 < W && inf.grp[y * W + X + 1] === gid) { c.moveTo(px, py); c.lineTo(px + s, py); }
      if (y + 1 < H && inf.grp[(y + 1) * W + X] === gid) { c.moveTo(px, py); c.lineTo(px, py - s); }
    }
    c.stroke();

    var pad = Math.round(s * 3.2), edge = Math.max(5, Math.round(s * 0.7));
    P = camera(W * s, H * s, pad);
    var tints = sp.shrubs ? [0, 0.5, 1].map(function (t) { // three shades, each a full set of the four blades
      var root = css(mix(T.bush, T.bushmin, 0.2)), mid = css(mix(T.bushmin, T.bushmax, 0.1 + 0.25 * t)), tip = css(mix(T.bushmax, [255, 255, 235], 0.12 * t));
      return BLADES.map(function (f) { return blade(sp.shrubs, f, root, mid, tip); });
    }) : null;
    // A bush tile is one ready-made clump of grass, stamped with a single draw. There are four clump shapes, each
    // drawn once in twelve stages of the sway at twice the needed size, so edges come out smooth and the cost of
    // a frame no longer grows with the number of blades.
    var CL = { R: 2, PH: 1, w: Math.ceil(s * 2.2) * 2, h: Math.ceil(s * 3.05) * 2, set: [], lay: [] };
    if (tints) for (var cvn = 0; cvn < 4; cvn++) {
      // the clump's blades: [x offset, depth offset, which blade, size, mirrored, shade, sway offset], back to front
      var lay = [];
      for (var bi = 0; bi < 5; bi++) lay.push([((bi + 0.5) / 5 - 0.5 + (hash(cvn, bi, 3) - 0.5) * 0.26) * 0.92, (hash(cvn, bi, 5) - 0.5) * 0.75, [0, 2, 1, 0, 2][bi],
        1.75 / 51 * (0.58 + 0.5 * hash(cvn, bi, 7)), hash(cvn, bi, 11) > 0.5 ? -1 : 1, Math.floor(hash(cvn, bi, 13) * 3), hash(cvn, bi, 9) * 1.6]);
      lay.sort(function (p, q) { return p[1] - q[1]; });
      CL.lay.push(lay);
      var stages = [];
      for (var ph = 0; ph < CL.PH; ph++) {
        var cc = document.createElement("canvas"); cc.width = CL.w; cc.height = CL.h;
        var cx2 = cc.getContext("2d"), ox = CL.w / 2, oy = CL.h - s * 0.5 * CL.R;
        cx2.imageSmoothingEnabled = true; cx2.imageSmoothingQuality = "high";
        lay.forEach(function (bd) {
          var f = BLADES[bd[2]], sc = s * CL.R * bd[3], bw = f[2] * sc, bh = f[3] * sc;
          cx2.save(); cx2.translate(ox + bd[0] * s * CL.R, oy + bd[1] * s * CL.R);
          cx2.transform(bd[4], 0, 0.06 * Math.sin(ph / CL.PH * 6.2832 + bd[6]) - bd[0] * 0.12, 1, 0, 0);
          cx2.drawImage(tints[bd[5]][bd[2]], -bw / 2, -bh, bw, bh); cx2.restore();
        });
        stages.push(cc);
      }
      CL.set.push(stages);
    }
    // Close-up clumps: the same four shapes drawn once from the blades' pixel art at the zoom you are looking at,
    // so a bush tile costs one draw however far in you are. Rebuilt only when the zoom level changes.
    var hiCls = {};
    var sharpClumps = function (scale) {
      // a few fixed sizes, each kept once built, so a smooth zoom never rebuilds clumps frame after frame
      var R = scale <= 1.25 ? 1 : scale <= 1.75 ? 1.5 : scale <= 2.5 ? 2 : scale <= 3.5 ? 3 : scale <= 5 ? 4 : 6;
      if (hiCls[R]) return hiCls[R];
      var hiCl = hiCls[R] = { R: R, w: Math.ceil(s * 2.2 * R), h: Math.ceil(s * 3.05 * R), set: [] };
      for (var v2 = 0; v2 < 4; v2++) {
        var cc2 = document.createElement("canvas"); cc2.width = hiCl.w; cc2.height = hiCl.h;
        var x2 = cc2.getContext("2d"); x2.imageSmoothingEnabled = false;
        CL.lay[v2].forEach(function (bd) {
          var f = BLADES[bd[2]], bw = Math.round(f[2] * s * R * bd[3]), bh = Math.round(f[3] * s * R * bd[3]);
          x2.save(); x2.translate(Math.round(hiCl.w / 2 + bd[0] * s * R), Math.round(hiCl.h - s * 0.5 * R + bd[1] * s * R));
          x2.transform(bd[4], 0, -bd[0] * 0.12, 1, 0, 0); x2.drawImage(tints[bd[5]][bd[2]], -bw / 2, -bh, bw, bh); x2.restore();
        });
        hiCl.set.push(cc2);
      }
      return hiCl;
    };
    var BW = W * s, BH = Math.ceil(pad + P.Ht + edge), gridCol = "rgba(" + mix(T.hi, [255, 255, 150], 0.3).map(Math.round).join(",") + ",0.5)";
    // composer(lod, phase) draws the whole scene at its base size. With a `view` it draws only what is on screen, at
    // the screen's own resolution, so shapes stay sharp however far you zoom in.
    var groundCache = null, restGround = { key: "", cv: null };
    composer = function (lod, phase, view, target) {
      var movers = 0, fill = 0, vs2 = view ? view.scale * view.scale : 1;
      var cv = target || document.createElement("canvas"), vis = [0, 0, BW, BH];
      var clip = view && view.clip; // [x, y, w, h] in screen pixels: touch nothing outside it
      if (clip) { c = cv.getContext("2d"); c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.beginPath(); c.rect(clip[0], clip[1], clip[2], clip[3]); c.clip(); c.clearRect(clip[0], clip[1], clip[2], clip[3]); }
      else { if (view) { cv.width = view.w; cv.height = view.h; } else { cv.width = BW; cv.height = BH; }
        c = cv.getContext("2d"); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height); }
      if (view) {
        c.setTransform(view.scale, 0, 0, view.scale, view.tx, view.ty);
        vis = clip ? [(clip[0] - view.tx) / view.scale, (clip[1] - view.ty) / view.scale, (clip[0] + clip[2] - view.tx) / view.scale, (clip[1] + clip[3] - view.ty) / view.scale]
          : [-view.tx / view.scale, -view.ty / view.scale, (view.w - view.tx) / view.scale, (view.h - view.ty) / view.scale];
      }
      var seen = function (p, side, above, below) { return p[0] > vis[0] - side && p[0] < vis[2] + side && p[1] > vis[1] - above && p[1] < vis[3] + below; };
      /* 2. the ground seen through the camera, one screen row at a time (kept after the first full draw and reused) */
      c.imageSmoothingEnabled = true;
      if (!view && groundCache) c.drawImage(groundCache, 0, 0);
      else if (view && view.key && restGround.key === view.key) { c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(restGround.cv, 0, 0); c.setTransform(view.scale, 0, 0, view.scale, view.tx, view.ty); }
      else {
      for (var sy = Math.max(0, Math.floor(vis[1] - pad)); sy < Math.min(P.Ht, vis[3] - pad + 1); sy++) {
        var a0 = P.inv(BW / 2, pad + sy + 1), a1 = P.inv(BW / 2, pad + sy); if (!a0 || !a1) continue;
        var kk = P.k(a0[1]), ww = BW * kk, left = (BW - ww) / 2, d0 = Math.max(left, vis[0] - 2), d1 = Math.min(left + ww, vis[2] + 2); if (d1 <= d0) continue;
        c.drawImage(flat, (d0 - left) / kk, Math.max(0, a1[1]), (d1 - d0) / kk, Math.max(0.5, a0[1] - a1[1]), d0, pad + sy, d1 - d0, 1.6);
      }
      // cut the ground to the board's true outline, so its slanted sides are smooth
      var inside = false;
      if (view) { var q0 = P.inv(vis[0], vis[1]), q1 = P.inv(vis[2], vis[1]), q2 = P.inv(vis[0], vis[3]), q3 = P.inv(vis[2], vis[3]); inside = !!(q0 && q1 && q2 && q3) && Math.min(q0[0], q2[0]) > 0 && Math.max(q1[0], q3[0]) < BW; }
      if (!inside) { c.globalCompositeOperation = "destination-in"; c.fillStyle = "#000"; quad(c, 0, 0, BW, H * s); c.fill(); c.globalCompositeOperation = "source-over"; }
      // grid lines and holes as true shapes, so they stay crisp
      c.strokeStyle = gridCol; c.lineWidth = Math.max(0.6, s / 16 * P.k(H * s * 0.5)); c.beginPath();
      for (X = 0; X <= W; X++) { var v0 = P.at(X * s, 0), v1 = P.at(X * s, H * s); if (Math.max(v0[0], v1[0]) < vis[0] || Math.min(v0[0], v1[0]) > vis[2]) continue; c.moveTo(v0[0], v0[1]); c.lineTo(v1[0], v1[1]); }
      for (Y = 0; Y <= H; Y++) { var h0 = P.at(0, Y * s), h1 = P.at(W * s, Y * s); if (h0[1] < vis[1] || h0[1] > vis[3]) continue; c.moveTo(h0[0], h0[1]); c.lineTo(h1[0], h1[1]); }
      c.stroke();
      c.fillStyle = VOID;
      for (Y = 0; Y < H; Y++) for (X = 0; X < W; X++) if (at(X, H - 1 - Y) === "o") { quad(c, X * s - 0.3, Y * s - 0.3, X * s + s + 0.3, Y * s + s + 0.3); c.fill(); }
      var pit = css(mix(T.dirtdark, [0, 0, 0], 0.5)), pit2 = css(mix(T.dirtdark, [0, 0, 0], 0.72)); // the far wall of each pit, so holes read as holes
      for (Y = 0; Y < H; Y++) for (X = 0; X < W; X++) if (at(X, H - 1 - Y) === "o") {
        if (at(X, H - Y) !== "o") { c.fillStyle = pit; quad(c, X * s - 0.3, Y * s, X * s + s + 0.3, Y * s + s * 0.34); c.fill(); c.fillStyle = pit2; quad(c, X * s - 0.3, Y * s + s * 0.34, X * s + s + 0.3, Y * s + s * 0.44); c.fill(); }
        if (at(X - 1, H - 1 - Y) !== "o" && X * s < W * s / 2) { c.fillStyle = pit2; quad(c, X * s, Y * s, X * s + s * 0.12, Y * s + s); c.fill(); }
        if (at(X + 1, H - 1 - Y) !== "o" && X * s >= W * s / 2) { c.fillStyle = pit2; quad(c, X * s + s * 0.88, Y * s, X * s + s, Y * s + s); c.fill(); }
      }
      var bl = P.at(0, H * s), br = P.at(W * s, H * s); // the slab's front edge
      c.fillStyle = css(mix(T.shade, [0, 0, 0], 0.55)); c.fillRect(bl[0], bl[1], br[0] - bl[0], edge);
      c.fillStyle = "rgba(0,0,0,0.35)"; c.fillRect(bl[0], bl[1] + edge * 0.55, br[0] - bl[0], edge * 0.45);

      if (!inside) { // the slab's shadow on the table: two soft-edged dark quads, no blur pass
        c.save(); c.globalCompositeOperation = "destination-over";
        c.fillStyle = "rgba(0,0,0,0.3)"; quad(c, -s * 0.15, s * 0.6, BW + s * 0.15, H * s + s * 1.1); c.fill();
        c.fillStyle = "rgba(0,0,0,0.18)"; quad(c, -s * 0.5, s * 0.2, BW + s * 0.5, H * s + s * 1.7); c.fill(); c.restore();
      }
      if (!view) { groundCache = document.createElement("canvas"); groundCache.width = cv.width; groundCache.height = cv.height; groundCache.getContext("2d").drawImage(cv, 0, 0); }
      else if (view.key) { var rg = restGround.cv || document.createElement("canvas"); rg.width = cv.width; rg.height = cv.height; rg.getContext("2d").drawImage(cv, 0, 0); restGround = { key: view.key, cv: rg }; }
      } // end of the ground pass

      /* 3. everything that stands up, far rows first so nearer things cover those behind */
      var wallH = s * 0.66, mid = W * s / 2, ang = (phase || 0) / FRAMES * 6.2832;
      var line = function (p0, p1, col, wdt) { c.strokeStyle = col; c.lineWidth = wdt; c.beginPath(); c.moveTo(p0[0], p0[1]); c.lineTo(p1[0], p1[1]); c.stroke(); };
      var tokens = [], colLean = [], col0 = [], foc = view && view.focus; // foc = [x, y, radius] in scene pixels
      for (X = 0; X < W; X++) { colLean.push(0.07 * Math.sin((phase || 0) / FRAMES * 6.2832 - X * 0.55)); col0.push(0.07 * Math.sin(-X * 0.55)); } // one lean per column, travelling left to right
      var leanAt = function (X2, rx, ry) { // inside a focus circle the breeze is full at the centre and fades to the resting pose at the rim
        if (!foc) return colLean[X2];
        var d = Math.min(1, Math.hypot(rx - foc[0], ry - foc[1]) / foc[2]), a2 = (1 - d * d) * (1 - d * d);
        return col0[X2] + (colLean[X2] - col0[X2]) * a2;
      };
      for (Y = 0; Y < H; Y++) {
        if (view) { var ry = P.at(BW / 2, Y * s); if (ry[1] < vis[1] - s * 4 || ry[1] > vis[3] + s * 4) continue; }
        // Walls are one connected mass. Each row is gathered into a few shapes (sides, fronts, tops, rims, joints,
        // carving) and painted with one fill or stroke apiece, which keeps a wall-heavy map cheap to draw.
        var sides = [], fronts = [], tops = [], rims = [], rims2 = [], seams = [], carves = [], lw = 1, cw2 = 1, any = false;
        for (X = 0; X < W; X++) {
          x = X; y = H - 1 - Y; if (at(x, y) !== "#") continue; px = X * s; py = Y * s;
          if (view && !seen(P.at(px, py), s * 1.3, s * 1.3, s * 1.1)) continue; // a wall block: its own tile plus its raised top
          var tl = P.at(px, py, wallH), tr = P.at(px + s, py, wallH), br2 = P.at(px + s, py + s, wallH), bl2 = P.at(px, py + s, wallH);
          var wN = at(x, y + 1) === "#", wS = at(x, y - 1) === "#", wW = at(x - 1, y) === "#", wE = at(x + 1, y) === "#";
          any = true; lw = Math.max(1, s * tl[2] * 0.06); cw2 = Math.max(0.6, s * tl[2] * 0.03);
          if (px + s <= mid && !wE) sides.push([tr, br2, P.at(px + s, py + s), P.at(px + s, py)]);
          if (px >= mid && !wW) sides.push([tl, bl2, P.at(px, py + s), P.at(px, py)]);
          if (!wS) fronts.push([bl2, br2, P.at(px + s, py + s), P.at(px, py + s)]);
          tops.push([tl, tr, br2, bl2]);
          if (wE) seams.push([tr, br2]); if (wS) seams.push([bl2, br2]);
          if (!wN) rims.push([tl, tr]); if (!wW) rims.push([tl, bl2]); if (!wE) rims.push([tr, br2]); if (!wS) rims2.push([bl2, br2]);
          if (wN && wS && wW && wE && lod !== "icons") { // an interior block: corner brackets round a centre stone
            var fine = view ? s * view.scale * tl[2] >= 9 : s * tl[2] >= 15, big = s * tl[2] >= 7;
            var rq = function (u0, v0, u1, v1) { carves.push([P.at(px + s * u0, py + s * v0, wallH), P.at(px + s * u1, py + s * v0, wallH), P.at(px + s * u1, py + s * v1, wallH), P.at(px + s * u0, py + s * v1, wallH)]); };
            if (big) rq(0.4, 0.4, 0.6, 0.6);
            if (fine) {
              [[0.18, 0.18, 1, 1], [0.82, 0.18, -1, 1], [0.18, 0.82, 1, -1], [0.82, 0.82, -1, -1]].forEach(function (q) {
                rq(Math.min(q[0], q[0] + 0.24 * q[2]), Math.min(q[1], q[1] + 0.07 * q[3]), Math.max(q[0], q[0] + 0.24 * q[2]), Math.max(q[1], q[1] + 0.07 * q[3]));
                rq(Math.min(q[0], q[0] + 0.07 * q[2]), Math.min(q[1], q[1] + 0.24 * q[3]), Math.max(q[0], q[0] + 0.07 * q[2]), Math.max(q[1], q[1] + 0.24 * q[3]));
              });
            }
          }
        }
        if (any) {
          var shapes = function (list) { c.beginPath(); for (var q = 0; q < list.length; q++) { var pp = list[q]; c.moveTo(pp[0][0], pp[0][1]); for (var r = 1; r < pp.length; r++) c.lineTo(pp[r][0], pp[r][1]); if (pp.length > 2) c.closePath(); } };
          c.lineCap = "round"; c.lineJoin = "round";
          shapes(sides); c.fillStyle = "#5a595e"; c.fill();
          shapes(fronts); c.fillStyle = "#68676c"; c.fill();
          shapes(tops); c.fillStyle = "rgb(126,125,129)"; c.fill(); c.strokeStyle = "rgb(126,125,129)"; c.lineWidth = 0.9; c.stroke();
          if (carves.length) { shapes(carves); c.fillStyle = "rgba(52,50,50,0.26)"; c.fill(); }
          shapes(seams); c.strokeStyle = "rgba(60,58,62,0.3)"; c.lineWidth = cw2; c.stroke();
          shapes(rims2); c.strokeStyle = "rgba(222,216,228,0.5)"; c.lineWidth = lw * 0.7; c.stroke();
          shapes(rims); c.strokeStyle = "rgba(222,216,228,0.8)"; c.lineWidth = lw; c.stroke();
        }
        for (X = 0; X < W; X++) { // tall grass: one ready-made clump per bush tile, each a little out of step with its neighbours
          if (!isBush(X, H - 1 - Y) || !CL.set.length) continue; px = X * s; py = Y * s;
          if (view && !seen(P.at(px, py), s * 1.5, s * 1.2, s * 3)) continue; // grass rises up to 2.6 tiles above its root
          movers++;
          var root = P.at(px + s / 2, py + s * 0.55), far2 = lod === "icons" ? 0.55 : 1, vi = Math.floor(hash(X, Y, seed + 21) * 4);
          if (view && view.scale * root[2] > 1.5) { // close up: one crisp clump per tile, leaning as a whole with the breeze
            var hi = sharpClumps(view.scale), kk2 = root[2] * far2 / hi.R;
            c.imageSmoothingEnabled = kk2 * view.scale < 0.9; // smooth only when the clump is being shrunk noticeably
            c.save(); c.translate(root[0], root[1]);
            c.transform(1, 0, leanAt(X, root[0], root[1]), 1, 0, 0); // every bush in a column leans the same: the breeze crosses the map as one wave
            c.drawImage(hi.set[vi], -hi.w * kk2 / 2, -(hi.h - s * 0.5 * hi.R) * kk2, hi.w * kk2, hi.h * kk2); fill += hi.w * kk2 * hi.h * kk2 * vs2;
            c.restore(); c.imageSmoothingEnabled = true;
          } else {
            var kc = root[2] / CL.R * far2, stage = ((Math.floor((phase || 0) / FRAMES * CL.PH) - X) % CL.PH + CL.PH) % CL.PH;
            c.drawImage(CL.set[vi][stage], root[0] - CL.w * kc / 2, root[1] - (CL.h - s * 0.5 * CL.R) * kc, CL.w * kc, CL.h * kc);
          }
        }
        for (X = 0; X < W; X++) { // monsters and altars after this row's walls and grass
          ch = at(X, H - 1 - Y); var u = UNITS[ch]; if (!u) continue;
          if (view && view.skip && view.skip[(H - 1 - Y) * W + X]) continue; // a replay hides the camps that are dead at its round
          if (view && !seen(P.at(X * s, Y * s), s * 1.7, s * 1.2, s * 2.7)) continue; // the tallest sprite stands 2.3 tiles high
          var ft = P.at(X * s + s / 2, Y * s + s * (lod === "icons" ? 0.5 : 0.84)), ku = ft[2] * s / UNIT_PX;
          if (lod === "icons") { tokens.push([ch, ft]); continue; }
          var uimg = sp.units && sp.units[ch];
          if (ch === "A") movers++;
          var lift = ch === "A" ? s * ft[2] * (0.42 + 0.09 * Math.sin(ang)) : 0; // the altar floats over its base and bobs
          var cr = Math.min(u[1] * ku * 0.5, s * ft[2] * 0.75), cg = c.createRadialGradient(ft[0], ft[1], 0, ft[0], ft[1], cr);
          cg.addColorStop(0, "rgba(0,0,0,0.5)"); cg.addColorStop(0.55, "rgba(0,0,0,0.24)"); cg.addColorStop(1, "rgba(0,0,0,0)");
          c.save(); c.translate(ft[0], ft[1]); c.transform(1.55, -0.16, 0, 0.36, cr * 0.45, -cr * 0.05); c.translate(-ft[0], -ft[1]); c.fillStyle = cg; c.beginPath(); c.arc(ft[0], ft[1], cr, 0, 6.3); c.fill(); c.restore();
          if (uimg) { c.imageSmoothingEnabled = false; if (inf.inb.has((H - 1 - Y) * W + X)) c.globalAlpha = HID; c.drawImage(uimg, ft[0] - u[3] * ku, ft[1] - lift - u[4] * ku, u[1] * ku, u[2] * ku); c.globalAlpha = 1; c.imageSmoothingEnabled = true; fill += u[1] * ku * u[2] * ku * vs2; }
          var camp = CAMP[ch];
          if (camp) { // what the camp pays, as the game's small gem and gold markers in front of it
            var TP = s * ft[2], mk = TP * 0.4, both = camp[4] && camp[5]; c.imageSmoothingEnabled = false;
            if (camp[5] && sp.gem) c.drawImage(sp.gem, ft[0] - (both ? TP * 0.12 : 0) - mk / 2, ft[1] - TP * (both ? 0.24 : 0.27) - mk / 2, mk, mk);
            if (camp[4] && sp.gold) c.drawImage(sp.gold, ft[0] + (both ? TP * 0.14 : 0) - mk / 2, ft[1] - TP * (both ? 0.05 : 0.27) - mk / 2, mk, mk);
            c.imageSmoothingEnabled = true;
          }
        }
      }
      tokens.forEach(function (tk) { // far away: the round token with the game's icon, gold-ringed for a monster and grey for an altar
        var ch2 = tk[0], ft2 = tk[1], rad = s * token.size(ch2) * ft2[2], ic = sp.icons && sp.icons[ch2];
        token(c, { x: ft2[0], y: ft2[1] - rad * 0.25, r: rad, fill: RING[ch2], ring: ch2 === "A" ? "#8d8d96" : "#f5b61f",
          art: ic ? function (c2, x, y, r) { var z = r * (ch2 === "g" || ch2 === "d" ? 2.05 : ch2 === "A" ? 1.5 : 1.42); c2.imageSmoothingEnabled = false; c2.drawImage(ic, x - z / 2, y - z / 2, z, z); } : null });
        if (ic) c.imageSmoothingEnabled = true;
      });
      if (clip) c.restore();
      composer.movers = movers; composer.fill = fill / 1e6; // millions of pixels painted over the ground
      return cv;
    };
    bases = {};

    /* ---- the same scene as quads for the graphics card (used whenever WebGL is available) ---- */
    glPending = null;
    if (GLR && tints) glPending = (function () {
      var pot = function (n) { var p = 1; while (p < n) p *= 2; return p; };
      var pm = function (c3, a) { return [c3[0] / 255 * a, c3[1] / 255 * a, c3[2] / 255 * a, a]; }, ONE = [1, 1, 1, 1];
      // ground picture in a power-of-two canvas, its edges repeated outward so the board's rim does not darken, plus a white corner
      var FW = flat.width, FH = flat.height, gw = pot(FW + 12), gh = pot(FH + 4), gcv = document.createElement("canvas"); gcv.width = gw; gcv.height = gh;
      var gx = gcv.getContext("2d"); gx.drawImage(flat, 0, 0); gx.drawImage(flat, FW - 1, 0, 1, FH, FW, 0, 2, FH); gx.drawImage(flat, 0, FH - 1, FW, 1, 0, FH, FW, 2);
      gx.fillStyle = "#fff"; gx.fillRect(FW + 4, 0, 8, 8);
      var GW = [(FW + 7) / gw, 3 / gh, (FW + 9) / gw, 5 / gh], G = new NovaGL.Batch();
      var tl0 = P.at(0, 0), tr0 = P.at(BW, 0), bl = P.at(0, H * s), br = P.at(BW, H * s);
      G.quad([tl0[0] - s * 0.5, tl0[1] + s * 0.2], [tr0[0] + s * 0.5, tr0[1] + s * 0.2], [br[0] + s * 0.5, br[1] + s * 1.7], [bl[0] - s * 0.5, bl[1] + s * 1.7], GW, [0, 0, 0, 0.18]);
      G.quad([tl0[0] - s * 0.15, tl0[1] + s * 0.6], [tr0[0] + s * 0.15, tr0[1] + s * 0.6], [br[0] + s * 0.15, br[1] + s * 1.1], [bl[0] - s * 0.15, bl[1] + s * 1.1], GW, [0, 0, 0, 0.3]);
      G.rect(bl[0], bl[1], br[0], bl[1] + edge, GW, pm(mix(T.shade, [0, 0, 0], 0.55), 1)); G.rect(bl[0], bl[1] + edge * 0.55, br[0], bl[1] + edge, GW, pm(mix(T.shade, [0, 0, 0], 0.72), 1));
      for (Y = 0; Y < H; Y++) G.quad(P.at(0, Y * s), P.at(BW, Y * s), P.at(BW, (Y + 1) * s), P.at(0, (Y + 1) * s), [0.5 / gw, (Y * s + 0.5) / gh, (FW - 0.5) / gw, ((Y + 1) * s - 0.5) / gh], ONE);
      var gcol = pm(mix(T.hi, [255, 255, 150], 0.3), 0.5), gwid = Math.max(0.6, s / 17);
      for (X = 0; X <= W; X++) G.line(P.at(X * s, 0), P.at(X * s, H * s), gwid * 0.86, GW, gcol);
      for (Y = 0; Y <= H; Y++) G.line(P.at(0, Y * s), P.at(BW, Y * s), gwid * P.k(Y * s), GW, gcol);
      var tq = function (B, x0, y0, x1, y1, uv, col) { B.quad(P.at(x0, y0), P.at(x1, y0), P.at(x1, y1), P.at(x0, y1), uv, col); };
      var voidc = pm(rgb(VOID), 1), pitA = pm(mix(T.dirtdark, [0, 0, 0], 0.5), 1), pitB = pm(mix(T.dirtdark, [0, 0, 0], 0.72), 1);
      for (Y = 0; Y < H; Y++) for (X = 0; X < W; X++) if (at(X, H - 1 - Y) === "o") {
        tq(G, X * s - 0.3, Y * s - 0.3, X * s + s + 0.3, Y * s + s + 0.3, GW, voidc);
        if (at(X, H - Y) !== "o") { tq(G, X * s - 0.3, Y * s, X * s + s + 0.3, Y * s + s * 0.34, GW, pitA); tq(G, X * s - 0.3, Y * s + s * 0.34, X * s + s + 0.3, Y * s + s * 0.44, GW, pitB); }
        if (at(X - 1, H - 1 - Y) !== "o" && X * s < W * s / 2) tq(G, X * s, Y * s, X * s + s * 0.12, Y * s + s, GW, pitB);
        if (at(X + 1, H - 1 - Y) !== "o" && X * s >= W * s / 2) tq(G, X * s + s * 0.88, Y * s, X * s + s, Y * s + s, GW, pitB);
      }
      // one picture holding every sprite: packed left to right in rows
      var AS = 2048, acv = document.createElement("canvas"); acv.width = acv.height = AS;
      var ax = acv.getContext("2d"), cxp = 2, cyp = 2, rowH = 0, over = false; ax.imageSmoothingEnabled = false;
      var put = function (w, h, fn) {
        w = Math.ceil(w); h = Math.ceil(h); if (cxp + w + 2 > AS) { cxp = 2; cyp += rowH + 2; rowH = 0; } if (cyp + h + 2 > AS) over = true;
        var x0 = cxp, y0 = cyp; ax.save(); ax.translate(x0, y0); ax.beginPath(); ax.rect(0, 0, w, h); ax.clip(); fn(ax, w, h); ax.restore(); cxp += w + 2; rowH = Math.max(rowH, h);
        return [(x0 + 0.5) / AS, (y0 + 0.5) / AS, (x0 + w - 0.5) / AS, (y0 + h - 0.5) / AS];
      };
      var WH = put(8, 8, function (c2) { c2.fillStyle = "#fff"; c2.fillRect(0, 0, 8, 8); }); WH = [WH[0] + 2 / AS, WH[1] + 2 / AS, WH[2] - 2 / AS, WH[3] - 2 / AS];
      var DISC = put(64, 64, function (c2) { var g2 = c2.createRadialGradient(32, 32, 0, 32, 32, 32); g2.addColorStop(0, "rgba(0,0,0,1)"); g2.addColorStop(0.55, "rgba(0,0,0,0.48)"); g2.addColorStop(1, "rgba(0,0,0,0)"); c2.fillStyle = g2; c2.fillRect(0, 0, 64, 64); });
      var CARVE = put(96, 96, function (c2) { // an interior wall block: corner brackets round a centre stone
        c2.fillStyle = "rgb(126,125,129)"; c2.fillRect(0, 0, 96, 96); c2.fillStyle = "rgba(52,50,50,0.3)"; var r2 = function (u0, v0, u1, v1) { c2.fillRect(u0 * 96, v0 * 96, (u1 - u0) * 96, (v1 - v0) * 96); };
        r2(0.4, 0.4, 0.6, 0.6);
        [[0.18, 0.18, 1, 1], [0.82, 0.18, -1, 1], [0.18, 0.82, 1, -1], [0.82, 0.82, -1, -1]].forEach(function (q) {
          r2(Math.min(q[0], q[0] + 0.24 * q[2]), Math.min(q[1], q[1] + 0.07 * q[3]), Math.max(q[0], q[0] + 0.24 * q[2]), Math.max(q[1], q[1] + 0.07 * q[3]));
          r2(Math.min(q[0], q[0] + 0.07 * q[2]), Math.min(q[1], q[1] + 0.24 * q[3]), Math.max(q[0], q[0] + 0.07 * q[2]), Math.max(q[1], q[1] + 0.24 * q[3]));
        });
        [[0.46, 0.07, 0.54, 0.12], [0.46, 0.88, 0.54, 0.93], [0.07, 0.46, 0.12, 0.54], [0.88, 0.46, 0.93, 0.54]].forEach(function (q) { r2(q[0], q[1], q[2], q[3]); });
      });
      var RA = Math.max(1, Math.min(4, Math.floor(400 / (s * 3.05)))), CLW = s * 2.2, CLH = s * 3.05, UVC = [];
      for (var v3 = 0; v3 < 4; v3++) UVC.push(put(CLW * RA, CLH * RA, function (c2, w2, h2) {
        CL.lay[v3].forEach(function (bd) {
          var f = BLADES[bd[2]], bw = Math.round(f[2] * s * RA * bd[3]), bh = Math.round(f[3] * s * RA * bd[3]);
          c2.save(); c2.translate(Math.round(w2 / 2 + bd[0] * s * RA), Math.round(h2 - s * 0.5 * RA + bd[1] * s * RA));
          c2.transform(bd[4], 0, -bd[0] * 0.12, 1, 0, 0); c2.drawImage(tints[bd[5]][bd[2]], -bw / 2, -bh, bw, bh); c2.restore();
        });
      }));
      var UVU = {}, UVT = {}, US = 4;
      Object.keys(UNITS).forEach(function (k2) {
        var u2 = UNITS[k2];
        UVU[k2] = put(u2[1] * US, u2[2] * US, function (c2, w2, h2) { if (sp.units[k2]) c2.drawImage(sp.units[k2], 0, 0, w2, h2); });
        UVT[k2] = put(112, 112, function (c2) { // the round token shown from far away: a thick bright ring, a dark edge, a shadow under it
          var rad = 44, icx = 56, icy = 50, ic = sp.icons && sp.icons[k2], altar = k2 === "A";
          c2.imageSmoothingEnabled = true;
          c2.fillStyle = "rgba(0,0,0,0.45)"; c2.beginPath(); c2.ellipse(icx + 3, icy + 44, 42, 15, 0, 0, 6.3); c2.fill();
          c2.fillStyle = "#1b1410"; c2.beginPath(); c2.arc(icx, icy, rad + 3, 0, 6.3); c2.fill();
          c2.fillStyle = altar ? "#b9b9c4" : "#ffc21f"; c2.beginPath(); c2.arc(icx, icy, rad, 0, 6.3); c2.fill();
          c2.fillStyle = altar ? "#e6e6ee" : "#ffe27a"; c2.beginPath(); c2.arc(icx, icy - 3, rad - 4, 3.3, 6.1); c2.arc(icx, icy + 2, rad - 3, 6.1, 3.3, true); c2.fill(); // a highlight on the upper rim
          c2.fillStyle = "#1b1410"; c2.beginPath(); c2.arc(icx, icy, rad * 0.8, 0, 6.3); c2.fill();
          c2.fillStyle = RING[k2]; c2.beginPath(); c2.arc(icx, icy, rad * 0.76, 0, 6.3); c2.fill();
          if (ic) { var z2 = rad * (k2 === "g" || k2 === "d" ? 1.75 : altar ? 1.32 : 1.25); c2.imageSmoothingEnabled = false; c2.save(); c2.beginPath(); c2.arc(icx, icy, rad * 0.76, 0, 6.3); c2.clip(); c2.drawImage(ic, icx - z2 / 2, icy - z2 / 2, z2, z2); c2.restore(); }
        });
      });
      var UGEM = put(64, 64, function (c2) { if (sp.gem) c2.drawImage(sp.gem, 0, 0, 64, 64); }), UGOLD = put(64, 64, function (c2) { if (sp.gold) c2.drawImage(sp.gold, 0, 0, 64, 64); });
      if (over) return null;
      // the window mask: white where something stands, so grass in front of it can turn see-through
      var mcv = document.createElement("canvas"); mcv.width = Math.ceil(BW / 2); mcv.height = Math.ceil(BH / 2);
      var mx2 = mcv.getContext("2d"); mx2.fillStyle = "#000"; mx2.fillRect(0, 0, mcv.width, mcv.height); mx2.globalCompositeOperation = "lighter";
      var Sb = new NovaGL.Batch(), toks = [], movers = 0, wallH = s * 0.66, mid = W * s / 2;
      var SIDE = pm(rgb("#5a595e"), 1), FRONT = pm(rgb("#68676c"), 1), TOP = pm([126, 125, 129], 1), SEAM = pm([60, 58, 62], 0.3), RIM = pm([222, 216, 228], 0.8), RIM2 = pm([222, 216, 228], 0.5);
      for (Y = 0; Y < H; Y++) {
        var lines = [];
        for (var pass = 0; pass < 2; pass++) for (X = 0; X < W; X++) {
          x = X; y = H - 1 - Y; if (at(x, y) !== "#") continue; px = X * s; py = Y * s;
          var tl = P.at(px, py, wallH), tr = P.at(px + s, py, wallH), br2 = P.at(px + s, py + s, wallH), bl2 = P.at(px, py + s, wallH);
          var wN = at(x, y + 1) === "#", wS = at(x, y - 1) === "#", wW = at(x - 1, y) === "#", wE = at(x + 1, y) === "#";
          if (pass === 0) {
            if (px + s <= mid && !wE) Sb.quad(tr, br2, P.at(px + s, py + s), P.at(px + s, py), WH, SIDE);
            if (px >= mid && !wW) Sb.quad(tl, bl2, P.at(px, py + s), P.at(px, py), WH, SIDE);
            if (!wS) Sb.quad(bl2, br2, P.at(px + s, py + s), P.at(px, py + s), WH, FRONT);
            continue;
          }
          if (wN && wS && wW && wE) Sb.quad(tl, tr, br2, bl2, CARVE, ONE); else Sb.quad(tl, tr, br2, bl2, WH, TOP);
          var lw = Math.max(0.8, s * tl[2] * 0.06);
          if (wE) lines.push([tr, br2, lw * 0.5, SEAM]); if (wS) lines.push([bl2, br2, lw * 0.5, SEAM]);
          if (!wN) lines.push([tl, tr, lw, RIM]); if (!wW) lines.push([tl, bl2, lw, RIM]); if (!wE) lines.push([tr, br2, lw, RIM]); if (!wS) lines.push([bl2, br2, lw * 0.7, RIM2]);
        }
        lines.forEach(function (l) { Sb.line(l[0], l[1], l[2], WH, l[3]); });
        for (X = 0; X < W; X++) { // grass: one quad a tile; the graphics card leans it
          if (!isBush(X, H - 1 - Y)) continue; movers++;
          var root = P.at(X * s + s / 2, Y * s + s * 0.55), kg = root[2], gw2 = CLW * kg, y1 = root[1] + s * 0.5 * kg, y0 = y1 - CLH * kg, x0 = root[0] - gw2 / 2;
          Sb.quad([x0, y0], [x0 + gw2, y0], [x0 + gw2, y1], [x0, y1], UVC[Math.floor(hash(X, Y, seed + 21) * 4)], ONE, [root[1] - y0, root[1] - y0, root[1] - y1, root[1] - y1], X, 0, 2);
        }
        for (X = 0; X < W; X++) { // monsters and altars
          ch = at(X, H - 1 - Y); var u = UNITS[ch]; if (!u) continue;
          var ft = P.at(X * s + s / 2, Y * s + s * 0.84), ku = ft[2] * s / UNIT_PX, uw = u[1] * ku, uh = u[2] * ku, lift = ch === "A" ? s * ft[2] * 0.42 : 0;
          var cr = Math.min(uw * 0.5, s * ft[2] * 0.75), scx = ft[0] + cr * 0.45, scy = ft[1] - cr * 0.05;
          var hid = inf.inb.has((H - 1 - Y) * W + X); // standing in a bush: drawn see-through, as the website does, with its markers left solid
          Sb.quad([scx - cr * 1.55, scy - cr * 0.36 - cr * 0.16], [scx + cr * 1.55, scy - cr * 0.36 + cr * 0.16 - cr * 0.32], [scx + cr * 1.55, scy + cr * 0.36 - cr * 0.16], [scx - cr * 1.55, scy + cr * 0.36 + cr * 0.16], DISC, [0, 0, 0, hid ? 0.22 : 0.5], null, 0, 0, 1);
          var ux = ft[0] - u[3] * ku, uy = ft[1] - lift - u[4] * ku;
          Sb.quad([ux, uy], [ux + uw, uy], [ux + uw, uy + uh], [ux, uy + uh], UVU[ch], hid ? [HID, HID, HID, HID] : ONE, null, X, ch === "A" ? s * ft[2] * 0.09 : 0, 1);
          if (ch === "A") movers++;
          var camp = CAMP[ch];
          if (camp) {
            var TP = s * ft[2], mk = TP * 0.4, both = camp[4] && camp[5], gxm = ft[0] - (both ? TP * 0.12 : 0) - mk / 2, my = ft[1] - TP * (both ? 0.24 : 0.27) - mk / 2, dxm = ft[0] + (both ? TP * 0.14 : 0) - mk / 2, dym = ft[1] - TP * (both ? 0.05 : 0.27) - mk / 2;
            if (camp[5]) Sb.quad([gxm, my], [gxm + mk, my], [gxm + mk, my + mk], [gxm, my + mk], UGEM, ONE, null, 0, 0, 1);
            if (camp[4]) Sb.quad([dxm, dym], [dxm + mk, dym], [dxm + mk, dym + mk], [dxm, dym + mk], UGOLD, ONE, null, 0, 0, 1);
          }
          var mr = hid ? 0 : Math.max(uw, uh) * 0.5, mcx = ft[0] / 2, mcy = (ft[1] - lift - uh * 0.45) / 2, mg = mx2.createRadialGradient(mcx, mcy, 0, mcx, mcy, Math.max(1, mr / 2));
          if (mr) { mg.addColorStop(0, "#fff"); mg.addColorStop(0.55, "#fff"); mg.addColorStop(1, "#000"); mx2.fillStyle = mg; mx2.beginPath(); mx2.arc(mcx, mcy, mr / 2, 0, 6.3); mx2.fill(); }
          var ftk = P.at(X * s + s / 2, Y * s + s * 0.5);
          toks.push([[ftk[0], ftk[1] - s * ftk[2] * 0.2], s * (ch === "M" ? 1.0 : ch === "A" ? 0.78 : 0.88) * ftk[2], UVT[ch]]);
        }
      }
      toks.forEach(function (t2) { Sb.token(t2[0], t2[1], t2[2], [56 / 44, 50 / 44, 56 / 44, 62 / 44]); }); // tokens last: over everything, far view only
      return { ground: G, standing: Sb, groundTex: gcv, atlas: acv, mask: mcv, w: BW, h: BH, movers: movers };
    })();
  }

  /* ---- interaction: hover, groups, overlays ---- */
  var CAMP = { w: ["Wolf", 1350, 20, 3, 40, 4, 40], e: ["Elk", 2400, 60, 4, 90, 15, 60], L: ["Golem", 5000, 120, 4, 160, 36, 80], g: ["Gem cluster", 120, 0, 0, 0, 7, 50], d: ["Gold cluster", 120, 0, 0, 20, 0, 50], M: ["Monolith", 20000, 200, 5, 300, 200, 150] };
  var TILE = { ".": "Open ground", "#": "Wall: blocks movement and sight", o: "Hole: no walking, but dashes cross it and sight passes", b: "Bush: hides whoever stands in it", A: "Altar: tribute gems from an adjacent tile", "1": "Team A spawn: heals and sells items", "2": "Team B spawn: heals and sells items" };
  function analyse(m) {
    var w = m.w, h = m.h, grp = new Int16Array(w * h).fill(-1), groups = [], x, y;
    var ch = function (x, y) { return x < 0 || y < 0 || x >= w || y >= h ? "#" : m.rows[y][x]; };
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      if (!CAMP[ch(x, y)] || grp[y * w + x] >= 0) continue;
      var g = { tiles: [], gems: 0, gold: 0, resp: 0, hp: 0 }, st = [[x, y]]; grp[y * w + x] = groups.length;
      while (st.length) {
        var p = st.pop(), c = CAMP[ch(p[0], p[1])]; g.tiles.push(p); g.gold += c[4]; g.gems += c[5]; g.resp = Math.max(g.resp, c[6]); g.hp += c[1];
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
          var nx = p[0] + d[0], ny = p[1] + d[1];
          if (CAMP[ch(nx, ny)] && grp[ny * w + nx] < 0) { grp[ny * w + nx] = groups.length; st.push([nx, ny]); }
        });
      }
      groups.push(g);
    }
    function walk(own, foe) { // steps from a spawn, moving in 8 directions; walls, holes, altars and the enemy spawn block
      var d = new Int16Array(w * h).fill(-1), q = [], i = 0;
      for (y = 0; y < h; y++) for (x = 0; x < w; x++) if (ch(x, y) === own) { d[y * w + x] = 0; q.push(x, y); }
      while (i < q.length) {
        var cx = q[i++], cy = q[i++], dc = d[cy * w + cx];
        for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) {
          var nx = cx + dx, ny = cy + dy, t = ch(nx, ny);
          if (t === "#" || t === "o" || t === "A" || t === foe || d[ny * w + nx] >= 0) continue;
          d[ny * w + nx] = dc + 1; q.push(nx, ny);
        }
      }
      return d;
    }
    var standing = []; // monsters, altars and grass, nearest row first, for pointing at them directly
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) { var t0 = ch(x, y); if (UNITS[t0] || t0 === "b") standing.push([x, y, t0]); }
    var da = walk("1", "2"), db = walk("2", "1"), max = 1;
    for (var i = 0; i < da.length; i++) if (da[i] > max) max = da[i];
    var inb = new Set(); (m.inbush || []).forEach(function (q) { inb.add(q[1] * w + q[0]); }); // camps that stand on a bush tile
    return { grp: grp, groups: groups, da: da, db: db, max: max, standing: standing, inb: inb };
  }
  var GLR = null, glOn = false, glPending = null, glRaf = 0, glMovers = 0, glBase = null, glLast = 0, glEma = 16, glSeen = 0;
  var LOD_PX = 28; // a tile must be this many pixels wide before tokens give way to the real sprites
  function tilePx() { var cv = $("mp-canvas"), b = glOn ? glBase : base; if (!b || !shown || !cv.clientWidth) return 0; return b.width / shown.w * Math.min(cv.clientWidth / b.width, cv.clientHeight / b.height) * V.z; }
  function lodNow() { return tilePx() >= LOD_PX ? "sprites" : "icons"; }
  // Drawing resolution follows the machine. It starts from the screen's own pixel density (up to 3x on a strong
  // machine, 1.5x on one that reports little memory or few cores) and then follows the measured frame time: slow
  // frames step the resolution down, a steady run of fast frames steps it back up. Only a machine that is still slow at
  // the lowest step has the grass animation switched off.
  var weak = (navigator.deviceMemory && navigator.deviceMemory <= 4) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);
  var Q_MAX = Math.min(weak ? 1.5 : 3, window.devicePixelRatio || 1), Q_MIN = Math.min(0.75, Q_MAX), glQ = Q_MAX, glFast = 0;
  function glView() { // where the scene sits on screen, in device pixels
    var fr = $("mp-frame"), cv = $("mp-canvas"), fw = fr.clientWidth, fh = fr.clientHeight, bw = cv.clientWidth, bh = cv.clientHeight; if (!glBase || !fw || !bw) return null;
    var dpr = glQ, fit = Math.min(bw / glBase.width, bh / glBase.height);
    return { w: Math.round(fw * dpr), h: Math.round(fh * dpr), scale: V.z * fit * dpr, tx: (V.x + V.z * (cv.offsetLeft + (bw - glBase.width * fit) / 2)) * dpr, ty: (V.y + V.z * (cv.offsetTop + (bh - glBase.height * fit) / 2)) * dpr };
  }
  function glFrame(now) { // one frame on the graphics card: the whole scene, at the current zoom, every time
    glRaf = 0; if (!glOn || !shown) return;
    var v = glView(); if (!v) return;
    var moving = breeze && !STILL;
    if (glLast && moving) { var dt = now - glLast; glEma = glEma * 0.9 + Math.min(dt, 200) * 0.1; if (++glSeen > 40) {
        if (glEma > 26 && glQ > Q_MIN) { glQ = Math.max(Q_MIN, glQ * 0.8); glSeen = 0; glEma = 16; glFast = 0; v = glView(); drawMarks(v); } // too slow: draw fewer pixels first
        else if (glEma > 42) { glSeen = 0; glEma = 16; glLast = 0; return setBreeze(false, "Turned off because this device was struggling to animate it. Click to turn it back on."); }
        else if (glEma < 13 && glQ < Q_MAX && ++glFast > 240) { glQ = Math.min(Q_MAX, glQ * 1.15); glSeen = 0; glFast = 0; v = glView(); drawMarks(v); } // plenty to spare: sharpen up again
      } }
    glLast = moving ? now : 0;
    if (!GLR.render(v, now / 1000, lodNow() === "icons", moving)) { glOn = false; return render(); } // the card dropped the context: fall back to plain drawing
    if (moving && glMovers && !document.hidden && document.getElementById("maps").classList.contains("active")) glRaf = requestAnimationFrame(glFrame);
  }
  function glKick() { if (glOn && !glRaf) glRaf = requestAnimationFrame(glFrame); }
  var ovl = null, ovlKey = "", shownLod = "", FRAMES = 6, STEP = 150;
  var STILL = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  function overlays(m) { // the two optional layers, rebuilt only when a toggle or the map changes
    var pf = $("mp-heat").checked ? pathField() : null, heat = !!pf;
    var key = [heat, $("mp-reach").checked, base.width, base.height, m.seed, m.name, pf ? pf.key : ""].join("|");
    if (ovl && key === ovlKey) return ovl;
    ovlKey = key; ovl = document.createElement("canvas"); ovl.width = base.width; ovl.height = base.height;
    var c = ovl.getContext("2d"), s = P.w / m.w, x, y, t;
    c.save(); quad(c, 0, 0, P.w, P.h); c.clip();
    // the walk field is drawn as arrows and numbers in marks(): no shading over the map
    if ($("mp-reach").checked) for (y = 0; y < m.h; y++) for (x = 0; x < m.w; x++) {
      t = CAMP[m.rows[y][x]]; if (!t || !t[3]) continue;
      c.fillStyle = "rgba(255,70,60,0.16)"; quad(c, (x - t[3]) * s, (m.h - 1 - y - t[3]) * s, (x + t[3] + 1) * s, (m.h - y + t[3]) * s); c.fill();
    }
    c.restore();
    return ovl;
  }
  function marks(c, m) { // the optional layers and the hover or pinned tile, in scene coordinates
    var s = P.w / m.w, t;
    if ($("mp-heat").checked || $("mp-reach").checked) c.drawImage(overlays(m), 0, 0);
    var pf = $("mp-heat").checked ? pathField() : null;
    if (pf) {
      var tp2 = tilePx(), T2 = c.getTransform(), cw = c.canvas.width, chh2 = c.canvas.height, nums = tp2 >= 24, small = tp2 < 30, x, y, w2 = m.w, KCOL = ["#ffffff", "#4de3ff", "#ff8be0"];
      var seen = function (q) { var sx = T2.a * q[0] + T2.e, sy = T2.d * q[1] + T2.f, mg = 40; return sx > -mg && sy > -mg && sx < cw + mg && sy < chh2 + mg; };
      var ctr = function (t) { var tx = t % w2, ty = (t - tx) / w2; return P.at(tx * s + s / 2, (m.h - 1 - ty) * s + s / 2); };
      for (var kd = nums && small ? 1 : 0; kd < 3; kd++) { // (with small numbers on show, only dashes and hops keep their arrows)
        // every tile points at where it goes next: white a step, blue a dash, pink a crystal hop
        c.strokeStyle = KCOL[kd]; c.lineJoin = c.lineCap = "round"; c.beginPath(); var lwA = 0;
        for (var ti = 0; ti < pf.first.length; ti++) {
          if (pf.first[ti] < 0 || pf.how[ti] !== kd) continue; var a0 = ctr(ti); if (!seen(a0)) continue; var b1 = ctr(pf.first[ti]);
          var far2 = Math.max(Math.abs(pf.first[ti] % w2 - ti % w2), Math.abs(Math.floor(pf.first[ti] / w2) - Math.floor(ti / w2))) || 1, b0 = [a0[0] + (b1[0] - a0[0]) / far2, a0[1] + (b1[1] - a0[1]) / far2];
          var t0 = nums ? 0.27 : -0.2, t1 = nums ? 0.47 : 0.3, ax = a0[0] + (b0[0] - a0[0]) * t0, ay = a0[1] + (b0[1] - a0[1]) * t0, bx = a0[0] + (b0[0] - a0[0]) * t1, by = a0[1] + (b0[1] - a0[1]) * t1;
          var ln = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / ln, uy = (by - ay) / ln, hd = Math.max(ln * 0.5, s * a0[2] * 0.11); lwA = Math.max(lwA, s * a0[2] * (kd ? 0.085 : 0.055));
          c.moveTo(ax, ay); c.lineTo(bx, by); c.moveTo(bx - hd * (ux - uy * 0.7), by - hd * (uy + ux * 0.7)); c.lineTo(bx, by); c.lineTo(bx - hd * (ux + uy * 0.7), by - hd * (uy - ux * 0.7));
        }
        c.lineWidth = Math.max(0.8, lwA) * 2.4; var kc = c.strokeStyle; c.strokeStyle = "rgba(0,0,0,0.5)"; c.stroke(); // a dark edge, so an arrow reads on any ground
        c.lineWidth = Math.max(0.8, lwA); c.strokeStyle = kc; c.stroke();
      }
      if (nums) { // close up: the number stored on each tile
        c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = "#fff"; c.strokeStyle = "rgba(0,0,0,0.7)";
        for (y = 0; y < m.h; y++) for (x = 0; x < m.w; x++) {
          var dv = pf.d[y * m.w + x]; if (dv < 0 || (dv === 0 && CAMP[m.rows[y][x]])) continue; var q0 = ctr(y * m.w + x); if (!seen(q0)) continue;
          var fs = s * q0[2] * (dv > 99 ? 0.26 : 0.32) * (small ? 1.3 : 1); c.font = "600 " + fs + "px 'IBM Plex Mono', monospace"; c.lineWidth = fs * 0.22; c.strokeText(dv, q0[0], q0[1]); c.fillText(dv, q0[0], q0[1]);
        }
      }
      var hs = hover, thin = Math.min(1, 22 / Math.max(1, tp2));
      var trips = hs && pf.d[hs.y * m.w + hs.x] > 0 ? [[hs, "rgba(0,0,0,0.5)"]] : [[pf.starts[0], "rgba(40,120,255,0.75)"], [pf.starts[1], "rgba(255,70,55,0.75)"]]; // the hovered trip, else one from each spawn
      trips.forEach(function (tr) { if (!tr[0]) return; var segs = pf.route(tr[0].y * m.w + tr[0].x);
        [0, 1].forEach(function (pass) { segs.forEach(function (sg) {
          var p0 = ctr(sg[0]), p1 = ctr(sg[1]); c.lineCap = "round"; c.setLineDash(sg[2] === 2 && pass ? [s * 0.3 * thin, s * 0.3 * thin] : []);
          c.strokeStyle = pass ? ["rgba(255,255,255,0.92)", "#4de3ff", "#ff8be0"][sg[2]] : tr[1]; c.lineWidth = Math.max(2 * thin, s * (pass ? 0.14 : 0.34) * thin * (sg[2] && pass ? 1.25 : 1));
          c.beginPath(); c.moveTo(p0[0], p0[1]); c.lineTo(p1[0], p1[1]); c.stroke();
        }); });
      });
      c.setLineDash([]);
    }
    var mark = function (at, isPin) {
    var fy = (m.h - 1 - at.y) * s, g = info.grp[at.y * m.w + at.x];
    if (g >= 0) {
      c.fillStyle = "rgba(255,210,63,0.28)";
      info.groups[g].tiles.forEach(function (p) { quad(c, p[0] * s, (m.h - 1 - p[1]) * s, p[0] * s + s, (m.h - p[1]) * s); c.fill(); });
      t = CAMP[m.rows[at.y][at.x]];
      if (t[3]) { c.setLineDash([s / 3, s / 4]); c.strokeStyle = "#ff5a4a"; c.lineWidth = Math.max(2, s / 8); quad(c, (at.x - t[3]) * s, fy - t[3] * s, (at.x + t[3] + 1) * s, fy + (t[3] + 1) * s); c.stroke(); c.setLineDash([]); }
    }
    var chh = m.rows[at.y][at.x], line = isPin ? "#ffd23f" : "rgba(255,255,255,0.95)";
    if (shownLod === "icons" && UNITS[chh]) { // far view: ring the token itself
      var tk = P.at(at.x * s + s / 2, fy + s * 0.5), gv = glOn ? glView() : null;
      var tr2 = Math.max(s * (chh === "M" ? 1.0 : chh === "A" ? 0.78 : 0.88) * tk[2], gv ? 13 * (gv.w / $("mp-frame").clientWidth) / gv.scale : 0);
      c.strokeStyle = line; c.lineWidth = Math.max(1.5, tr2 * 0.16); c.beginPath(); c.arc(tk[0], tk[1] - s * tk[2] * 0.2, tr2 * 1.12, 0, 6.3); c.stroke();
    } else {
      var up = chh === "#" ? s * 0.66 : 0; // a wall is outlined on its raised top
      c.fillStyle = "rgba(255,255,255," + (up ? 0.22 : 0.14) + ")"; quad(c, at.x * s, fy, at.x * s + s, fy + s, up); c.fill();
      c.strokeStyle = line; c.lineWidth = Math.max(1.5, s / (isPin ? 7 : 11)); c.stroke();
    }
      };
    if (pin) mark(pin, true);
    if (hover && !(pin && pin.x === hover.x && pin.y === hover.y)) mark(hover, false); // what a click would pick next stays outlined while something is pinned
  }
  function sharpView() { // where the scene sits on screen right now, in device pixels; null when the stored picture is already sharp enough
    var fr = $("mp-frame"), cv = $("mp-canvas"), fw = fr.clientWidth, fh = fr.clientHeight, bw = cv.clientWidth, bh = cv.clientHeight; if (!base || !fw || !bw) return null;
    var dpr = Math.min(1.5, window.devicePixelRatio || 1, Math.sqrt(2.2e6 / (fw * fh))), fit = Math.min(bw / base.width, bh / base.height), scale = V.z * fit * dpr;
    if (scale <= 1.02) return null;
    return { w: Math.round(fw * dpr), h: Math.round(fh * dpr), scale: scale, tx: (V.x + V.z * (cv.offsetLeft + (bw - base.width * fit) / 2)) * dpr, ty: (V.y + V.z * (cv.offsetTop + (bh - base.height * fit) / 2)) * dpr };
  }
  var settled = false, settleT = 0, sharpCost = 0, sharpAt = 0;
  // While the view rests, the sway is a short loop of ready-made pictures of exactly what is on screen. Each picture
  // is drawn once, a little apart, and after that a frame costs a single copy however much grass is in view.
  // Budgets are in millions of pixels painted per frame over the ground. Tall grass overlaps many layers deep, so a
  // close-up of dense bush can repaint every screen pixel many times: cheap to calculate, expensive to draw.
  var rest = { key: "", kind: "", v0: null, patch: null }, DENSE = 200, LIVE_MP = 4, SWAY_MP = 7, PATCH_PX = 380000, lastFill = 0, breeze = true, slowRun = 0, ptr = null;
  function drawMarks(view) { // hover, pin and overlays live on their own layer, so pointing at things never redraws the scene
    var mk = $("mp-marks"), m = shown; if (!view || !m) return;
    if (mk.width !== view.w || mk.height !== view.h) { mk.width = view.w; mk.height = view.h; }
    var c = mk.getContext("2d"); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, mk.width, mk.height);
    c.setTransform(view.scale, 0, 0, view.scale, view.tx, view.ty); marks(c, m);
  }
  function follow(view) { // slide and scale the last sharp picture to the new view: free, and sharp for as long as you only pan
    var v0 = rest.v0, css = "";
    if (view && v0) { var r = view.scale / v0.scale, k = v0.w / $("mp-frame").clientWidth; css = "translate(" + (view.tx - v0.tx * r) / k + "px," + (view.ty - v0.ty * r) / k + "px) scale(" + r + ")"; }
    $("mp-sharp").style.transform = css; $("mp-marks").style.transform = css;
  }
  function sharpOff() { $("mp-sharp").classList.remove("on"); if (!glOn) { $("mp-marks").classList.remove("on"); $("mp-stage").style.visibility = ""; } rest.v0 = null; follow(null); }
  function sharpen(mode) { // "live": straight to the screen while moving. Otherwise the view is resting.
    if (glOn) return;
    var sc = $("mp-sharp"), m = shown, view = settled && m && composer ? sharpView() : null;
    if (!view) return sharpOff();
    var t0 = performance.now();
    if (mode === "live") { rest.key = ""; composer(shownLod, STILL || !breeze || !glOn ? 0 : (t0 / STEP) % FRAMES, view, sc); }
    else {
      var key = [shownLod, m.seed, m.name, view.w, view.h, view.scale.toFixed(4), view.tx.toFixed(1), view.ty.toFixed(1)].join("|");
      if (key !== rest.key) { rest.key = key; rest.kind = ""; }
      view.key = key; // the drawing keeps this view's ground and only redoes what stands on it
      if (key === rest.key && rest.kind === "patch" && mode === "tick" && breeze && glOn && !STILL) return patchTick(view, sc, t0);
      rest.patch = null;
      composer(shownLod, STILL || !breeze || !glOn || mode !== "tick" || rest.kind !== "sway" ? 0 : (t0 / STEP) % FRAMES, view, sc);
      // light view: everything sways. Heavy view: only a patch around the pointer does, the rest of the screen is left alone.
      if (!rest.kind) rest.kind = !composer.movers ? "still" : composer.movers <= DENSE && composer.fill <= SWAY_MP ? "sway" : "patch";
    }
    lastFill = composer.fill; rest.v0 = view; follow(null); drawMarks(view);
    sc.classList.add("on"); $("mp-marks").classList.add("on"); $("mp-stage").style.visibility = "hidden";
    sharpAt = performance.now(); if (mode === "live") sharpCost = sharpCost ? sharpCost * 0.5 + (sharpAt - t0) * 0.5 : sharpAt - t0;
    sc.dataset.mode = (mode === "live" ? "live" : rest.kind) + " " + (composer.movers || 0) + " things, " + composer.fill.toFixed(1) + " MP";
  }
  function patchTick(view, sc, t0) { // redraw one rectangle of the screen with the breeze in it; nothing outside it is touched
    var k = view.w / $("mp-frame").clientWidth, side = Math.sqrt(PATCH_PX), fx = ptr ? ptr[0] * k : view.w / 2, fy = ptr ? ptr[1] * k : view.h / 2;
    var box = function (px, py) { var x = Math.max(0, Math.round(px - side / 2)), y = Math.max(0, Math.round(py - side / 2)); return [x, y, Math.min(view.w - x, Math.round(side)), Math.min(view.h - y, Math.round(side))]; };
    var at = box(fx, fy), old = rest.patch;
    if (old && (Math.abs(old[0] - at[0]) > 6 || Math.abs(old[1] - at[1]) > 6)) { view.clip = old; view.focus = null; composer(shownLod, 0, view, sc); } // the pointer moved on: put the old patch back to rest
    view.clip = at; view.focus = [(fx - view.tx) / view.scale, (fy - view.ty) / view.scale, side * 0.48 / view.scale];
    composer(shownLod, (t0 / STEP) % FRAMES, view, sc); view.clip = view.focus = null;
    rest.patch = at; sharpAt = performance.now();
    sc.dataset.mode = "patch " + composer.movers + " things, " + composer.fill.toFixed(1) + " MP";
  }
  function setBreeze(on, why) {
    breeze = on;
    glKick();
    if (settled) sharpen();
  }
  var sharpQueued = 0;
  function unsettle() { // the view is moving
    if (glOn) { drawMarks(glView()); return glKick(); }
    var view = shown && composer && base ? sharpView() : null;
    clearTimeout(settleT);
    if (view && lastFill <= LIVE_MP && sharpCost <= 12) { // light scene: redraw sharp on every frame of the move
      settled = true;
      if (!sharpQueued) sharpQueued = requestAnimationFrame(function () { sharpQueued = 0; sharpen("live"); });
    } else if (view && rest.v0 && $("mp-sharp").classList.contains("on")) { // heavy scene: carry the sharp picture along instead
      settled = false; follow(view); $("mp-stage").style.visibility = ""; // the stretched picture shows through at newly exposed edges
    } else { settled = false; sharpOff(); } // nothing sharp to carry: the stretched picture alone
    settleT = setTimeout(function () { if (goal || drag) return unsettle(); settled = true; sharpen(); }, 120);
  }
  function paint() {
    var cv = $("mp-canvas"), m = shown; if (!m || !composer || !P) return;
    if (glOn) { // the graphics card draws the scene; this only keeps the layout box and the marks layer in step
      base = glBase; shownLod = lodNow();
      if (cv.width !== base.width || cv.height !== base.height) { cv.width = base.width; cv.height = base.height; }
      drawMarks(glView()); return glKick();
    }
    var lod = lodNow();
    base = bases[lod] || (bases[lod] = composer(lod, 0)); shownLod = lod;
    if (cv.width !== base.width || cv.height !== base.height) { cv.width = base.width; cv.height = base.height; }
    var c = cv.getContext("2d");
    c.clearRect(0, 0, cv.width, cv.height); c.drawImage(base, 0, 0); marks(c, m);
    if (settled && rest.v0 && $("mp-sharp").classList.contains("on")) drawMarks(rest.v0); // a hover or pin: only the marks layer changes
    else if (settled) sharpen();
  }
  function walkFrom(m, starts) { // steps to every tile, one tile a turn in eight directions; walls, holes and altars block
    var w = m.w, h = m.h, d = new Int16Array(w * h).fill(-1), q = [], i = 0;
    starts.forEach(function (p) { var k = p[1] * w + p[0]; if (d[k] < 0) { d[k] = 0; q.push(p[0], p[1]); } });
    while (i < q.length) {
      var cx = q[i++], cy = q[i++], dc = d[cy * w + cx];
      for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) {
        var nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        var t = m.rows[ny][nx]; if (t === "#" || t === "o" || t === "A" || d[ny * w + nx] >= 0) continue;
        d[ny * w + nx] = dc + 1; q.push(nx, ny);
      }
    }
    return d;
  }
  // The plain walk for the tile card: steps from each spawn to a free tile next to the thing, and on to a tile next to an altar.
  function trip(p) {
    var m = shown, w = m.w, h = m.h, g = info.grp[p.y * w + p.x], key = g >= 0 ? "g" + g : "t" + (p.y * w + p.x);
    info.trips = info.trips || {}; if (info.trips[key]) return info.trips[key];
    var free = function (x, y) { if (x < 0 || y < 0 || x >= w || y >= h) return false; var t = m.rows[y][x]; return t !== "#" && t !== "o" && t !== "A" && !CAMP[t]; };
    var src = [], seen = {};
    (g >= 0 ? info.groups[g].tiles : [[p.x, p.y]]).forEach(function (t) {
      if (g < 0) { src.push(t); return; }
      for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) { var x = t[0] + dx, y = t[1] + dy, k = y * w + x; if (free(x, y) && !seen[k]) { seen[k] = 1; src.push([x, y]); } }
    });
    var d = walkFrom(m, src), nearest = function (field) { var b = null; src.forEach(function (t) { var v = field[t[1] * w + t[0]]; if (v >= 0 && (!b || v < b.steps)) b = { steps: v, at: t }; }); return b; };
    var a = nearest(info.da), b2 = nearest(info.db), alt = null;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) if (m.rows[y][x] === "A")
      for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) { var nx = x + dx, ny = y + dy; if (!free(nx, ny)) continue; var v = d[ny * w + nx]; if (v >= 0 && (!alt || v < alt.steps)) alt = { steps: v, at: [nx, ny] }; }
    return (info.trips[key] = { d: d, a: a, b: b2, altar: alt, camp: g >= 0 });
  }
  var NB = [[0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [1, -1], [-1, -1], [-1, 1]]; // straight steps win ties
  // Turns to a target, searched outward from it. A turn is one walk step. A dash (two tiles, over holes, never through
  // walls or camps) rides along with that turn's step and is then away for eight turns. One crystal hop moves up to
  // three tiles through anything and costs the three turns of its channel.
  function travel(m, roots, open, dash, hop) {
    var w = m.w, h = m.h, N = w * h, CD = dash ? 8 : 1, HP = hop ? 2 : 1, S = N * CD * HP;
    var cost = new Int16Array(S).fill(-1), par = new Int32Array(S).fill(-1), how = new Uint8Array(S), via = new Int32Array(S).fill(-1), buckets = [], x, y, i;
    var d = new Int16Array(N).fill(-1), st = new Int32Array(N).fill(-1);
    var push = function (ns, c, p, hw, v) { if (cost[ns] >= 0 && cost[ns] <= c) return; cost[ns] = c; par[ns] = p; how[ns] = hw; via[ns] = v; (buckets[c] = buckets[c] || []).push(ns); };
    var inb2 = function (x, y) { return x >= 0 && y >= 0 && x < w && y < h; };
    var mid = function (x, y) { if (!inb2(x, y)) return false; var t = m.rows[y][x]; return t !== "#" && t !== "2" && !CAMP[t]; }; // what a dash may pass over: holes and altars, not walls or camps
    var lands = {}, land = function (t) { // dash landings from a tile
      if (lands[t]) return lands[t]; var px = t % w, py = (t - px) / w, out = [];
      for (var dx = -2; dx <= 2; dx++) for (var dy = -2; dy <= 2; dy++) {
        var qx = px + dx, qy = py + dy; if ((!dx && !dy) || !inb2(qx, qy) || !open(qx, qy)) continue;
        if (Math.max(Math.abs(dx), Math.abs(dy)) === 2) { var ok = false; for (var ex = -1; ex <= 1 && !ok; ex++) for (var ey = -1; ey <= 1; ey++) { var mx = px + ex, my = py + ey; if (Math.max(Math.abs(mx - qx), Math.abs(my - qy)) <= 1 && mid(mx, my)) { ok = true; break; } } if (!ok) continue; }
        out.push(qy * w + qx);
      }
      return (lands[t] = out);
    };
    roots.forEach(function (p) { // a camp is reached from the tile beside it
      var t = p[1] * w + p[0]; if (!CAMP[m.rows[p[1]][p[0]]] || open.all) { push(t, 0, -1, 0, -1); return; }
      d[t] = 0; for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) { var nx = p[0] + dx, ny = p[1] + dy; if (inb2(nx, ny) && open(nx, ny) && !CAMP[m.rows[ny][nx]]) push(ny * w + nx, 1, -1, 0, -1); }
    });
    for (var c = 0; c < buckets.length; c++) { var B = buckets[c]; if (!B) continue;
      for (i = 0; i < B.length; i++) { var sIdx = B[i]; if (cost[sIdx] !== c) continue;
        var t = sIdx % N, lay = (sIdx - t) / N, cd = lay % CD, hu = (lay - cd) / CD, px = t % w, py = (t - px) / w, ncd = cd > 0 ? cd - 1 : 0, base0 = (hu * CD + ncd) * N;
        var nb = [], k;
        for (k = 0; k < 8; k++) { var nx = px + NB[k][0], ny = py + NB[k][1]; if (inb2(nx, ny) && open(nx, ny)) { nb.push(ny * w + nx); push(base0 + ny * w + nx, c + 1, sIdx, 0, -1); } }
        if (dash && cd === 0) { var dl = (hu * CD + 7) * N, L = land(t), j, q;
          for (j = 0; j < L.length; j++) { q = L[j]; push(dl + q, c + 1, sIdx, 1, -1); var qx = q % w, qy = (q - qx) / w; for (k = 0; k < 8; k++) { nx = qx + NB[k][0]; ny = qy + NB[k][1]; if (inb2(nx, ny) && open(nx, ny)) push(dl + ny * w + nx, c + 1, sIdx, 1, q); } }
          for (k = 0; k < nb.length; k++) { var L2 = land(nb[k]); for (j = 0; j < L2.length; j++) push(dl + L2[j], c + 1, sIdx, 3, nb[k]); }
        }
        if (hop && hu === 0) { var hl = (CD + (cd > 3 ? cd - 3 : 0)) * N; for (var hx = -3; hx <= 3; hx++) for (var hy = -3; hy <= 3; hy++) { nx = px + hx; ny = py + hy; if ((hx || hy) && inb2(nx, ny) && open(nx, ny)) push(hl + ny * w + nx, c + 3, sIdx, 2, -1); } }
      }
    }
    // What a traveller does from a state, as pieces [from, to, kind]: kind 0 walk, 1 dash, 2 crystal hop. The search ran
    // outward from the target, so each stored move is replayed backwards.
    var moves = function (sIdx) { var p = par[sIdx], t = sIdx % N; if (p < 0) return []; var pt = p % N, v = via[sIdx], hw = how[sIdx];
      return hw === 0 ? [[t, pt, 0]] : hw === 2 ? [[t, pt, 2]] : v < 0 ? [[t, pt, 1]] : hw === 1 ? [[t, v, 0], [v, pt, 1]] : [[t, v, 1], [v, pt, 0]]; };
    for (var L3 = 0; L3 < CD * HP; L3++) for (i = 0; i < N; i++) { var cv3 = cost[L3 * N + i]; if (cv3 >= 0 && d[i] !== 0 && (st[i] < 0 || cv3 < d[i])) { d[i] = cv3; st[i] = L3 * N + i; } } // on a tie the plan without the crystal wins
    var first = new Int32Array(N).fill(-1), kind = new Uint8Array(N), max = 1;
    for (i = 0; i < N; i++) { if (d[i] > max) max = d[i]; if (st[i] >= 0) { var mv = moves(st[i]); if (mv.length) { first[i] = mv[0][1]; kind[i] = mv[0][2]; } } }
    return { d: d, max: max, first: first, how: kind, route: function (t) { var out = [], sIdx = st[t], g = 4000; while (sIdx >= 0 && g-- > 0) { out = out.concat(moves(sIdx)); sIdx = par[sIdx]; } return out; } };
  }
  function pathField() { // the field for the pinned camp group, altar or tile; nothing is built until something is pinned
    var m = shown, w = m.w; if (!pin) return null; var pc = m.rows[pin.y][pin.x], g = info.grp[pin.y * w + pin.x]; if (pc === "#" || pc === "o") return null;
    var dash = $("mp-dash").checked, hop = $("mp-hop").checked, key = (g >= 0 ? "g" + g : "t" + (pin.y * w + pin.x)) + (dash ? "d" : "") + (hop ? "h" : ""); // one field for everyone: neither spawn blocks
    info.fields = info.fields || {}; if (info.fields[key]) return info.fields[key];
    var hard = function (x, y) { var t = m.rows[y][x]; return t === "#" || t === "o" || t === "A"; }, roots = [], x, y, i, name, kind;
    if (g >= 0) { roots = info.groups[g].tiles; name = "the pinned camp group"; kind = "Camp group field"; }
    else if (pc === "A") { for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) { x = pin.x + dx; y = pin.y + dy; if (x >= 0 && y >= 0 && x < w && y < m.h && !hard(x, y) && !CAMP[m.rows[y][x]]) roots.push([x, y]); } name = "the pinned altar"; kind = "Altar field"; }
    else { roots = [[pin.x, pin.y]]; name = "the pinned tile"; kind = "Tile field"; }
    var f = travel(m, roots, function (x, y) { return !hard(x, y) && !CAMP[m.rows[y][x]]; }, dash, hop), thru = new Uint8Array(w * m.h), gap = false;
    for (i = 0; i < f.d.length && !gap; i++) { x = i % w; y = (i - x) / w; if (f.d[i] < 0 && !hard(x, y) && !CAMP[m.rows[y][x]]) gap = true; }
    if (gap) { var op = function (x, y) { return !hard(x, y); }; op.all = true; var f2 = travel(m, roots, op, dash, hop), r1 = f.route; // other camps wall some ground off: there the field with camps passable is read instead
      for (i = 0; i < f.d.length; i++) { x = i % w; y = (i - x) / w; if (f.d[i] < 0 && f2.d[i] > 0 && !CAMP[m.rows[y][x]]) { f.d[i] = f2.d[i]; f.first[i] = f2.first[i]; f.how[i] = f2.how[i]; thru[i] = 1; if (f.d[i] > f.max) f.max = f.d[i]; } }
      f.route = function (t) { return thru[t] ? f2.route(t) : r1(t); }; }
    var r2 = f.route, lift = [];
    for (i = 0; i < f.d.length; i++) { x = i % w; y = (i - x) / w; if (f.d[i] >= 0 || !CAMP[m.rows[y][x]]) continue; var bn = -1;
      for (var k2 = 0; k2 < 8; k2++) { var nx = x + NB[k2][0], ny = y + NB[k2][1]; if (nx < 0 || ny < 0 || nx >= w || ny >= m.h || CAMP[m.rows[ny][nx]]) continue; var nv = f.d[ny * w + nx]; if (nv >= 0 && (bn < 0 || nv < f.d[bn])) bn = ny * w + nx; }
      if (bn >= 0) lift.push([i, bn]); }
    var oncamp = {}; lift.forEach(function (L) { f.d[L[0]] = f.d[L[1]] + 1; f.first[L[0]] = L[1]; f.how[L[0]] = 0; oncamp[L[0]] = L[1]; if (f.d[L[0]] > f.max) f.max = f.d[L[0]]; });
    f.route = function (t) { return oncamp[t] >= 0 ? [[t, oncamp[t], 0]].concat(r2(oncamp[t])) : r2(t); };
    var starts = ["1", "2"].map(function (own) { var best = null; for (y = 0; y < m.h; y++) for (x = 0; x < w; x++) if (m.rows[y][x] === own && f.d[y * w + x] > 0 && (!best || f.d[y * w + x] < f.d[best.y * w + best.x])) best = { x: x, y: y }; return best; });
    f.name = name; f.kind = kind; f.key = key; f.thru = thru; f.starts = starts;
    return (info.fields[key] = f);
  }
  function describe(p) {
    var m = shown, ch = m.rows[p.y][p.x], c = CAMP[ch], g = info.grp[p.y * m.w + p.x], i = p.y * m.w + p.x, out = [];
    out.push("<strong>" + (c ? c[0] : TILE[ch]) + "</strong> <span>(" + p.x + ", " + p.y + ")</span>");
    if (c) {
      if (info.inb.has(i)) out.push("<em>In a bush</em> hidden from anyone not standing in the same bush");
      out.push(c[1].toLocaleString("en-GB") + " health" + (c[2] ? ", hits for " + c[2] + " at range " + c[3] : ", does not attack"));
      var G = info.groups[g];
      out.push((G.tiles.length > 1 ? "Group of " + G.tiles.length + " pays " : "Pays ") + G.gems + " gems and " + G.gold + " gold, " + G.hp.toLocaleString("en-GB") + " health to clear, back after " + G.resp + " rounds");
    }
    if (ch !== "#" && ch !== "o" && ch !== "A") {
      var t = trip(p), n = function (x) { return x ? x.steps + (x.steps === 1 ? " step" : " steps") : "no route"; };
      if (!t.a && !t.b) out.push("No walking route: dash or teleport crystal only");
      else if (c) {
        out.push("Walk to it: " + n(t.a) + " from spawn A, " + n(t.b) + " from spawn B");
        out.push("Then to the nearest altar: " + n(t.altar));
        var G2 = info.groups[g]; if (t.a) out.push("Opening value for team A: " + ((G2.gems + G2.gold / 2) / (t.a.steps + 10)).toFixed(2) + " <span>(gems + half the gold, over walk + 10)</span>");
      } else out.push("Walk: " + n(t.a) + " from spawn A, " + n(t.b) + " from spawn B" + (t.altar ? ", " + n(t.altar) + " to an altar" : ""));
    }
    return out.join("<br>");
  }
  function pick(sx, sy) { // the tile whose object is under this scene pixel: a standing thing first, then a wall, then the ground
    var m = shown, sz = P.w / m.w, i, o, far = shownLod === "icons";
    for (i = 0; i < info.standing.length; i++) { // stored nearest row first, so the thing in front wins
      o = info.standing[i]; var X = o[0], Y = m.h - 1 - o[1], u = UNITS[o[2]];
      if (!u) { // grass: the lower part of the clump
        var r = P.at(X * sz + sz / 2, Y * sz + sz * 0.55), hw = sz * 0.5 * r[2];
        if (sx > r[0] - hw && sx < r[0] + hw && sy < r[1] + sz * 0.3 * r[2] && sy > r[1] - sz * 1.0 * r[2]) return [o[0], o[1]];
        continue;
      }
      var ft = P.at(X * sz + sz / 2, Y * sz + sz * (far ? 0.5 : 0.84)), ku = ft[2] * sz / UNIT_PX;
      if (far) { var gv = glOn ? glView() : null, rad = Math.max(sz * 0.88 * ft[2], gv ? 13 * (gv.w / $("mp-frame").clientWidth) / gv.scale : 0), dx = sx - ft[0], dy = sy - (ft[1] - sz * ft[2] * 0.2); if (dx * dx + dy * dy < rad * rad) return [o[0], o[1]]; continue; }
      var lift = o[2] === "A" ? sz * ft[2] * 0.42 : 0, x0 = ft[0] - u[3] * ku, y0 = ft[1] - lift - u[4] * ku;
      if (sx > x0 + u[1] * ku * 0.12 && sx < x0 + u[1] * ku * 0.88 && sy > y0 + u[2] * ku * 0.08 && sy < ft[1] + sz * 0.12 * ft[2]) return [o[0], o[1]];
    }
    var g = P.inv(sx, sy), wallH = sz * 0.66;
    if (g) for (i = 0; i < 2; i++) { // a wall's top is raised: look where the pointer meets that raised surface
      var top = P.inv(sx, sy + wallH * P.k(g[1])); if (!top) break;
      var wx = Math.floor(top[0] / sz), wy = m.h - 1 - Math.floor(top[1] / sz);
      if (wx >= 0 && wy >= 0 && wx < m.w && wy < m.h && m.rows[wy][wx] === "#") return [wx, wy];
      g = P.inv(sx, sy);
    }
    if (!g) return null;
    var gx = Math.floor(g[0] / sz), gy = m.h - 1 - Math.floor(g[1] / sz);
    return gx < 0 || gy < 0 || gx >= m.w || gy >= m.h ? null : [gx, gy];
  }
  function tileAt(e) { // pointer -> the map's own box (undoing zoom and pan) -> scene pixel -> what is there
    var cv = $("mp-canvas"), m = shown; if (!m || !base || !P) return null;
    var fr = $("mp-frame").getBoundingClientRect(), fx = e.clientX - fr.left, fy = e.clientY - fr.top;
    var lx = (fx - V.x) / V.z - cv.offsetLeft, ly = (fy - V.y) / V.z - cv.offsetTop;
    var bw = cv.clientWidth || cv.width, bh = cv.clientHeight || cv.height, k = Math.max(cv.width / bw, cv.height / bh);
    var t = pick((lx - (bw - cv.width / k) / 2) * k, (ly - (bh - cv.height / k) / 2) * k); if (!t) return null;
    return { x: t[0], y: t[1], px: fx, py: fy, cw: fr.width };
  }
  var IDLE = "Click the map to explore it.", READY = "Hover a tile for details. Click one to pin it.";
  function plain(f) { // a readable title from a family's description: its first clause, trimmed
    var t = String(f.desc || f.name).split(/[.:;,(]| and | so | with /)[0].trim(); if (t.length > 44) t = t.slice(0, 42).replace(/\s+\S*$/, "") + "\u2026";
    return t.charAt(0).toUpperCase() + t.slice(1).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  }
  function heatKey() { var el = document.getElementById("mp-heatfrom"), fr = $("mp-frame"); if (!el || !shown || !info || !$("mp-heat").checked) return; var pf = pathField(); fr.classList.toggle("nofield", !pf); var mx = document.getElementById("mp-heatmax"); if (mx && pf) mx.textContent = pf.max; el.textContent = pf ? pf.name : ""; }
  function fieldLine(pf, q, lead) { // one trip on the field in words
    var qi = q.y * shown.w + q.x, pv = pf.d[qi], rt = pv > 0 ? pf.route(qi) : [], nd = rt.filter(function (r) { return r[2] === 1; }).length, nh = rt.filter(function (r) { return r[2] === 2; }).length;
    var extra = [nd ? nd + (nd === 1 ? " dash" : " dashes") : "", nh ? "1 crystal hop" : "", pf.thru[qi] ? "other camps wall this tile off, so a champion must clear one first" : ""].filter(Boolean).join(", ");
    return lead + (pv < 0 ? "no way to " + pf.name : pv === 0 ? "the target (0)" : pv + (pv === 1 ? " turn" : " turns") + " to " + pf.name + (extra ? " <span>(" + extra + ")</span>" : ""));
  }
  function showTip() { heatKey(); // the card in the corner: the pinned tile, else the hovered one, else what to do next
    var p = pin || hover, card = $("mp-pin"), html = p ? (pin ? '<em>Pinned</em> ' : "") + describe(p) : ($("mp-frame").classList.contains("live") ? READY : IDLE);
    var other = pin && hover && (hover.x !== pin.x || hover.y !== pin.y) ? hover : null, pf = p && $("mp-heat").checked ? pathField() : null;
    if (other) html += '<div class="hv"><em>Pointing at</em> ' + describe(other).split("<br>")[0] + (pf && !/[#o]/.test(shown.rows[other.y][other.x]) ? "<br>" + fieldLine(pf, other, "From here: ") : "") + "</div>";
    else if (pf) ["A", "B"].forEach(function (nm, k) { html += "<br>" + (pf.starts[k] ? fieldLine(pf, pf.starts[k], "From spawn " + nm + ": ") : "From spawn " + nm + ": no way to " + pf.name); });
    card.innerHTML = html; card.classList.toggle("has", !!p);
  }

  /* ---- view: zoom and pan, as in the visualiser ---- */
  var V = { z: 1, x: 0, y: 0 }, drag = null, moved = false, pts = {}, pinch = 0;
  var ZMIN = 0.5, ZMAX = 10;
  function applyView() {
    var fr = $("mp-frame"), st = $("mp-stage"), w = fr.clientWidth, h = fr.clientHeight;
    V.z = Math.max(ZMIN, Math.min(ZMAX, V.z));
    // The map may be dragged past the frame's edges by just over half the frame, so an edge tile can sit in the centre.
    var mx = w * 0.55, my = h * 0.55, fx = w - w * V.z, fy = h - h * V.z;
    V.x = Math.min(Math.max(0, fx) + mx, Math.max(Math.min(0, fx) - mx, V.x));
    V.y = Math.min(Math.max(0, fy) + my, Math.max(Math.min(0, fy) - my, V.y));
    st.style.transform = "translate(" + V.x + "px," + V.y + "px) scale(" + V.z + ")";
    $("mp-zoom").textContent = Math.round(V.z * 100) + "%"; $("mp-reset").disabled = V.z === 1 && V.x === 0 && V.y === 0;
    $("mp-out").disabled = V.z <= ZMIN; $("mp-in").disabled = V.z >= ZMAX;
    fr.style.touchAction = V.z > 1.02 ? "none" : "pan-y";
    unsettle();
    if (shown && composer && (lodNow()) !== shownLod) paint(); // crossing the zoom where tokens become sprites
  }
  var goal = null, gliding = 0, woke = false;
  function glide() {
    gliding = 0; if (!goal) return;
    var k = 0.28; V.z += (goal.z - V.z) * k; V.x += (goal.x - V.x) * k; V.y += (goal.y - V.y) * k;
    if (Math.abs(goal.z - V.z) < 0.002 && Math.abs(goal.x - V.x) < 0.4 && Math.abs(goal.y - V.y) < 0.4) { V.z = goal.z; V.x = goal.x; V.y = goal.y; goal = null; }
    applyView(); if (goal) gliding = requestAnimationFrame(glide);
  }
  function zoomAt(f, cx, cy, now) { // keep the point under the cursor still while the scale changes
    var from = goal || V, z = Math.max(ZMIN, Math.min(ZMAX, from.z * f)), k = z / from.z;
    goal = { z: z, x: cx - (cx - from.x) * k, y: cy - (cy - from.y) * k };
    if (now || STILL) { V.z = goal.z; V.x = goal.x; V.y = goal.y; goal = null; applyView(); } else if (!gliding) gliding = requestAnimationFrame(glide);
  }
  function resetView() { goal = null; V.z = 1; V.x = V.y = 0; applyView(); }
  function framePt(e) { var r = $("mp-frame").getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }

  /* ---- panels ---- */
  var FEATS = [["team", "Team size"], ["area", "Area (tiles)"], ["s2s", "Spawn-to-spawn walk"], ["altars", "Altar tiles"], ["altd", "Walk to nearest altar"], ["gold", "Camp gold"], ["gpg", "Gold per 100 gems"], ["clu", "Gems in clusters", "%"], ["heavy", "Gems in heavy groups", "%"], ["groups", "Camp groups"], ["hole", "Hole", "%"], ["wall", "Wall", "%"], ["gems", "Camp gems"]];
  function rules(d) {
    var out = [];
    if (d.gold === 0) out.push(["Vendetta is swapped for Marcella", "no camp gold, and Marcella earns 2 gold per gem banked"]);
    if (d.s2s !== null && d.s2s < 60) out.push(["Vesper Vale is swapped for Ryth", "the spawns are under 60 steps apart"]);
    if (d.altars === 1) out.push(["Vendetta is swapped for Ryth", "one altar tile"]);
    if (d.gems <= 60) out.push(["Prism is swapped for Vendetta", "60 camp gems or fewer, so her bag never grows"]);
    return out;
  }
  var CHAMP = [["Ryth", "ryth"], ["Vesper Vale", "vesper"], ["Vendetta", "vendetta"], ["Cassi & Issac", "cassi"], ["Stellar", "stellar"], ["Prism", "prism"], ["Marcella", "marcella"], ["Willow", "willow"], ["Ren", "ren"], ["Varg", "varg"], ["Tavi", "tavi"], ["Heart of Ruin", "heart"]];
  // The pick order is not stored with the site. It is asked from the draft function for the map on screen and kept in
  // this browser, so each map is drafted at most once per visitor.
  var drafts = {};
  function draftKey(m) { return kind === "pool" ? "map:" + m.name : "gen:" + (m.fam || cur) + ":" + m.seed; }
  function draftUrl(m) { return "api/draft?" + (kind === "pool" ? "map=" + encodeURIComponent(m.name) : "fam=" + encodeURIComponent(m.fam || cur) + "&seed=" + m.seed); }
  function remembered(key) { if (drafts[key]) return drafts[key]; try { var v = JSON.parse(localStorage.getItem("nova-draft:" + key)); if (v && v.length) return (drafts[key] = v); } catch (e) { /* storage blocked */ } return null; }
  // The draft on this map, champion by champion. m.why is what the bot's own draft reported (scripts/build_why.py for the
  // official maps, the draft function for generated ones): each champion's value in points of win rate a slot, what each of
  // nine measurements added, what each named term added, the best lineup by value, every swap rule with this map's number
  // beside its band, and how each pick got its seat. All nine champions we draft are listed in position; choosing one marks
  // the numbers that give it its value and its seat, each with a short tag. The sentences are in the tooltips.
  var N9 = [["Gem income per champion", "low", "high", function (v) { return v.toFixed(1) + " per 100 rounds"; }], ["Gold income per champion", "low", "high", function (v) { return Math.round(v) + " per 100 rounds"; }],
    ["Camp groups per champion", "few", "many", function (v) { return v.toFixed(1); }], ["Expected game length", "short", "long", function (v) { return Math.round(v).toLocaleString("en-GB") + " rounds"; }],
    ["Monsters hitting back in a group", "few", "many", function (v) { return v.toFixed(1); }], ["Walk from the camps to an altar", "short", "long", function (v) { return Math.round(v) + " steps"; }],
    ["Spawn to camp to altar", "short", "long", function (v) { return Math.round(v) + " steps"; }], ["Gems one champion can farm alone", "small share", "large share", function (v) { return Math.round(100 * v) + "%"; }],
    ["How tightly camps are packed", "loose", "tight", function (v) { return Math.exp(v).toFixed(2) + "× splash"; }]];
  var TERM = { vendetta_chain: "clusters she can chain", ci_centre: "value in one contested area", dash_profit: "what a dash earns here", dash_time: "slow walking, fast dash", vesper_gold: "her extra third of the gold",
    willow_golem: "five a side with a golem", gold_free: "no gold on the map", gem_heavy: "gems outweigh gold", no_altar: "no altar a walk reaches" };
  var HOW = { prism_first: "carry plan works", gold_form: "gold-rich camps", one_source: "one big-monster group holds the gems", no_carry: "lineup had no carry", vesper_marcella: "swap rule", cell: "" };
  var ORD = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th"], whySel = null, whyFor = null;
  function statWhen(st) { var s = st[0], lo = st[2], hi = st[3]; // a rule's band, in words, for a tooltip
    return s === "gold" && hi === 0 ? "the camps pay no gold" : s === "gems" && hi === 0 ? "there are no camp gems" : s === "gems" && lo <= 0 ? "there are " + hi + " camp gems or fewer" : s === "altars" && lo === 1 && hi === 1 ? "there is one altar tile" : s === "s2s" ? "the spawns are under " + hi + " steps apart" :
      s === "tsup" ? "our side needs " + lo + " rounds or more to yield 1,000 gems" : s + " is " + (lo === hi ? lo : hi >= 9999 ? lo + " or more" : lo <= 0 ? hi + " or fewer" : lo + " to " + hi); }
  function level(z, lo, hi) { return z <= -0.5 ? lo : z >= 0.5 ? hi : "typical"; }
  function pp(v) { return (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(1); }
  function whyOrder(w) { // every champion we draft, in position: the picks in order, then the rest by value
    var picked = w.p.map(function (q) { return q[0]; }), rest = Object.keys(w.c).map(Number).filter(function (id) { return picked.indexOf(id) < 0; }).sort(function (x, y) { return w.c[y][0] - w.c[x][0]; });
    return { picked: picked, all: picked.concat(rest) }; }
  function whyMarks(mp, id) { // for the chosen champion: stat -> [state, tag, tooltip] over the thirteen numbers (and a fourteenth some rules test), measurement -> points, and its tags
    var w = mp.why, c = w.c[id], st = {}, nine = {}, tags = [], sum = c[1], q = w.p.filter(function (x) { return x[0] === id; })[0], lost = w.lost[id], rank = Object.keys(w.c).map(Number).sort(function (x, y) { return w.c[y][0] - w.c[x][0]; }).indexOf(id);
    var put = function (s, state, tag, tip) { var rk = { gain: 4, loss: 4, use: 3, met: 2, test: 1 }; if (!st[s] || rk[state] > rk[st[s][0]]) st[s] = [state, tag, tip]; };
    put("team", "use", "table " + pp(c[1]), CHAMP[id][0] + "'s value in a team of " + w.k + ", from the table fitted on our test games");
    w.r.forEach(function (r) { if ((r[0] !== id && r[1] !== id) || !w.c[r[0]] || !w.c[r[1]]) return; var gives = r[0] === id, other = CHAMP[gives ? r[1] : r[0]][0], fired = w.p.some(function (x) { return x[0] === r[1] && x[1] === "cell" && x[2] === r[0]; });
      r[3].forEach(function (s) { put(s[0], fired ? (gives ? "loss" : "gain") : r[2] ? "met" : "test", fired ? (gives ? "seat to " : "seat from ") + other : "", (gives ? "Gives its seat to " + other : "Takes " + other + "'s seat") + " when " + statWhen(s) + ". " + (fired ? "Applied on this map." : r[2] ? "True on this map, but the swap was not made." : "Not true on this map.")); if (s[0] === "tsup") st.tsup.push(s[1]); }); });
    c[2].forEach(function (s) { sum += s[1]; nine[s[0]] = s[1]; });
    tags.push([ORD[rank] + " of 9 by value", ""]);
    if (q) tags.push([q[1] ? (q[2] >= 0 && q[1] !== "prism_first" ? "seat from " + CHAMP[q[2]][0] : "picked first") + (HOW[q[1]] ? ": " + HOW[q[1]] : "") : "in the best lineup", q[1] ? "up" : ""]);
    else tags.push(lost ? ["seat to " + CHAMP[lost[1]][0] + (HOW[lost[0]] ? ": " + HOW[lost[0]] : ""), "dn"] : ["not in the best lineup", ""]);
    c[3].forEach(function (s) { sum += s[1]; if (Math.abs(s[1]) >= 0.15) tags.push([(TERM[s[0]] || s[0]) + " " + pp(s[1]), s[1] > 0 ? "up" : "dn"]); }); // a term under that is not worth a tag
    if (Math.abs(c[0] - sum) >= 0.15) tags.push(["set by hand " + pp(c[0] - sum), c[0] - sum > 0 ? "up" : "dn"]);
    return { st: st, nine: nine, tags: tags };
  }
  function whyStrip(mp) { // the nine in position, as buttons
    var w = mp.why, o = whyOrder(w); if (whyFor !== mp) { whyFor = mp; whySel = w.p.length ? w.p[0][0] : null; }
    return o.all.map(function (id) { var at = o.picked.indexOf(id);
      return '<li class="' + (at >= 0 ? "in" : "out") + (id === whySel ? " on" : "") + '"><button type="button" data-why="' + id + '" aria-pressed="' + (id === whySel) + '"><span class="wo">' + (at >= 0 ? at + 1 : "·") + "</span><b>" + CHAMP[id][0] + '</b><span class="wv" title="Its value on this map, in points of win rate a slot">' + pp(w.c[id][0]) + "</span></button></li>"; }).join("");
  }
  function whyOpen() { var f = $("mp-whys").closest("details"); return !!(f && f.open); }
  function showPicks(list) {
    $("mp-picks").innerHTML = list.map(function (id, i) {
      var c = CHAMP[id] || ["Champion " + id, ""];
      return '<li data-why="' + id + '"' + (shown && shown.why && id === whySel && whyOpen() ? ' class="on"' : "") + '><span class="ord">' + (i + 1) + "</span>" + (c[1] ? '<img src="img/' + c[1] + '.webp" alt="" width="96" height="54" loading="lazy">' : "") + "<strong>" + c[0] + "</strong></li>";
    }).join("");
  }
  function picks(m) {
    var key = draftKey(m), have = m.why ? m.why.p.map(function (q) { return q[0]; }) : remembered(key); // an official map carries its own picks, with the record of its draft
    if (have && !m.why && drafts[key + ":why"]) { m.why = drafts[key + ":why"]; panel(m); }
    if (have && (m.why || drafts[key + ":nowhy"])) return showPicks(have);
    $("mp-picks").innerHTML = '<li class="nopick">Drafting: the final version of nova is playing this map.</li>';
    fetch(draftUrl(m)).then(function (r) { return r.json().then(function (d) { if (!r.ok || !d.picks) throw new Error(d.error || r.status); return d; }); }).then(function (d) { var list = d.picks;
      drafts[key] = list; drafts[key + (d.why ? ":why" : ":nowhy")] = d.why || 1; try { localStorage.setItem("nova-draft:" + key, JSON.stringify(list)); } catch (e) { /* storage blocked */ }
      if (d.why) m.why = d.why; // the record of this map's draft, for the marks
      if (shown === m) { if (d.why) panel(m); showPicks(list); }
    }).catch(function () {
      if (shown === m) $("mp-picks").innerHTML = '<li class="nopick">The draft server could not be reached, so there is no pick order for this map right now.</li>';
    });
  }
  function panel(m) {
    var d = m.draft, w = m.why, mk = null;
    $("mp-whys").hidden = !w; $("mp-ordnote").hidden = !w; $("mp-wtags").hidden = !w; $("mp-nine-wrap").hidden = !w; $("mp-rules-wrap").hidden = !!w;
    if (w) { $("mp-whys").innerHTML = whyStrip(m); mk = whySel !== null && w.c[whySel] ? whyMarks(m, whySel) : null;
      $("mp-wtags").innerHTML = mk ? "<b>" + CHAMP[whySel][0] + "</b>" + mk.tags.map(function (t) { return '<i class="' + t[1] + '">' + t[0] + "</i>"; }).join("") : ""; }
    var cell = function (label, value, mark) { return "<div" + (mark ? ' class="hit ' + mark[0] + '" title="' + mark[2].replace(/"/g, "&quot;") + '"' : "") + "><dt>" + label + "</dt><dd>" + value + (mark && mark[1] ? "<em>" + mark[1] + "</em>" : "") + "</dd></div>"; };
    $("mp-draft").innerHTML = FEATS.map(function (f) { var v = d[f[0]]; return cell(f[1], v === null || v === undefined ? "none" : v.toLocaleString("en-GB") + (f[2] || ""), mk && mk.st[f[0]]); }).join("") +
      (mk && mk.st.tsup ? cell("Rounds our side needs for 1,000 gems", (mk.st.tsup[3] || 0).toLocaleString("en-GB"), mk.st.tsup) : ""); // a fourteenth number, shown only for the champions a rule on it names
    if (w) $("mp-nine").innerHTML = N9.map(function (f, i) { var v = mk ? mk.nine[i] : undefined;
      return cell(f[0], f[3](w.x[i]) + " <small>" + level(w.z[i], f[1], f[2]) + "</small>", v === undefined ? null : [v > 0.04 ? "gain" : v < -0.04 ? "loss" : "use", pp(v), "Adds " + pp(v) + " points to " + CHAMP[whySel][0] + "'s value on this map"]); }).join("");
    var r = rules(d);
    $("mp-rules").innerHTML = r.length
      ? "<ul>" + r.map(function (x) { return "<li><strong>" + x[0] + "</strong>: " + x[1] + ".</li>"; }).join("") + "</ul>"
      : "<p>This map sits in none of the swap bands, so the lineup comes from the value table alone.</p>";
  }

  function items() {
    var q = $("mp-q").value.trim().toLowerCase();
    var all = kind === "family" ? index.families : index.pool.map(function (n) { return { id: n, name: n.replace(/^\d+/, "").replace(/[-_]+/g, " ").replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); }), desc: "An official map, downloaded from the platform and drawn with its own colour theme.", stress: "" }; });
    return all.filter(function (f) { return !q || (f.name + " " + f.desc + " " + (f.stress || "")).toLowerCase().indexOf(q) >= 0; });
  }
  function render() {
    var list = items();
    if (!list.some(function (f) { return f.id === cur; })) { cur = list.length ? list[0].id : null; idx = 0; }
    $("mp-list").innerHTML = list.map(function (f) {
      return '<li><button type="button" data-fam="' + f.id + '" aria-pressed="' + (f.id === cur) + '">' + f.name + (kind === "family" && f.desc ? "<small>" + f.desc.replace(/&/g, "&amp;").replace(/</g, "&lt;") + "</small>" : "") + "</button></li>";
    }).join("") || '<li><button type="button" disabled>No match</button></li>';
    if (!cur) { $("mp-name").textContent = "No map"; return; }
    var meta = list.filter(function (f) { return f.id === cur; })[0], file = cur, want = cur + ":" + idx;
    $("mp-name").textContent = meta.name; $("mp-desc").textContent = meta.desc;
    $("mp-stress").textContent = meta.stress || ""; $("mp-stress-wrap").hidden = !meta.stress;
    $("mp-loading").hidden = false;
    Promise.all([load(file), loadSprites()]).then(function (a) {
      if (want !== cur + ":" + idx) return;
      var maps = (live[cur] || []).concat(a[0]), m = maps[idx % maps.length];
      $("mp-next").hidden = kind !== "family"; $("mp-seedbox").hidden = kind !== "family";
      $("mp-count").textContent = m.w + " × " + m.h + " · " + (kind !== "family" ? "official map" : (m.ms !== undefined ? "generated just now" : "one of the saved examples") + (m.seed !== undefined ? ", seed " + m.seed : "")) + (liveNote ? " · " + liveNote : "");
      $("mp-canvas").setAttribute("aria-label", meta.name + " map, " + m.w + " by " + m.h + " tiles");
      shown = m; hover = pin = null; showTip(); resetView();
      info = analyse(m); draw(m, a[1], (m.seed || cur.length) % 9973, info); sharpCost = 0;
      glOn = false;
      if (GLR && glPending && !GLR.lost) { // hand the scene to the graphics card
        glMovers = glPending.movers; glBase = { width: glPending.w, height: glPending.h }; GLR.setScene(glPending); glPending = null; glOn = true;
        sharpOff(); $("mp-stage").style.visibility = "hidden"; $("mp-gl").classList.add("on"); $("mp-marks").classList.add("on");
      } else { $("mp-gl").classList.remove("on"); $("mp-stage").style.visibility = ""; }
      paint(); panel(m); picks(m); $("mp-loading").hidden = true;
      var mine = composer, later = window.requestIdleCallback || function (f) { return setTimeout(f, 600); }; later(function () { if (!glOn && composer === mine && !bases.sprites && !drag && !goal) bases.sprites = composer("sprites", 0); }, { timeout: 2500 });
    }).catch(function () { $("mp-count").textContent = "This map file could not be loaded."; $("mp-loading").hidden = true; });
  }

  function newMap(seed) { // ask the server for a brand-new map, or for the one a given seed makes; fall back to the bank when there is no server
    if (kind !== "family" || !cur) return;
    var box = $("mp-seed"), raw = box.value.replace(/\D/g, "").slice(0, 10), help = $("mp-seedhelp"); box.value = raw; // digits only; blank means a random map
    if (raw !== "" && +raw > 2147483647) { box.setAttribute("aria-invalid", "true"); help.textContent = "A seed is a whole number from 0 to 2,147,483,647."; help.classList.add("bad"); return; }
    box.removeAttribute("aria-invalid"); help.textContent = "Leave blank for a random map."; help.classList.remove("bad"); seed = raw === "" ? null : +raw;
    var fam = cur, btn = $("mp-next"), ctl = window.AbortController ? new AbortController() : null, timer = setTimeout(function () { if (ctl) ctl.abort(); }, 12000);
    btn.disabled = true; btn.textContent = "Generating";
    fetch("api/genmap?fam=" + encodeURIComponent(fam) + (seed !== null ? "&seed=" + seed : ""), ctl ? { signal: ctl.signal } : {}).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (m) {
      if (!m.rows) throw new Error("bad map");
      m.theme = index.themes[seed !== null ? seed % index.themes.length : Math.floor(Math.random() * index.themes.length)]; // a typed seed always gets the same colours too
      (live[fam] = live[fam] || []).unshift(m); liveNote = ""; if (cur === fam) idx = 0;
    }).catch(function () { liveNote = "the live generator could not be reached"; if (cur === fam) idx++; })
      .then(function () { clearTimeout(timer); btn.textContent = "New map"; render(); setTimeout(function () { btn.disabled = false; }, 1500); }); // a short pause between maps: each one is a server call
  }

  // The map as the Maps tab draws it, for other tabs: a picture plus where each tile centre sits on it.
  function picture(m) {
    return loadSprites().then(function (sp) {
      var keep = [P, composer, bases, glPending, GLR]; GLR = null; // no graphics-card scene is needed for a still picture
      draw(m, sp, (m.w * 31 + m.h) % 9973, analyse(m));
      var cv = composer("icons", 0), p = P, s = p.w / m.w, comp = composer;
      P = keep[0]; composer = keep[1]; bases = keep[2]; glPending = keep[3]; GLR = keep[4];
      // redraw(lod, view, target): the same scene again at another view, for a replay that zooms in. lod is "icons" or "sprites";
      // view is { scale, tx, ty, w, h, skip } in the target's pixels. The scene's own camera is put back for the call.
      var redraw = function (lod, view, target) { var kp = P, kc = composer; P = p; composer = comp; try { return comp(lod, 0, view, target); } finally { P = kp; composer = kc; } };
      var units = []; m.rows.forEach(function (row, y) { for (var x = 0; x < m.w; x++) if (token.size(row[x])) units.push([x, y, row[x], token.size(row[x])]); }); // every camp and altar: [x, y, letter, token radius in tiles], nearest row first
      return { canvas: cv, tile: function (x, y) { return p.at(x * s + s / 2, (m.h - 1 - y) * s + s / 2); }, size: s, redraw: redraw, units: units };
    });
  }
  window.NovaMaps = { picture: picture, token: token, start: function () {
    $("mp-kind").addEventListener("change", function () { kind = this.value; cur = null; idx = 0; cache = {}; liveNote = ""; if (index) render(); });
    $("mp-q").addEventListener("input", function () { if (index) render(); });
    $("mp-list").addEventListener("click", function (e) { var b = e.target.closest("[data-fam]"); if (b) { cur = b.dataset.fam; idx = 0; liveNote = ""; render(); } });
    $("mp-next").addEventListener("click", function () { newMap(); });
    $("mp-seed").addEventListener("input", function () { var v = this.value.replace(/\D/g, "").slice(0, 10); if (v !== this.value) this.value = v; this.removeAttribute("aria-invalid"); $("mp-seedhelp").textContent = "Leave blank for a random map."; $("mp-seedhelp").classList.remove("bad"); });
    $("mp-rand").addEventListener("click", function () {
      if (!index) return; kind = "family"; $("mp-kind").value = "family"; $("mp-q").value = ""; cache = {}; liveNote = "";
      var f = index.families[Math.floor(Math.random() * index.families.length)]; cur = f.id; idx = Math.floor(Math.random() * f.n); render();
      var b = document.querySelector('#mp-list [aria-pressed="true"]'); if (b && b.scrollIntoView) b.scrollIntoView({ block: "nearest" });
    });
    var cv = $("mp-canvas"), fr = $("mp-frame");
    GLR = window.NovaGL && !/[?&]nogl\b/.test(location.search) ? NovaGL.create($("mp-gl")) : null;
    if (GLR && GLR.software && !/[?&]gl\b/.test(location.search)) GLR = null; // an imitation graphics card is slower than plain drawing: use that instead (?gl forces it)
    document.addEventListener("visibilitychange", glKick); window.addEventListener("hashchange", function () { setTimeout(glKick, 0); });
    fr.addEventListener("mousemove", function (e) { var rr = fr.getBoundingClientRect(); ptr = [e.clientX - rr.left, e.clientY - rr.top]; if (drag || e.target.closest(".zoomer, .mapchips")) return; hover = tileAt(e); showTip(); paint(); });
    fr.addEventListener("mouseleave", function () { ptr = null; hover = null; showTip(); paint(); });
    fr.addEventListener("click", function (e) {
      if (moved || e.target.closest(".zoomer, .mapchips")) return; // the end of a drag is not a click
      if (woke) { woke = false; return; } // the click that wakes the map does not also pin a tile
      var p = tileAt(e); if (!p) return;
      pin = pin && pin.x === p.x && pin.y === p.y ? null : p; showTip();
      showTip(); paint();
    });
    fr.addEventListener("wheel", function (e) {
      if (!active) { $("mp-wheel").hidden = false; clearTimeout(hintT); hintT = setTimeout(function () { $("mp-wheel").hidden = true; }, 1600); return; }
      e.preventDefault(); var p = framePt(e); zoomAt(Math.exp(-Math.max(-240, Math.min(240, e.deltaY)) * 0.0022), p[0], p[1]); showTip(); }, { passive: false });
    fr.addEventListener("dblclick", function (e) { if (e.target.closest(".zoomer")) return; var p = framePt(e); zoomAt(e.shiftKey ? 0.5 : 2, p[0], p[1]); });
    fr.addEventListener("pointerdown", function (e) {
      if (e.target.closest(".zoomer")) return; // the buttons are not a drag handle
      pts[e.pointerId] = framePt(e); var ids = Object.keys(pts);
      if (ids.length === 2) { pinch = Math.hypot(pts[ids[0]][0] - pts[ids[1]][0], pts[ids[0]][1] - pts[ids[1]][1]); drag = null; }
      else { goal = null; drag = { x: e.clientX, y: e.clientY, vx: V.x, vy: V.y }; moved = false; e.preventDefault(); fr.focus({ preventScroll: true }); }
    });
    window.addEventListener("pointermove", function (e) {
      if (!pts[e.pointerId]) return; pts[e.pointerId] = framePt(e); var ids = Object.keys(pts);
      if (ids.length === 2 && pinch) {
        var a = pts[ids[0]], b = pts[ids[1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (d > 0) { zoomAt(d / pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, true); pinch = d; moved = true; }
      } else if (drag) {
        var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!moved && Math.abs(dx) + Math.abs(dy) < 5) return;
        moved = true; showTip(); fr.classList.add("dragging"); V.x = drag.vx + dx; V.y = drag.vy + dy; applyView();
      }
    });
    var up = function (e) { delete pts[e.pointerId]; pinch = 0; drag = null; fr.classList.remove("dragging"); setTimeout(function () { moved = false; }, 0); };
    window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
    fr.addEventListener("keydown", function (e) {
      var w = fr.clientWidth / 2, h = fr.clientHeight / 2, k = e.key, step = 60;
      if (k === "+" || k === "=") zoomAt(1.4, w, h); else if (k === "-" || k === "_") zoomAt(1 / 1.4, w, h); else if (k === "0") resetView();
      else if (k === "ArrowLeft") { V.x += step; applyView(); } else if (k === "ArrowRight") { V.x -= step; applyView(); }
      else if (k === "ArrowUp") { V.y += step; applyView(); } else if (k === "ArrowDown") { V.y -= step; applyView(); } else return;
      e.preventDefault();
    });
    $("mp-in").addEventListener("click", function () { zoomAt(1.5, fr.clientWidth / 2, fr.clientHeight / 2); });
    $("mp-out").addEventListener("click", function () { zoomAt(1 / 1.5, fr.clientWidth / 2, fr.clientHeight / 2); });
    $("mp-reset").addEventListener("click", resetView);
    fr.addEventListener("selectstart", function (e) { e.preventDefault(); }); fr.addEventListener("dragstart", function (e) { e.preventDefault(); });
    window.addEventListener("resize", applyView);
    ["mp-heat", "mp-reach", "mp-dash", "mp-hop"].forEach(function (id) { $(id).addEventListener("change", function () {
      if (id === "mp-heat" && this.checked && shown && info && !pathField()) { // nothing to measure to yet: start with the first altar, so the field shows straight away
        var found = null; for (var y = 0; y < shown.h && !found; y++) for (var x = 0; x < shown.w; x++) if (shown.rows[y][x] === "A") { found = { x: x, y: y }; break; }
        if (found) pin = found;
      } showTip(); paint(); if (glOn) glKick(); }); });
    $("maps").addEventListener("click", function (e) { var t = e.target.closest("[data-why]"); if (!t || !shown || !shown.why) return; whySel = +t.dataset.why; if (t.closest("#mp-picks")) $("mp-whys").closest("details").open = true; panel(shown); showPicks(shown.why.p.map(function (q) { return q[0]; })); });
    $("mp-whys").closest("details").addEventListener("toggle", function () { if (shown && shown.why) showPicks(shown.why.p.map(function (q) { return q[0]; })); }); // choose a champion: its card opens and the numbers its seat depends on are marked
    document.addEventListener("click", function (e) { var l = e.target.closest && e.target.closest("[data-walkfield]"), n = 0; if (!l) return; // a link beside a claim on another tab opens the map with its walk field on (and the dash or the crystal hop, if the link names them)
      var go = function () { if (!(shown && info) && ++n < 40) return setTimeout(go, 150); [["mp-heat", true], ["mp-dash", /dash/.test(l.dataset.walkfield)], ["mp-hop", /hop/.test(l.dataset.walkfield)]].forEach(function (q) { var el = $(q[0]); if (el.checked !== q[1]) { el.checked = q[1]; el.dispatchEvent(new Event("change")); } }); $("mp-frame").scrollIntoView({ block: "center", behavior: "smooth" }); };
      setTimeout(go, 60); });
    setInterval(function () { // the breeze, close up
      if (STILL || !breeze || !glOn || !shown || !settled || drag || goal || document.hidden || !document.getElementById("maps").classList.contains("active")) return;
      if (!$("mp-sharp").classList.contains("on") || (rest.kind !== "sway" && rest.kind !== "patch") || performance.now() - sharpAt < 100) return;
      var t = performance.now(); sharpen("tick");
      requestAnimationFrame(function () { requestAnimationFrame(function () { // did that frame reach the screen promptly?
        slowRun = performance.now() - t > 55 ? slowRun + 1 : Math.max(0, slowRun - 1);
        if (slowRun >= 8) { slowRun = 0; setBreeze(false, "Turned off because this device was struggling to animate it. Click to turn it back on."); }
      }); });
    }, 40);
    // The wheel zooms only after a click on the map, so scrolling the page past it is never hijacked.
    var active = false, hintT = 0;
    var setActive = function (on) { active = on; fr.classList.toggle("live", on); if (on) $("mp-wheel").hidden = true; showTip(); };
    document.addEventListener("pointerdown", function (e) { var inside = fr.contains(e.target); woke = inside && !active; setActive(inside); }, true);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") setActive(false); });
    $("mp-wide").addEventListener("click", function () {
      var on = document.querySelector(".mapgrid").classList.toggle("wide"); this.setAttribute("aria-pressed", on); this.textContent = on ? "Shrink" : "Expand";
      requestAnimationFrame(function () { resetView(); paint(); $("mp-wrap").scrollIntoView({ block: "start", behavior: "smooth" }); });
    });
    fetch("data/index.json").then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) {
        index = d; $("mp-kind").options[1].textContent = "Official maps (" + d.pool.length + ")";
        render();
      })
      .catch(function () { $("mp-name").textContent = "Maps could not be loaded"; $("mp-desc").textContent = "The map files could not be fetched. Reload the page to try again."; });
  } };
})();
