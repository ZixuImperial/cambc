// Rule lab: small calculators for engine behaviour the team measured.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  function kv(pairs) {
    return '<div class="kv">' + pairs.map(function (p) { return "<div><b>" + p[1] + "</b><span>" + p[0] + "</span></div>"; }).join("") + "</div>";
  }

  /* ---- turn order ---- */
  var prio = {}, sel = 0;
  function bodies() {
    var a = +$("to-a").value, b = +$("to-b").value, out = [];
    for (var i = 0; i < a + b; i++) out.push({ id: i, team: i < a ? "A" : "B", p: prio[i] || 0 });
    return out;
  }
  function order(bs, round) {
    var srt = function (t) { return bs.filter(function (x) { return x.team === t; }).sort(function (x, y) { return y.p - x.p || x.id - y.id; }); };
    var first = round % 2 ? "A" : "B", f = srt(first), s = srt(first === "A" ? "B" : "A"), out = [];
    for (var i = 0; i < Math.max(f.length, s.length); i++) { if (f[i]) out.push(f[i]); if (s[i]) out.push(s[i]); }
    return out;
  }
  function turnOrder() {
    var bs = bodies(), r = Math.max(1, +$("to-r").value || 1);
    if (sel >= bs.length) sel = 0;
    $("to-prio").innerHTML = bs.map(function (b) {
      return "<label>" + b.team + b.id + ' priority<input type="number" data-p="' + b.id + '" value="' + b.p + '" min="-99" max="99"></label>';
    }).join("");
    var o1 = order(bs, r), o2 = order(bs, r + 1), me = bs[sel];
    var i1 = o1.findIndex(function (b) { return b.id === sel; }), i2 = o2.findIndex(function (b) { return b.id === sel; });
    var count = {};
    o1.slice(i1 + 1).concat(o2.slice(0, i2)).forEach(function (b) { if (b.team !== me.team) count[b.id] = (count[b.id] || 0) + 1; });
    function row(o, lab, from, to) {
      return '<div class="orow"><span>' + lab + '</span><div class="chips">' + o.map(function (b, i) {
        var between = b.team !== me.team && i >= from && i < to;
        return '<button type="button" class="chip' + (b.team === "B" ? " tb" : "") + (b.id === sel ? " sel" : "") + (between ? " between" : "") + '" data-sel="' + b.id + '">' + b.team + b.id + "</button>";
      }).join("") + "</div></div>";
    }
    var foes = bs.filter(function (b) { return b.team !== me.team; });
    var two = foes.filter(function (b) { return count[b.id] === 2; }), zero = foes.filter(function (b) { return !count[b.id]; });
    var name = function (b) { return b.team + b.id; };
    var msg = "Between " + name(me) + "'s turn in round " + r + " and its next turn, " +
      (two.length ? two.map(name).join(", ") + " acts twice" : "no foe acts twice") +
      (zero.length ? " and " + zero.map(name).join(", ") + " does not act at all." : ".") +
      (two.length || zero.length ? " A foe with two turns in a row can hit, then hit again or walk away, before you answer." : " Every foe gets exactly one turn.");
    $("to-out").innerHTML = '<div class="order">' + row(o1, "Round " + r, i1 + 1, o1.length) + row(o2, "Round " + (r + 1), 0, i2) + '<p class="hint">' + msg + "</p></div>";
  }

  /* ---- action sequencer ---- */
  var seq = [];
  var NAME = { walk: "Walk", basic: "Basic attack", reset: "Attack reset", dash: "Dash", spell: "Spell (excludes walking)" };
  function sequencer() {
    var ranged = $("sq-type").value === "ranged";
    var st = { walked: false, attack: true, cast: false, spelled: false, basics: 0 };
    var html = seq.map(function (a) {
      var no = "";
      if (a === "walk") {
        if (st.walked) no = "one walk per turn";
        else if (st.spelled) no = "spell then walk is refused (rc 127)";
        else if (ranged && st.basics) no = "ranged basic then walk is refused (rc 36)";
        else { st.walked = true; if (ranged) st.attack = false; }
      } else if (a === "basic") {
        if (!st.attack) no = ranged && st.walked && !st.basics ? "ranged walk then basic is refused (rc 41)" : "the attack is spent (rc 41)";
        else { st.attack = false; st.basics++; }
      } else if (a === "reset") {
        if (st.cast) no = "one cast per turn";
        else if (st.attack) no = "refused while the attack is still available (rc 26)";
        else { st.cast = true; st.attack = true; }
      } else if (a === "dash") {
        if (st.cast) no = "one cast per turn"; else st.cast = true;
      } else if (a === "spell") {
        if (st.cast) no = "one cast per turn";
        else if (st.walked) no = "walk then spell is refused (rc 126)";
        else { st.cast = true; st.spelled = true; }
      }
      return '<li class="' + (no ? "no" : "") + '"><span class="pill ' + (no ? "bad" : "ok") + '">' + (no ? "refused" : "ok") + "</span><span>" + NAME[a] + (no ? ": " + no : "") + "</span></li>";
    }).join("");
    $("sq-out").innerHTML = html || '<li class="no">Add actions above. Try walk, then basic attack, as a ranged champion.</li>';
    $("sq-reach").textContent = ranged
      ? "A reset restores the attack, not the walk, so walk, reset, basic works. A dash uses neither allowance: dash then basic reaches 2 + 3 = 5 tiles."
      : "A melee walk does not use the attack, so a melee champion must attack before a reset. Walk, dash, basic reaches 4 tiles.";
  }

  /* ---- prism ---- */
  function prism() {
    var g = +$("pr-g").value, s = +$("pr-s").value, emb = $("pr-t").checked;
    $("pr-go").textContent = g; $("pr-so").textContent = s;
    var f = 90 + 8 * s + 1.5 * g, f0 = 90 + 8 * s, t = g ? Math.max(1, Math.ceil(g / 10)) : 0;
    if (emb && t) t = Math.max(1, Math.ceil(0.67 * t));
    var r = function (x) { return +x.toFixed(1); };
    $("pr-out").innerHTML = kv([["Focus now", r(f)], ["Stun spell now", r(1.5 * f)], ["Area spell now", r(f)], ["Stun after banking", r(1.5 * f0)], ["Tribute channel", t ? t + (t === 1 ? " turn" : " turns") : "nothing to bank"]]) +
      '<p class="hint">' + (g ? "Banking " + g + " gems costs " + r(1.5 * (f - f0)) + " damage on every stun cast and stands her still for " + t + (t === 1 ? " turn" : " turns") + ". Dying with the bag gives all " + g + " gems to the killer." : "With an empty bag she is at her base Focus.") + "</p>";
  }

  /* ---- capture ---- */
  function capture() {
    var e = $("cp-e").value, pay = e === "none" || e === "3" ? 6 : e === "2" ? 5 : 4;
    var g = Math.max(1, +$("cp-g").value || 1), n = +$("cp-n").value, base = Math.floor(g / n), rem = g - base * n, cells = "";
    for (var i = 0; i <= 6; i++) {
      var cls = i === pay ? "pay" : i > 0 && i < pay ? "run" : "", note = i === 0 ? "step on" : i === pay ? "paid" : i < pay ? "timer" : "";
      cells += '<div class="' + cls + '">R' + (i ? "+" + i : "") + "<small>" + (note || "&nbsp;") + "</small></div>";
    }
    var shares = []; for (var k = 0; k < n; k++) shares.push(base + (k === 0 ? rem : 0));
    $("cp-out").innerHTML = '<div class="timeline">' + cells + '</div><p class="hint">Paid at the start of R+' + pay + ". " +
      (e === "3" ? "An emblem holder who joins after R+2 gains nothing. " : "") +
      "An empty moment on the tiles, even between two turns, resets the timer.</p>" +
      kv([["Shares of " + g + " gems", shares.join(", ")]]) +
      '<p class="hint">Each share is floored and the whole remainder goes to the lowest id. Each share then gets its holder\'s own bonuses.</p>';
  }

  /* ---- camp damage ---- */
  var HP = [["Cassi", 600], ["Issac", 900], ["Ryth", 1200], ["Vesper Vale", 1000], ["Prism", 700], ["Stellar", 650], ["Vendetta", 900], ["Marcella", 1200], ["Tavi", 900], ["Willow", 700], ["Ren", 900], ["Varg", 1000], ["Heart of Ruin", 1000]];
  function campDamage() {
    var base = +$("cd-c").value, hp = +$("cd-h").value, d = base * ($("cd-j").checked ? 0.7 : 1) * ($("cd-d").checked ? 0.9 : 1);
    $("cd-out").innerHTML = kv([["Damage per hit", +d.toFixed(1)], ["Base health", hp], ["Hits to die", Math.ceil(hp / d)]]) +
      '<p class="hint">Jungle cuts camp damage by 30% and Durability cuts all damage by 10%. Together this camp\'s ' + base + ' becomes ' + (+(base * 0.63).toFixed(1)) + '. Only a finished emblem counts: four Jungle shards change nothing.</p>';
  }

  window.NovaRules = { start: function () {
    $("cd-h").innerHTML = HP.map(function (h) { return '<option value="' + h[1] + '">' + h[0] + " (" + h[1] + ")</option>"; }).join("");
    ["to-a", "to-b", "to-r"].forEach(function (id) { $(id).addEventListener("input", turnOrder); });
    $("to-prio").addEventListener("change", function (e) { var i = e.target.dataset.p; if (i !== undefined) { prio[i] = +e.target.value || 0; turnOrder(); } });
    $("to-out").addEventListener("click", function (e) { var b = e.target.closest("[data-sel]"); if (b) { sel = +b.dataset.sel; turnOrder(); } });
    document.querySelectorAll("[data-sq]").forEach(function (b) {
      b.addEventListener("click", function () { if (b.dataset.sq === "clear") seq = []; else if (seq.length < 8) seq.push(b.dataset.sq); sequencer(); });
    });
    $("sq-type").addEventListener("change", sequencer);
    ["pr-g", "pr-s", "pr-t"].forEach(function (id) { $(id).addEventListener("input", prism); });
    ["cp-e", "cp-g", "cp-n"].forEach(function (id) { $(id).addEventListener("input", capture); });
    ["cd-c", "cd-h", "cd-j", "cd-d"].forEach(function (id) { $(id).addEventListener("input", campDamage); });
    seq = ["walk", "basic", "reset", "basic"];
    turnOrder(); sequencer(); prism(); capture(); campDamage();
  } };
})();
