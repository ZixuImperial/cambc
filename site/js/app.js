// Router, theme switch and start-up.
(function () {
  var root = document.documentElement, VIEWS = ["overview", "basics", "games", "results", "strategy", "tricks", "process", "maps", "sandbox", "lessons"];
  root.classList.add("js");

  function show() {
    var id = (location.hash || "#overview").slice(1), spot = null;
    if (VIEWS.indexOf(id) < 0) { spot = document.getElementById(id); var sec = spot && spot.closest(".view"); id = sec && VIEWS.indexOf(sec.id) >= 0 ? sec.id : "overview"; if (id === "overview") spot = null; } // a link to a section inside a tab
    VIEWS.forEach(function (v) { document.getElementById(v).classList.toggle("active", v === id); });
    document.querySelectorAll("#tabs a").forEach(function (a) {
      if (a.getAttribute("href") === "#" + id) { a.setAttribute("aria-current", "page"); var bar = a.parentNode; bar.scrollLeft = a.offsetLeft - bar.clientWidth / 2 + a.offsetWidth / 2; } else a.removeAttribute("aria-current");
    });
    var cur = document.querySelector('#tabs a[aria-current]'); document.title = (cur ? cur.textContent + " · " : "") + "nova postmortem";
    for (var d = spot && spot.closest("details"); d; d = d.parentElement && d.parentElement.closest("details")) d.open = true; // a link into a fold opens it
    if (spot) { spot.scrollIntoView({ block: "start" }); setTimeout(function () { spot.scrollIntoView({ block: "start" }); }, 700); } else window.scrollTo(0, 0); // again once the tab has drawn and its height is known
  }
  window.addEventListener("hashchange", show);
  // Depth sits behind folds (details.fold.more). Each tab that has some gets one control in its own navigation to open or close all of them.
  document.querySelectorAll(".view").forEach(function (v) {
    var folds = v.querySelectorAll("details.fold.more"), nav = v.querySelector("nav.toc"); if (!folds.length || !nav) return;
    var b = document.createElement("button"); b.type = "button"; b.className = "foldall"; b.setAttribute("aria-pressed", "false"); b.textContent = "Open all detail";
    b.addEventListener("click", function () { var on = b.getAttribute("aria-pressed") !== "true"; folds.forEach(function (f) { f.open = on; }); b.setAttribute("aria-pressed", on); b.textContent = on ? "Close all detail" : "Open all detail"; });
    nav.appendChild(b);
  });

  function isDark() {
    var t = root.getAttribute("data-theme");
    return t ? t === "dark" : !!(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
  }
  try { var saved = localStorage.getItem("nova-theme"); if (saved === "dark" || saved === "light") root.setAttribute("data-theme", saved); } catch (e) { /* storage blocked */ }
  var tint = document.querySelector('meta[name="theme-color"]'), osDark = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  function themeLabel() { document.getElementById("theme").textContent = isDark() ? "Light mode" : "Dark mode"; // names the mode the button switches to
    var bg = getComputedStyle(root).getPropertyValue("--bg").trim(); if (tint && bg) tint.setAttribute("content", bg); } // a phone's toolbar takes the page's colour in either mode. The accent written in the page is for link previews, which run no script
  themeLabel();
  if (osDark && osDark.addEventListener) osDark.addEventListener("change", themeLabel);
  document.getElementById("theme").addEventListener("click", function () {
    var next = isDark() ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try { localStorage.setItem("nova-theme", next); } catch (e) { /* storage blocked */ }
    document.dispatchEvent(new Event("nova:theme"));
    themeLabel();
  });

  // Tournament and ladder facts pulled from the platform (data/results.json).
  fetch("data/results.json").then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
    if (!d || !d.tournaments || !d.tournaments.length) return;
    var esc = function (s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;"); };
    document.getElementById("events").innerHTML = d.tournaments.map(function (t) { // one card per event, in date order
      return '<li class="' + esc(t.tone || "") + '"><span class="when">' + esc(t.date) + "</span><b>" + esc(t.name) + '</b><strong>' + esc(t.place) + "</strong><small>" + esc(t.field) + "</small><p>" + esc(t.note) + "</p></li>"; }).join("");
    var h = "";
    if (d.us) h += "<p>On the ladder BattleCats finished with a rating of " + d.us.rating.toLocaleString("en-GB") + " after " + d.us.matches.toLocaleString("en-GB") + " ranked matches, rank " + d.us.rank + " of " + d.total + (d.us.peak ? ". Its peak was " + d.us.peak.rating.toLocaleString("en-GB") + ", rank " + d.us.peak.rank : "") + ".</p>";
    if (d.finalists && d.finalists.length) {
      var top = Math.max.apply(null, d.finalists.map(function (f) { return f.rating; })), low = Math.min.apply(null, d.finalists.map(function (f) { return f.rating; })) - 100;
      h += "<h4>The 16 finalists, by ladder rank among all " + d.total + " teams</h4>" + '<div class="tblwrap"><table><thead><tr><th>Ladder rank</th><th>Team</th><th>Route</th><th>Rating</th><th></th></tr></thead><tbody>' +
        d.finalists.map(function (f) {
          return "<tr" + (f.us ? ' class="us"' : "") + '><td class="n">' + f.rank + "</td><td>" + esc(f.name) + "</td><td>" + esc(f.route) + '</td><td class="n">' + f.rating.toLocaleString("en-GB") + '</td><td class="barcell"><div class="track"><div class="fill' + (f.us ? " usf" : " sh") + '" style="width:' + Math.round(100 * (f.rating - low) / (top - low)) + '%"></div></div></td></tr>';
        }).join("") + '</tbody></table></div><p class="hint">Ladder rank comes from ranked matches and is separate from the finals result. These are the ratings when the ladder froze.</p>';
    }
    document.getElementById("tournaments").innerHTML = h;
    // Optional in results.json: "brackets": [{ "title", "note", "groups": [{ "title", "rounds": [{ "round", "matches": [{ "a", "b", "score", "winner" }] }] }], "placings" }].
    if (d.brackets && d.brackets.length) {
      var row = function (t, sd, sc, won) { return '<span class="' + (won ? "won" : "") + (t === "BattleCats" ? " us" : "") + '">' + (sd ? "<i>#" + sd + "</i>" : "") + "<em>" + esc(t) + "</em><b>" + esc(sc) + "</b></span>"; };
      var tie = function (m, extra) {
        if (m.more) return '<div class="tie more"' + (extra || "") + "><span><em>" + esc(m.more) + "</em></span><span><em>" + esc(m.sub || "") + "</em></span></div>"; // rounds folded away
        var sc = (m.score || "").split("-"), aw = m.a === m.winner; return '<div class="tie"' + (extra || "") + ">" + row(m.a, m.sa, aw ? sc[0] : sc[1], aw) + row(m.b, m.sb, aw ? sc[1] : sc[0], !aw) + "</div>"; };
      // Brackets are drawn as on the competition site: one canvas, round columns, winners above losers, elbow connectors.
      var CW = 232, CH = 58, PX = 280, PY = 74, TOP = 84, tree = function (T) {
        var by = {}, w = T.cols.length * PX - (PX - CW) + 32, h = 0, lines = "";
        T.matches.forEach(function (m) { by[m.n] = m; h = Math.max(h, TOP + m.y * PY + CH + 20); });
        T.matches.forEach(function (m) { (m.from || []).forEach(function (f) { var s = by[f], x0 = 16 + s.col * PX + CW, y0 = TOP + s.y * PY + CH / 2, x1 = 16 + m.col * PX, y1 = TOP + m.y * PY + CH / 2, xm = x1 - (PX - CW) / 2; lines += "M" + x0 + " " + y0 + "H" + xm + "V" + y1 + "H" + x1; }); });
        return '<div class="tree" tabindex="0" role="group" aria-label="Bracket. Drag or use the arrow keys to move around." data-w="' + w + '" data-h="' + h + '"><div class="canvas" style="width:' + w + "px;height:" + h + 'px">' +
          '<svg width="' + w + '" height="' + h + '" aria-hidden="true"><path d="' + lines + '"/></svg>' +
          '<div class="heads">' + T.cols.map(function (c, i) { return '<h5 style="left:' + (16 + i * PX) + 'px">' + esc(c) + "</h5>"; }).join("") + "</div>" + // the round names stay at the top while you pan down
          (T.labels || []).map(function (l) { return '<h6 style="left:' + (16 + l.col * PX) + "px;top:" + (TOP + l.y * PY) + 'px">' + esc(l.text) + "</h6>"; }).join("") +
          T.matches.map(function (m) { return tie(m, ' style="left:' + (16 + m.col * PX) + "px;top:" + (TOP + m.y * PY) + 'px"'); }).join("") + "</div></div>";
      };
      // Each tournament folds open and shut on its chevron; the finals start open.
      var box = document.getElementById("bracket");
      box.innerHTML = "<h3>Tournament brackets</h3><p class=\"hint\">Drag a bracket to move around it; later rounds are off to the right.</p>" + d.brackets.map(function (B, i) {
        return '<details class="fold"' + (i ? "" : " open") + "><summary>" + esc(B.title) + "</summary>" + (B.note ? '<div class="prose"><p>' + esc(B.note) + "</p></div>" : "") + tree(B.tree) +
          '<p class="hint">Green is the series winner, the number is games won out of 21, and our series have a coral edge.' + (B.placings ? " Placings, worked out from the elimination order: " + B.placings.map(function (p) { return esc(p[0]) + " " + esc(p[1]); }).join("; ") + "." : "") + "</p></details>";
      }).join("");
      box.querySelectorAll(".tree").forEach(function (t) { var drag = null; // drag to pan, as on the site
        t.addEventListener("pointerdown", function (ev) { if (ev.button) return; drag = [ev.clientX, ev.clientY, t.scrollLeft, t.scrollTop]; t.setPointerCapture(ev.pointerId); t.classList.add("dragging"); });
        t.addEventListener("pointermove", function (ev) { if (!drag) return; t.scrollLeft = drag[2] - (ev.clientX - drag[0]); t.scrollTop = drag[3] - (ev.clientY - drag[1]); });
        ["pointerup", "pointercancel"].forEach(function (n) { t.addEventListener(n, function () { drag = null; t.classList.remove("dragging"); }); });
      });
    }
  }).catch(function () { /* the summary paragraph stands on its own */ });

  // Number boxes keep to their stated range: an out-of-range entry is pulled back and shown.
  document.addEventListener("change", function (e) {
    var el = e.target; if (!el || el.type !== "number") return;
    var v = parseFloat(el.value), lo = el.min === "" ? -Infinity : +el.min, hi = el.max === "" ? Infinity : +el.max, fixed = isNaN(v) ? (isFinite(lo) ? lo : 0) : Math.max(lo, Math.min(hi, v));
    if (String(fixed) !== el.value) { el.value = fixed; el.dispatchEvent(new Event("input", { bubbles: true })); }
  });


  // The finals recording: a poster first, the YouTube player only once it is asked for.
  var yt = document.getElementById("yt");
  if (yt) yt.addEventListener("click", function (e) {
    if (!e.target.closest(".poster")) return;
    yt.innerHTML = '<iframe src="https://www.youtube.com/embed/' + yt.dataset.id + '?autoplay=1&rel=0" title="Cambridge Battlecode 2026 finals" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>';
  });

  // Previous and next tab at the foot of every tab, in the order of the tab bar.
  VIEWS.forEach(function (v, i) {
    var view = document.getElementById(v), label = function (id) { var t = document.querySelector('#tabs a[href="#' + id + '"]'); return t ? t.textContent : id; };
    var nav = document.createElement("nav"); nav.className = "pager"; nav.setAttribute("aria-label", "Previous and next tab");
    nav.innerHTML = (i > 0 ? '<a class="pg-prev" href="#' + VIEWS[i - 1] + '"><i aria-hidden="true">\u2190</i><span><small>Previous</small><b>' + label(VIEWS[i - 1]) + "</b></span></a>" : "<span></span>") +
      '<a class="pg-top" href="#' + v + '">Back to top</a>' +
      (i + 1 < VIEWS.length ? '<a class="pg-next" href="#' + VIEWS[i + 1] + '"><span><small>Next</small><b>' + label(VIEWS[i + 1]) + '</b></span><i aria-hidden="true">\u2192</i></a>' : "<span></span>");
    nav.querySelector(".pg-top").addEventListener("click", function (e) { e.preventDefault(); window.scrollTo({ top: 0, behavior: "smooth" }); });
    view.appendChild(nav);
  });
  window.NovaRules.start(); window.NovaSandbox.start(); window.NovaMaps.start(); window.NovaProcess.start(); window.NovaGames.start(); window.NovaElo.start();
  // The process loop (.loop) lights up once, in order, when it scrolls into view.
  if ("IntersectionObserver" in window && !(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)) {
    var seq = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("play"); seq.unobserve(e.target); } }); }, { threshold: 0.5 });
    document.querySelectorAll(".loop").forEach(function (el) { // only where the order is the point; before-and-after strips read at a glance and stay still
      var n = 0; el.querySelectorAll("li").forEach(function (c) { c.style.setProperty("--i", n++); });
      el.classList.add("anim"); seq.observe(el);
    });
  } window.NovaThink.start();
  show();
})();
