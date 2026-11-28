// Process view: the sequential test simulator and the idea-to-live stepper.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var BARS = {
    deadline: { looks: [1000, 2000, 4000], z: [3.0, 2.2, 1.5], stop: [0.5, 0.6] },
    full: { looks: [1650, 3300, 8100, 12000], z: [4.0, 3.52, 1.5, 1.3], stop: [0.5, 0.6], gate: 0.85 }
  };
  function gauss() { var u = 1 - Math.random(), v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283185307 * v); }
  function phi(z) { // normal CDF
    var t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2);
    var p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
    return z > 0 ? 1 - p : p;
  }
  // One candidate. Each map is two games (both seats), so a map scores 0, .5 or 1.
  function run(p, bar) {
    var sd = Math.sqrt(p * (1 - p) / 2), sum = 0, n = 0, rows = [], res = null;
    for (var k = 0; k < bar.looks.length && !res; k++) {
      var add = bar.looks[k] - n; sum += add * p + Math.sqrt(add) * sd * gauss(); n = bar.looks[k];
      var mean = sum / n, z = (mean - 0.5) / (Math.sqrt(0.125) / Math.sqrt(n)), los = phi(z), last = k === bar.looks.length - 1, d;
      if (z >= bar.z[k] && mean > 0.5) { d = "pass"; res = "pass"; }
      else if (last) { d = "fail"; res = "fail"; }
      else if (bar.gate && k === bar.looks.length - 2) { if (los >= bar.gate) d = "continue"; else { d = "stop"; res = "fail"; } }
      else if (los < bar.stop[k]) { d = "stop"; res = "fail"; }
      else d = "continue";
      rows.push({ n: n, mean: mean, z: z, los: los, need: bar.z[k], d: d });
    }
    return { rows: rows, pass: res === "pass", maps: n };
  }
  function pval() { return +$("sq-p").value / 1000; }
  function label() { $("sq-po").textContent = pval().toFixed(3) + (pval() > 0.5 ? " (better)" : pval() < 0.5 ? " (worse)" : " (no change)"); }
  function head(bar) {
    return "<thead><tr><th>Look</th><th>Maps</th><th>Score</th><th>z</th><th>Needs z</th><th>LOS</th><th>Decision</th></tr></thead>";
  }
  function one() {
    var bar = BARS[$("sq-bar").value], r = run(pval(), bar), W = { pass: "ok", fail: "bad", stop: "bad", "continue": "wait" };
    var T = { pass: "pass", fail: "fail", stop: "stop early", "continue": "play on" };
    $("sq-looks").innerHTML = head(bar) + "<tbody>" + bar.looks.map(function (n, i) {
      var x = r.rows[i];
      if (!x) return '<tr><td class="n">' + (i + 1) + '</td><td class="n">' + n.toLocaleString() + '</td><td colspan="5" class="n">not played</td></tr>';
      return '<tr><td class="n">' + (i + 1) + '</td><td class="n">' + n.toLocaleString() + '</td><td class="n">' + x.mean.toFixed(4) + '</td><td class="n">' + x.z.toFixed(2) + '</td><td class="n">' + x.need.toFixed(2) + '</td><td class="n">' + Math.round(100 * x.los) + '%</td><td><span class="pill ' + W[x.d] + '">' + T[x.d] + "</span></td></tr>";
    }).join("") + "</tbody>";
    var v = $("sq-verdict"), truth = pval() > 0.5 ? "a real improvement" : pval() < 0.5 ? "really worse" : "no real change";
    v.className = "verdict " + (r.pass ? "ok" : "bad");
    v.textContent = (r.pass ? "Shipped" : "Rejected") + " after " + r.maps.toLocaleString() + " maps. The candidate was " + truth + ", so this was " +
      (r.pass === (pval() > 0.5) ? "the right call." : r.pass ? "a false pass." : pval() === 0.5 ? "the right call." : "a missed gain.");
  }
  function many() {
    var bar = BARS[$("sq-bar").value], N = 1000, pass = 0, maps = 0, p = pval();
    $("sq-looks").innerHTML = ""; $("sq-verdict").className = "verdict"; $("sq-verdict").textContent = "1,000 candidates tested: the totals are below.";
    for (var i = 0; i < N; i++) { var r = run(p, bar); if (r.pass) pass++; maps += r.maps; }
    var full = bar.looks[bar.looks.length - 1], avg = maps / N;
    $("sq-agg").innerHTML =
      '<div class="aggrow"><span>Shipped</span><div class="track"><div class="fill' + (p > 0.5 ? "" : " bad") + '" style="width:' + (100 * pass / N) + '%"></div></div><b>' + (100 * pass / N).toFixed(1) + "%</b></div>" +
      '<div class="aggrow"><span>Maps played</span><div class="track"><div class="fill sh" style="width:' + (100 * avg / full) + '%"></div></div><b>' + Math.round(avg).toLocaleString() + "</b></div>" +
      '<p class="hint">Of 1,000 candidates with a true win rate of ' + p.toFixed(3) + ", " + pass + " shipped. Early stops and early passes cut the average read to " + Math.round(100 * avg / full) + "% of the " + full.toLocaleString() + "-map maximum." +
      (p <= 0.5 ? (pass ? " Every one of those ships is a false pass." : " None slipped through.") : p < 0.51 ? " A gain this small is mostly missed, which is why near misses got one more read." : "") + "</p>";
  }

  var STEPS = [
    ["Measure first", "Count how often the idea would fire before telling any story about it. A mechanism that fires zero times changes no game and stays closed. One that fires at all gets built and read.", "Changed-map share is not firing: count firings."],
    ["Build behind a flag", "Copy the current bot and put the change behind an on/off switch, one switch per idea, so its effect can be measured on its own.", "If any of the new code runs with the switch off, the comparison is spoiled."],
    ["Prove the switch is harmless", "With the switch off, the new build must play 40 of 40 games move for move like the current bot, with no crashes. With it on, the new rule must actually trigger.", "Without identity, a test measures the merge, not the idea."],
    ["Smallest read that decides", "Play paired games on new maps. When there are several versions of an idea they are tried side by side, and the winner is confirmed on maps it was not chosen on.", "The best of several options always looks better than it really is."],
    ["Queue it", "Queue the candidate. The queue merges it onto whatever is live by then, in batches.", "A bundle queued behind another must include the earlier one's switches."],
    ["Ship check", "The full test runs: new maps, saved maps it must not get worse on, three sparring bots, and checks on compute, deaths and crashes. A pass that went stale because another change shipped is re-read on the new live.", "Strong on the saved set but weak on fresh maps means overfit."],
    ["Submit", "A pass submits automatically and becomes the new live. Rolling back is one command to the previous version.", "Ladder rating was context only. Local tests decided."],
    ["When it fails", "A failed idea gets one pre-stated adaptation, then closes. Small positives that miss the bar go to a bank. A timeout never closes an idea.", "Re-running a test and hoping for a luckier shuffle is not an adaptation."]
  ];
  var step = 0;
  function stepper() {
    $("st-list").innerHTML = STEPS.map(function (s, i) { return '<li><button type="button" data-step="' + i + '" aria-pressed="' + (i === step) + '">' + s[0] + "</button></li>"; }).join("");
    var s = STEPS[step];
    $("st-body").innerHTML = "<h4>" + s[0] + "</h4><p>" + s[1] + '</p><p class="hint">' + s[2] + "</p>" +
      '<div class="controls"><button type="button" class="b small" data-go="-1"' + (step ? "" : " disabled") + '>Back</button><button type="button" class="b small primary" data-go="1"' + (step < STEPS.length - 1 ? "" : " disabled") + ">Next</button></div>";
  }

  window.NovaProcess = { start: function () {
    label();
    $("sq-p").addEventListener("input", label);
    $("sq-one").addEventListener("click", one);
    $("sq-many").addEventListener("click", many);
    $("sq-bar").addEventListener("change", function () { $("sq-looks").innerHTML = ""; $("sq-agg").innerHTML = ""; $("sq-verdict").className = "verdict"; $("sq-verdict").textContent = "Press a button to run a test."; });
    $("st-list").addEventListener("click", function (e) { var b = e.target.closest("[data-step]"); if (b) { step = +b.dataset.step; stepper(); } });
    $("st-body").addEventListener("click", function (e) { var b = e.target.closest("[data-go]"); if (b && !b.disabled) { step += +b.dataset.go; stepper(); } });
    stepper();
  } };
})();
