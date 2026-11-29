// Lessons tab: every finals game as one square, grouped by the plan nova drafted (Prism or not) and by series.
(function () {
  var NAMES = ["Ryth", "Vesper Vale", "Vendetta", "Cassi & Issac", "Stellar", "Prism", "Marcella", "Willow", "Ren", "Varg", "Tavi", "Heart of Ruin"];
  function title(m) { return m.replace(/^\d+/, "").replace(/_/g, " "); }
  function start() {
    var el = document.getElementById("fg-grid"), tip = document.getElementById("fg-tip"); if (!el) return;
    fetch("data/finals_battlecats_games.json").then(function (r) { return r.json(); }).then(function (d) {
      var games = [], html = "";
      [["Prism carry", true], ["Standard plan", false]].forEach(function (plan) {
        var w = 0, n = 0, rows = d.series.map(function (s) {
          var cells = s.games.filter(function (g) { return (g.bcDraft.indexOf("5") >= 0) === plan[1]; }).map(function (g) {
            var win = g.result === "win", gap = Math.abs(g.bcScore - g.oppScore); n++; if (win) w++; games.push({ g: g, s: s });
            return '<button type="button" class="fg-c ' + (win ? "w" : "l") + '" data-i="' + (games.length - 1) + '" style="--o:' + (win ? 1 : (0.35 + 0.65 * Math.min(1, gap / 900)).toFixed(2)) + '" aria-label="' + title(g.map) + ", " + (win ? "won" : "lost") + " " + g.bcScore.toLocaleString("en-GB") + " to " + g.oppScore.toLocaleString("en-GB") + '"></button>';
          }).join("");
          return '<div class="fg-row"><span>v ' + s.opponent + "</span><div>" + cells + "</div></div>";
        }).join("");
        html += '<div class="fg-plan"><h5>' + plan[0] + " <b>won " + w + " of " + n + "</b></h5>" + rows + "</div>";
      });
      el.innerHTML = html;
      var show = function (e) {
        var b = e.target.closest("[data-i]"); if (!b) return; var x = games[+b.dataset.i], g = x.g, nm = function (a) { return a.map(function (i) { return NAMES[+i]; }).join(", "); };
        el.querySelectorAll(".on").forEach(function (o) { o.className = o.className.replace(" on", ""); }); b.className += " on";
        tip.innerHTML = "<b>" + title(g.map) + "</b>, v " + x.s.opponent + ": " + (g.result === "win" ? "won " : "lost ") + g.bcScore.toLocaleString("en-GB") + " to " + g.oppScore.toLocaleString("en-GB") + " in " + g.rounds.toLocaleString("en-GB") + " rounds. We drafted " + nm(g.bcDraft) + ". They drafted " + nm(g.oppDraft) + ".";
      };
      el.addEventListener("pointerover", show); el.addEventListener("focusin", show); el.addEventListener("click", show);
    }).catch(function () { el.textContent = "The finals games could not be loaded."; });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
