// Results tab: ladder rating over the season with numbered key moments, and versions shipped per day beneath it on
// the same time axis. Two small charts, not one chart with two scales.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var NS = "http://www.w3.org/2000/svg", DAY = 864e5, W = 880, L = 52, R = 46, H1 = 290, H2 = 96;
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;"); }
  function day(t) { return new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }); }
  function stamp(t) { return day(t) + ", " + new Date(t).toISOString().slice(11, 16) + " UTC"; }

  function build(elo, vers) {
    var pts = elo.points.map(function (p) { return { t: Date.parse(p[0]), r: p[1], rank: p[2] }; });
    var ships = {}; vers.versions.forEach(function (v) { var d = v[1].slice(0, 10); ships[d] = (ships[d] || 0) + 1; });
    var days = Object.keys(ships).sort(), t0 = Date.parse(days[0] + "T00:00Z"), t1 = Date.parse("2026-11-16T00:00Z");
    var X = function (t) { return L + (W - L - R) * (t - t0) / (t1 - t0); };
    var lo = 1300, hi = 3000, PT = 30, PB = 62, Y = function (r) { return PT + (H1 - PT - PB) * (1 - (r - lo) / (hi - lo)); };
    var Yr = function (k) { return PT + (H1 - PT - PB) * Math.log(k) / Math.log(500); }; // rank, 1 at the top, on a log scale so the top ranks spread out
    var s = '<svg viewBox="0 0 ' + W + " " + H1 + '" role="img" aria-label="Ladder rating from ' + day(pts[0].t) + " to " + day(pts[pts.length - 1].t) + ": " + pts[0].r.toLocaleString("en-GB") + " rising to " + pts[pts.length - 1].r.toLocaleString("en-GB") + '">';
    for (var g = 1500; g <= hi; g += 500) s += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(g) + '" y2="' + Y(g) + '"/><text class="ax" x="' + (L - 8) + '" y="' + (Y(g) + 4) + '" text-anchor="end">' + g.toLocaleString("en-GB") + "</text>";
    for (var t = t0; t < t1; t += 4 * DAY) s += '<text class="ax" x="' + X(t) + '" y="' + (H1 - 8) + '" text-anchor="middle">' + day(t) + "</text>";
    [1, 10, 100].forEach(function (k) { s += '<text class="ax rk" x="' + (W - R + 8) + '" y="' + (Yr(k) + 4) + '">#' + k + "</text>"; });
    s += '<text class="ax rk" x="' + (W - R + 8) + '" y="' + (PT - 14) + '">rank</text><text class="ax" x="' + (L - 8) + '" y="' + (PT - 14) + '" text-anchor="end">rating</text>';
    s += '<path class="rank" d="M' + pts.map(function (p) { return X(p.t).toFixed(1) + " " + Yr(p.rank).toFixed(1); }).join("L") + '"/>'; // rank sits behind the rating line, as on the competition site
    if (elo.uk && elo.uk.length) { // UK-ladder rank, worked out once a day from the UK teams' ratings: a stepped, dashed line
      var uk = elo.uk.map(function (p) { return [Date.parse(p[0]), p[1]]; }), dd = "M" + X(uk[0][0]).toFixed(1) + " " + Yr(uk[0][1]).toFixed(1);
      for (var u = 1; u < uk.length; u++) dd += "H" + X(uk[u][0]).toFixed(1) + "V" + Yr(uk[u][1]).toFixed(1);
      s += '<path class="ukrank" d="' + dd + "H" + X(pts[pts.length - 1].t).toFixed(1) + '"/>';
    }
    (elo.events || []).forEach(function (ev) { var x = X(Date.parse(ev.t)), y = H1 - PB + 14; // tournaments along the foot of the plot
      s += '<line class="ev" x1="' + x + '" x2="' + x + '" y1="' + PT + '" y2="' + y + '"/><path class="evd" d="M' + x + " " + (y - 5) + "l5 5l-5 5l-5 -5z" + '"/><text class="evt" x="' + x + '" y="' + (y + 20) + '" text-anchor="middle">' + esc(ev.name) + "</text>"; });
    var last = pts[pts.length - 1], peak = pts.reduce(function (m, p) { return p.r > m.r ? p : m; }, pts[0]);
    s += '<path class="line" d="M' + pts.map(function (p) { return X(p.t).toFixed(1) + " " + Y(p.r).toFixed(1); }).join("L") + '"/>';
    s += '<circle class="pt" cx="' + X(peak.t) + '" cy="' + Y(peak.r) + '" r="4.5"/>';
    s += '<circle class="pt" cx="' + X(last.t) + '" cy="' + Y(last.r) + '" r="4.5"/>';
    elo.marks.forEach(function (m, i) { var x = X(Date.parse(m.t)); s += '<line class="mk" x1="' + x + '" x2="' + x + '" y1="' + PT + '" y2="' + (H1 - PB) + '"/><circle class="mkc" data-mk="' + i + '" cx="' + x + '" cy="' + (PT - 12) + '" r="9"><title>Go to turning point ' + (i + 1) + '</title></circle><text class="mkt" x="' + x + '" y="' + (PT - 8) + '" text-anchor="middle">' + (i + 1) + "</text>"; });
    s += '<circle class="probe pw" id="elo-pw" r="4" cx="-9" cy="-9" style="display:none"/><circle class="probe pu" id="elo-pu" r="4" cx="-9" cy="-9" style="display:none"/><circle class="probe pr" id="elo-pr" r="4.5" cx="-9" cy="-9" style="display:none"/>';
    s += '<line class="cross" id="elo-cross" y1="' + PT + '" y2="' + (H1 - PB) + '" x1="-9" x2="-9" style="display:none"/></svg>';
    var max = Math.max.apply(null, days.map(function (d) { return ships[d]; })), bw = (W - L - R) / ((t1 - t0) / DAY) - 2, Yb = function (n) { return 8 + (H2 - 30) * (1 - n / 80); };
    var b = '<svg viewBox="0 0 ' + W + " " + H2 + '" role="img" aria-label="Versions shipped per day, peaking at ' + max + '">';
    [0, 40, 80].forEach(function (n) { b += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + Yb(n) + '" y2="' + Yb(n) + '"/><text class="ax" x="' + (L - 8) + '" y="' + (Yb(n) + 4) + '" text-anchor="end">' + n + "</text>"; });
    days.forEach(function (d) { var x = X(Date.parse(d + "T00:00Z")) + 1, y = Yb(ships[d]); b += '<path class="bar" d="M' + x + " " + Yb(0) + "V" + (y + 3) + "q0 -3 3 -3h" + (bw - 6) + "q3 0 3 3V" + Yb(0) + 'z"/>'; });
    b += "</svg>";
    $("elo").innerHTML = '<p class="elo-key"><span><i class="k1"></i>Rating (left)</span><span><i class="k2"></i>World rank (right, #1 at the top)</span><span><i class="k5"></i>UK rank, approximate</span><span><i class="k3"></i>Tournament seeded</span><span><i class="k4">1</i>Turning point</span></p><p class="elo-read" id="elo-tip" aria-live="off"></p><div class="elo-plot" id="elo-plot">' + s + '</div><p class="elo-cap">Versions shipped per day</p>' + b +
      '<ol class="elo-marks">' + elo.marks.map(function (m, i) { return '<li id="elo-mk-' + i + '"><b>' + esc(m.title) + '</b> <span>' + day(Date.parse(m.t)) + "</span><p>" + esc(m.text) + "</p></li>"; }).join("") + "</ol>" +
      '<h4 class="elo-h">When each tournament was seeded</h4><ol class="events small">' + (elo.events || []).map(function (ev) { return '<li><span class="when">' + day(Date.parse(ev.t)) + "</span><b>" + esc(ev.name) + "</b><p>" + esc(ev.text) + "</p></li>"; }).join("") + "</ol>" +
      '<details class="fold"><summary>The numbers as a table</summary><div class="tblwrap"><table><thead><tr><th>When</th><th>Rating</th><th>Rank</th></tr></thead><tbody>' + pts.filter(function (p, i) { return i % 6 === 0 || i === pts.length - 1 || p === peak; }).map(function (p) { return "<tr><td>" + stamp(p.t) + '</td><td class="n">' + p.r.toLocaleString("en-GB") + '</td><td class="n">' + (p.rank || "") + "</td></tr>"; }).join("") + "</tbody></table></div></details>";
    var plot = $("elo-plot"), tip = $("elo-tip"), cross = $("elo-cross");
    var rest = "<b>Peak " + peak.r.toLocaleString("en-GB") + "</b> on " + day(peak.t) + ", world rank " + peak.rank + " <span>·</span> <b>Finish " + last.r.toLocaleString("en-GB") + "</b>, world rank " + last.rank + ", UK rank 1" + " <span>· hover or tap the chart for any point</span>";
    tip.innerHTML = rest; // the readout sits above the chart, so nothing covers the line
    var ukNow = null, dot = function (id, x, y) { var el = $(id); el.setAttribute("cx", x); el.setAttribute("cy", y); el.style.display = x < 0 ? "none" : ""; };
    var ukAt = function (t) { // the UK rank on the daily line at or before a moment
      var r = null; (elo.uk || []).forEach(function (p) { if (Date.parse(p[0]) <= t) r = p[1]; });
      ukNow = r; return r === null ? "" : ' <span>·</span> <span class="uk">UK rank about ' + r + "</span>";
    };
    var probe = function (e) {
      var box = plot.getBoundingClientRect(), k = box.width / W, sx = (e.clientX - box.left) / k, best = pts[0];
      pts.forEach(function (p) { if (Math.abs(X(p.t) - sx) < Math.abs(X(best.t) - sx)) best = p; });
      var x = X(best.t), d0 = new Date(best.t).toISOString().slice(0, 10);
      cross.setAttribute("x1", x); cross.setAttribute("x2", x); cross.style.display = "";
      tip.innerHTML = "<b>" + best.r.toLocaleString("en-GB") + "</b> rating <span>·</span> world rank " + best.rank + ukAt(best.t) + " <span>·</span> " + stamp(best.t) + " <span>·</span> " + (ships[d0] || 0) + " versions shipped that day";
      dot("elo-pr", x, Y(best.r)); dot("elo-pw", x, Yr(best.rank)); dot("elo-pu", ukNow === null ? -9 : x, ukNow === null ? -9 : Yr(ukNow)); // a dot on each line at the point being read
    };
    plot.addEventListener("click", function (ev) { var c = ev.target.closest && ev.target.closest("[data-mk]"); if (!c) return; var li = document.getElementById("elo-mk-" + c.getAttribute("data-mk")); if (li) { li.scrollIntoView({ block: "center", behavior: "smooth" }); li.classList.add("flash"); setTimeout(function () { li.classList.remove("flash"); }, 1600); } });
    plot.addEventListener("pointermove", probe); plot.addEventListener("pointerdown", probe); // a tap works where there is no hover
    plot.addEventListener("pointerleave", function () { tip.innerHTML = rest; ["elo-pr", "elo-pw", "elo-pu"].forEach(function (id) { dot(id, -9, -9); }); cross.setAttribute("x1", -9); cross.setAttribute("x2", -9); cross.style.display = "none"; });
  }
  window.NovaElo = { start: function () {
    if (!$("elo")) return;
    Promise.all(["data/elo.json", "data/versions.json"].map(function (u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); }); }))
      .then(function (a) { build(a[0], a[1]); }).catch(function () { $("rating").hidden = true; });
  } };
})();
