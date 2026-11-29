// Tricks & code: the two animations of measured rules (a double turn, a capture).
(function () {
  var $ = function (id) { return document.getElementById(id); };
  /* ---- a capture, animated on a lane: tile 0 is our spawn, tiles 4 and 5 the cleared camp, tile 9 the next camp ---- */
  // Each frame is one round: where each champion stands (null = not in this scene), the capture count, and what is happening.
  var CL = [
    { who: [["heart", "Heart of Ruin"], ["prism", "Prism"]], frames: [
      { p: [5, 1], t: 0, cap: "Round R. Heart of Ruin killed the last monster and is standing on the camp. Prism, the carrier, is still four tiles away." },
      { p: [5, 2], t: 1, cap: "R+1. The count starts. Heart of Ruin holds the camp while Prism walks in." },
      { p: [5, 3], t: 2, cap: "R+2. Still holding." },
      { p: [5, 4], t: 3, cap: "R+3. Prism steps onto the camp. Arriving late does not restart the count.", fx: "join" },
      { p: [6, 4], t: 4, cap: "R+4. Only now does Heart of Ruin step off. The camp was never empty, so the count carries on.", fx: "leave" },
      { p: [8, 4], t: 5, cap: "R+5. Heart of Ruin is already on the way to the next camp." },
      { p: [9, 4], t: 6, pay: "+14 to Prism", cap: "R+6. Paid. Prism was the only one standing there, so all 14 gems are hers, with her own bonuses on top. The champion who cleared it lost no time waiting." }] },
    { who: [["heart", "Heart of Ruin"], ["prism", "Prism"]], frames: [
      { p: [5, 1], t: 0, cap: "Round R. The same camp, the same two champions." },
      { p: [5, 2], t: 1, cap: "R+1. The count starts." },
      { p: [5, 3], t: 2, cap: "R+2. Prism is one tile away." },
      { p: [6, 3], t: -1, cap: "R+3. Heart of Ruin steps off a turn early. For that one moment nobody is on the camp, and the count is wiped.", fx: "reset" },
      { p: [7, 4], t: 0, cap: "R+3, a moment later. Prism steps on. For the game this is a new capture.", fx: "join" },
      { p: [9, 4], t: 3, cap: "R+6. The first capture would have paid now. This one is half way." },
      { p: [9, 4], t: 6, pay: "+14 to Prism", cap: "R+9. Paid, three rounds late, for a gap of a single turn. So the champion leaving always waits until the other one is standing there." }] },
    { who: [["vendetta", "Vendetta"], null], frames: [
      { p: [5, null], t: 0, cap: "Round R. Vendetta has cleared a camp alone. She has gold to spend and the shop is at home." },
      { p: [5, null], t: 1, rc: 1, cap: "R+1. She starts a recall while she waits. A champion that is recalling still holds the capture.", fx: "recall" },
      { p: [5, null], t: 2, rc: 2, cap: "R+2. Two counts are running on the same tile: the capture and the recall." },
      { p: [5, null], t: 4, rc: 4, cap: "R+4. The recall takes five turns. Started one turn after stepping on, it ends just after the capture pays." },
      { p: [5, null], t: 5, rc: 5, cap: "R+5. Last turn of both." },
      { p: [5, null], t: 6, pay: "+14 to Vendetta", cap: "R+6. The capture pays at the start of the round, while she is still standing there." },
      { p: [0, null], t: 6, pay: "+14 to Vendetta", cap: "R+6, on her turn. The recall lands her at home, healed and in the shop. Waiting first and recalling after would have got her home in R+11.", fx: "home" }] }];
  var cpaMode = 0, cpaStep = -1, cpaTimer = null;
  function cpaDraw() {
    var S = CL[cpaMode], f = S.frames[Math.max(0, cpaStep)], tiles = "", i;
    for (i = 0; i < 10; i++) tiles += '<i class="ot-tile' + (i === 0 ? " cl-home" : i === 4 || i === 5 ? " cl-loot" + (f.t < 0 && cpaStep >= 0 ? " cl-wiped" : f.pay && cpaStep >= 0 ? " cl-paid" : "") : i === 9 ? " cl-next" : "") + '"><small>' + (i === 0 ? "our spawn" : i === 4 ? "cleared" : i === 5 ? "camp" : i === 9 ? "next camp" : "") + "</small></i>";
    var A = window.NovaArt, lane = $("cl-lane"); if (!$("cl-tiles")) lane.innerHTML = '<div class="cl-part" id="cl-tiles"></div><div class="cl-part" id="cl-units"></div>';
    var units = S.who.map(function (w, k) { if (!w || f.p[k] === null) return ""; var onLoot = f.p[k] === 4 || f.p[k] === 5, rc = f.rc && cpaStep >= 0 && onLoot; // each champion is the game's own sprite, on a tile tinted in our colour
      return '<span data-u="c' + k + '" class="cl-spr' + (k === 1 || cpaMode === 2 ? " carry" : "") + (rc ? " recalling" : "") + '" style="--p:' + f.p[k] + '" title="' + w[1] + '"><i class="sp-tile"></i>' + A.spr(w[1], "cast") + A.spr(w[1]) + (rc ? '<i class="sp-pie" style="--p:' + f.rc / 5 + '" title="Recall: ' + f.rc + ' of 5 turns"></i>' : "") + "</span>"; }).join("") +
      '<span data-u="next" class="cl-spr camp" style="--p:9" title="The next camp">' + A.spr("gold") + "</span>";
    $("cl-tiles").innerHTML = tiles; A.patch($("cl-units"), units);
    $("cl-round").textContent = cpaStep < 0 ? "" : f.cap.split(".")[0];
    $("cl-timer").innerHTML = cpaStep < 0 ? "" : f.pay ? '<em class="paid">' + f.pay + "</em>" : f.t < 0 ? '<em class="wiped">count wiped</em>' : "capture " + [1, 2, 3, 4, 5].map(function (n) { return '<i class="' + (n <= f.t ? "on" : "") + '"></i>'; }).join("") + (f.rc ? " &nbsp; recall " + [1, 2, 3, 4, 5].map(function (n) { return '<i class="rc ' + (n <= f.rc ? "on" : "") + '"></i>'; }).join("") : "");
    $("cpa-cap").textContent = cpaStep < 0 ? "" : f.cap.slice(f.cap.indexOf(".") + 2);
  }
  function cpaPlay(mode) {
    if (mode !== undefined) cpaMode = mode; clearInterval(cpaTimer); cpaStep = -1;
    document.querySelectorAll("#q-capture [data-cp]").forEach(function (b) { if (b.dataset.cp !== "again") b.setAttribute("aria-pressed", +b.dataset.cp === cpaMode); });
    cpaDraw(); cpaTimer = setInterval(function () { cpaStep++; cpaDraw(); if (cpaStep >= CL[cpaMode].frames.length - 1) clearInterval(cpaTimer); }, 1900);
    cpaStep = 0; cpaDraw();
  }

  /* ---- the double turn, animated: one champion walks in, then casts ---- */
  // Three a side. Ours are A1..A3, theirs B1..B3; A3 is the one with a spell that cannot follow a walk.
  var DA = [
    { r1: ["B1", "A1", "B2", "A2", "B3", "A3"], r2: ["A1", "B1", "A2", "B2", "A3", "B3"], end: "Two enemies moved between her walk and her cast. Each could hit her, or simply walk out of range." },
    { r1: ["B1", "A1", "B2", "A2", "B3", "A3"], r2: ["A3", "B1", "A1", "B2", "A2", "B3"], end: "No enemy moved between her walk and her cast. Whoever she walked up to is still standing there." }];
  var daMode = 0, daStep = -1, daTimer = null, daAuto = true;
  function daDraw() {
    var S = DA[daMode], all = S.r1.concat(S.r2), walk = 5, cast = 6 + S.r2.indexOf("A3"), between = 0;
    var chip = function (name, i) {
      var cls = "da-chip " + (name[0] === "A" ? "us" : "them") + (name === "A3" ? " star" : "") + (i < daStep ? " done" : i === daStep ? " now" : "") + (name[0] === "B" && i > walk && i < cast && i <= daStep ? " hit" : "");
      var tag = i === walk && daStep >= walk ? "walks in" : i === cast && daStep >= cast ? "casts" : name[0] === "B" && i > walk && i < cast && i <= daStep ? "can answer" : "";
      var pr = name === "A3" && daMode && i >= 6 ? 9 : 4 - +name[1]; // example priorities: 3, 2, 1 down each team; she sets 9 for the next round
      return '<span class="' + cls + '">' + name + '<small' + (pr === 9 ? ' class="up"' : "") + ">priority " + pr + "</small>" + (tag ? "<em>" + tag + "</em>" : "") + "</span>";
    };
    for (var i = walk + 1; i < cast && i <= daStep; i++) if (all[i][0] === "B") between++;
    $("da-r1").innerHTML = S.r1.map(function (n, i) { return chip(n, i); }).join("");
    $("da-r2").innerHTML = S.r2.map(function (n, i) { return chip(n, i + 6); }).join("");
    var cap = daStep < 0 ? "" : daStep < walk ? "Round 2 plays out. Each team goes in priority order, highest first: 3, then 2, then 1."
      : daStep === walk ? (daMode ? "A3 has the lowest priority, 1, so she acts last. She walks into range and cannot cast this turn, so she sets her priority to 9 for the next round." : "A3 acts last and walks into range. She cannot cast this turn.")
      : daStep < cast ? (daMode ? "" : "Round 3 begins, and the enemies get their turns before she gets hers.")
      : daStep === cast ? (daMode ? "Round 3 begins and she is first. She casts." : "Now she casts.") : S.end;
    if (cap) $("da-cap").textContent = cap;
    $("da-count").innerHTML = daStep >= walk ? "Enemy turns between her walk and her cast: <b>" + between + "</b>" : "&nbsp;";
  }
  function daPlay(mode) {
    if (mode !== undefined) daMode = mode;
    clearInterval(daTimer); clearTimeout(daTimer); daStep = -1; $("da-cap").textContent = "";
    document.querySelectorAll("#da [data-da]").forEach(function (b) { if (b.dataset.da !== "again") b.setAttribute("aria-pressed", +b.dataset.da === daMode); });
    daDraw();
    daTimer = setInterval(function () { daStep++; daDraw(); if (daStep >= 12) { clearInterval(daTimer); if (daMode === 0 && daAuto) { daAuto = false; daTimer = setTimeout(function () { daPlay(1); }, 2600); } } }, 700); // the first time, the second version follows on its own
  }

  window.NovaRules = { start: function () {
    if ($("q-capture")) {
      $("q-capture").addEventListener("click", function (e) { var b = e.target.closest("[data-cp]"); if (b) cpaPlay(b.dataset.cp === "again" ? undefined : +b.dataset.cp); });
      cpaDraw();
      if ("IntersectionObserver" in window) { var cseen = false; new IntersectionObserver(function (es) { if (es[0].isIntersecting && !cseen) { cseen = true; cpaPlay(0); } }, { threshold: 0.6 }).observe($("q-capture")); } else cpaPlay(0);
    }
    if ($("da")) {
      $("da").addEventListener("click", function (e) { var b = e.target.closest("[data-da]"); if (b) daAuto = false; if (b) daPlay(b.dataset.da === "again" ? undefined : +b.dataset.da); });
      daDraw();
      if ("IntersectionObserver" in window) { var seen = false; new IntersectionObserver(function (es) { if (es[0].isIntersecting && !seen) { seen = true; daPlay(0); } }, { threshold: 0.6 }).observe($("da")); } else daPlay(0);
    }
  } };
})();
