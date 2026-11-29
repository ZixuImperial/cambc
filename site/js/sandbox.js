// The Sandbox tab: two drafted teams on a slice of the real rules, laid out like the official visualiser and drawn with the game's art.
(function () {
  var $ = function (id) { return document.getElementById(id); };

  /* ---- the thirteen bodies ---- */
  // [name, ranged?, slot 0, slot 1]; a slot is [label, kind, excludes walking?]. Kinds: reset, dash, spell (anything else that is one cast).
  var KITS = [
    ["Prism", 1, ["Stun shot", "spell", 1], ["Area blast", "spell", 1]], ["Vesper Vale", 1, ["Attack reset", "reset", 0], ["Dash", "dash", 0]],
    ["Cassi", 1, ["Damage ability", "spell", 1], ["Stun", "spell", 0]], ["Issac", 0, ["Attack reset", "reset", 0], ["Dash", "dash", 0]],
    ["Heart of Ruin", 0, ["Self-shield", "spell", 0], ["Stunning dash", "dash", 0]], ["Marcella", 0, ["Stunning attack reset", "reset", 0], ["Damage ability", "spell", 1]],
    ["Vendetta", 0, ["Attack reset", "reset", 0], ["Dash", "dash", 0]], ["Varg", 0, ["Attack reset", "reset", 0], ["Self-shield", "spell", 0]],
    ["Ryth", 0, ["Area stun", "spell", 1], ["Attack reset", "reset", 0]], ["Willow", 1, ["Heal an ally", "spell", 0], ["Attack reset", "reset", 0]],
    ["Stellar", 1, ["Damage ability", "spell", 1], ["Area blast", "spell", 1]], ["Tavi", 1, ["Attack reset", "reset", 0], ["Stun shot", "spell", 1]], ["Ren", 0, ["Stun ability", "spell", 1], ["Dash", "dash", 0]]];

  var OT_FACE = { "Prism": "prism", "Vesper Vale": "vesper", "Cassi": "cassi", "Issac": "issac", "Heart of Ruin": "heart", "Marcella": "marcella", "Vendetta": "vendetta", "Varg": "varg", "Ryth": "ryth", "Willow": "willow", "Stellar": "stellar", "Tavi": "tavi", "Ren": "ren" };
  // health, Strength, Focus, then what each slot does: d = damage as a multiple of Focus, stun, area (aimed at the ground, one tile
  // around it), shield as a multiple of Focus, landing (hits around where a dash ends), empower (the next basic attack stuns)
  var OT_KIT = { "Prism": [700, 35, 90, { d: 1.5, stun: 1 }, { d: 1, area: 1 }], "Vesper Vale": [1000, 35, 100, {}, {}], "Cassi": [600, 30, 100, { d: 2 }, { stun: 1 }], "Issac": [900, 45, 100, {}, {}],
    "Heart of Ruin": [1000, 30, 80, { shield: 1.5 }, { d: 1.5, stun: 1, landing: 1 }], "Marcella": [1200, 40, 60, { empower: 1 }, { d: 2 }], "Vendetta": [900, 65, 100, {}, {}], "Varg": [1000, 50, 100, {}, { shield: 2.5 }],
    "Ryth": [1200, 45, 100, { d: 1, stun: 1, area: 1 }, {}], "Willow": [700, 55, 140, { heal: 1 }, {}], "Stellar": [650, 30, 85, { d: 2 }, { d: 1.4, area: 1 }], "Tavi": [900, 45, 110, {}, { d: 1.6, stun: 1 }], "Ren": [900, 35, 100, { d: 1.1, stun: 1 }, {}] };
  var OT_GROW = { "Prism": [65, 2.5, 8], "Vesper Vale": [100, 5, 10], "Cassi": [65, 3, 13], "Issac": [80, 3, 10], "Heart of Ruin": [100, 3, 9], "Marcella": [100, 3.5, 10], "Vendetta": [100, 6, 10], "Varg": [100, 5, 10], "Ryth": [100, 4.5, 10], "Willow": [50, 3, 5], "Stellar": [65, 3.5, 8.5], "Tavi": [75, 5, 10], "Ren": [100, 5, 9] }; // one shard: health, Strength, Focus
  var OT_PASSIVE = { "Prism": "Gains 1.5 Focus for every gem she carries.", "Vesper Vale": "Gains 33% more gold.", "Cassi": "If Cassi or Issac dies, the other dies too.", "Issac": "If Cassi or Issac dies, the other dies too.", "Heart of Ruin": "Up to 50% more damage as her health falls.", "Marcella": "Immune to stuns. Gains 2 gold for each gem she banks.",
    "Vendetta": "A kill resets all her ability cooldowns.", "Varg": "Basic attacks splash onto whatever stands beside the target.", "Ryth": "Gains Strength equal to 1% of his bonus health.", "Willow": "No passive.", "Stellar": "No passive.", "Tavi": "Can buy shards anywhere on the map.", "Ren": "Hits back for 0.2 × Focus whenever he is damaged." };
  // emblem families in the shop's order: name, shards to fuse, what the finished emblem does, whether that matters in a duel, a two-letter badge
  var OT_FAMS = [["Monster", 5, "15% more damage to camps.", 0, "Mo"], ["Power", 5, "No passive: it counts as six shards, not five.", 1, "Po"], ["Durability", 5, "10% less damage taken.", 1, "Du"], ["Treasure", 5, "10% more gold gained.", 1, "Ts"], ["Jungle", 5, "30% less damage from camps.", 0, "Ju"], ["Home", 5, "Recall in three turns, not five.", 1, "Ho"],
    ["Bruiser", 5, "No passive: one shard's worth of each other stat as well.", 1, "Br"], ["Tribute", 5, "A third off the time a tribute takes.", 1, "Tb"], ["Capture", 5, "Caps the team's capture timer at three turns.", 0, "Ca"], ["Prospector", 5, "25% more from a camp's gold and gem clusters.", 0, "Pr"], ["Hunter", 5, "50 more gold for killing a champion.", 1, "Hu"],
    ["Skirmish", 5, "10% more damage to champions.", 1, "Sk"], ["Greed", 25, "No passive: 25 shards fuse into 40 shards' worth.", 1, "Gr"], ["Collectors", 5, "1% more damage for each emblem family owned.", 1, "Co"]];
  var OT_STAT = ["Health", "Strength", "Focus"];
  function otEsc(s) { return String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;"); }
  function cheb(p, q) { return Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1])); } // the game measures distance this way: a diagonal step counts as one

  /* ---- the rules: two drafted teams of up to three on a small board, every champion played by the reader ---- */
  // Nothing here is a guess. Each rule is GameRules.md's or one we ran on the official engine (docs/interactions.md):
  //  - the draft: a champion once a team, the other team may take it too, Cassi & Issac are one selection and two bodies;
  //  - turn order: each team by priority (higher first, then draft order), interleaved one body at a time, blue starting odd
  //    rounds and red even ones; a priority set now takes effect next round and stays; a dead body keeps its place;
  //  - a turn: one walk, one basic attack (melee reach 1, ranged 3; a ranged champion walks or shoots), one successful cast;
  //    cooldowns of eight owner turn ends; a stunned champion's next turn refuses every action; Marcella is immune;
  //  - damage never hits allies; Varg's attacks splash Strength onto other enemies beside the target; Ren hits back for 0.2 x
  //    Focus on every direct hit; area spells are aimed at a tile within 4 and hit one tile around it; Heart of Ruin's dash hits
  //    and stuns what it lands beside; Willow restores up to 3 × Focus to another ally within 4; shields last five turns;
  //  - channels tick at the owner's turn ends and land at its next turn start: recall 5 (3 with Home) broken by damage or a
  //    stun, tribute ceil(gems / 10) broken by a stun or a lock but not by damage, teleport 3 broken by a stun only; a
  //    channelling champion cannot act (rc 34, 35, 123) and recall and tribute have one start and one cancellation a turn;
  //  - a kill gives the killer the bag and 100 gold (Hunter's 50 first, then Vesper Vale's 33% and Treasure's 10%); Cassi and
  //    Issac die together for one reward; a kill resets Vendetta's cooldowns; the dead shop on their turns and return after 60
  //    of their own turn ends; a turn ended on one's own spawn heals to full; spawn tiles cannot be entered by opponents;
  //  - the altar: tribute from the next tile, one lock a team placed from two tiles (it cancels every tribute there), five hits
  //    to clear one, a tribute attempt with gems becoming one hit a turn (rc 125; rc 46 with no gems); first to 1,000 wins.
  // Where the engine's answer was never measured the sandbox says so and does not act: see `unk` below.
  var OT_W = 13, OT_H = 7, OT_ALTAR = [6, 1], OT_SPAWN = [[[1, 2], [1, 3], [1, 4], [0, 2], [0, 3], [0, 4]], [[11, 2], [11, 3], [11, 4], [12, 2], [12, 3], [12, 4]]]; // a spawn is a 2 by 3 rectangle; the front column is listed first
  var DRAFT = ["Ryth", "Vesper Vale", "Vendetta", "Cassi & Issac", "Stellar", "Prism", "Marcella", "Willow", "Ren", "Varg", "Tavi", "Heart of Ruin"]; // the twelve selections
  var otCfg = [[{ pick: "Prism", gems: 0, gold: 600, prio: 0, hp: 100 }, { pick: "Marcella", gems: 0, gold: 600, prio: 0, hp: 100 }, { pick: "", gems: 0, gold: 600, prio: 0, hp: 100 }],
    [{ pick: "Vendetta", gems: 0, gold: 600, prio: 0, hp: 100 }, { pick: "Stellar", gems: 0, gold: 600, prio: 0, hp: 100 }, { pick: "", gems: 0, gold: 600, prio: 0, hp: 100 }]];
  var otS = null, otHist = [], otMode = "", otPick = -1, otFx = null, otNote = "", otRef = "", otBan = "", otQuiet = false, OT_BAN = "Invalid target. Choose a highlighted tile.", KI = {};
  var otShop = { open: false, fam: 1, stat: 0, qty: 1, sel: "shard" };
  var OT_START = [0, 4, 2, 3, 1, 5]; // where the Nth body of a team starts, as an index into its spawn tiles: front, back, front, so that neighbours do not stand one above the other
  // Challenges: a fight already set up, where one team takes no turns and a check says whether the task is done. Each one proves
  // a sentence on another tab. In free play the reader plays both sides, so a challenge's enemy has to be one that cannot answer.
  // bodies: [team, name, tile, { gems, gold, prio, hp }]; ids follow the list, blue first. auto: the team that takes no turns.
  var OT_CH = {
    double: { title: "The double turn", from: "#s-prio", fromText: "turn order and double turns", auto: 1, par: 3,
      task: "Vendetta stands six tiles from Prism, one step outside the five tiles her Area blast covers. Prism cannot walk and cast in the same turn. Step her into range and cast on Vendetta before Vendetta has had a turn.",
      rule: "Blue starts odd rounds and red starts even ones. Within a team the higher priority acts first, and a priority you set takes effect next round.",
      how: "Let round 1 go by. In round 2 red starts, so Prism acts last: step her one tile towards Vendetta and set her next priority above Marcella's 1. Round 3 is blue's to start and Prism now leads it: cast Area blast one tile short of Vendetta. This is the move nova makes on purpose (brain_modes.cc).",
      bodies: [[0, "Prism", [2, 3], { gems: 0, gold: 0, prio: 0, hp: 100 }], [0, "Marcella", [2, 4], { gems: 0, gold: 0, prio: 1, hp: 100 }], [1, "Vendetta", [8, 3], { gems: 0, gold: 0, prio: 0, hp: 100 }]] },
    tribute: { title: "Stop the tribute", from: "#s-fight", fromText: "why a fight is taken or refused", auto: 1, par: 2,
      task: "Red's Prism is at the altar, four of her turns from handing in 40 gems. Stop her before she does.",
      rule: "A tribute takes one turn for every ten gems. Not everything that hurts her stops it.",
      how: "Walk Ren one step in round 1. In round 2 cast his Stun ability: a stun breaks a tribute and damage alone never does. A lock placed within two tiles of the altar cancels it too, and a kill takes the bag. nova uses the ability from range (combat_deny.cc).",
      bodies: [[0, "Ren", [2, 2], { gems: 0, gold: 100, prio: 0, hp: 100 }], [0, "Stellar", [2, 4], { gems: 0, gold: 100, prio: 0, hp: 100 }], [1, "Prism", [7, 2], { gems: 40, gold: 0, prio: 0, hp: 40 }]],
      init: function (S) { S.b[2].ch = { type: "tribute", t: 4, n: 4 }; } } };
  var otGoalId = "", otHow = false, otRoster = null; // which challenge is on ("" is free play), whether its solution is showing, and the slot whose champion is being chosen: [team, index]
  KITS.forEach(function (k, i) { KI[k[0]] = i; });
  function otIsAltar(t) { return t[0] === OT_ALTAR[0] && t[1] === OT_ALTAR[1]; }
  function otSpawnOf(t) { for (var tm = 0; tm < 2; tm++) for (var i = 0; i < OT_SPAWN[tm].length; i++) if (OT_SPAWN[tm][i][0] === t[0] && OT_SPAWN[tm][i][1] === t[1]) return tm; return -1; } // whose spawn a tile is, or -1
  function otNow(S) { return S.b[S.order[S.idx]]; } // the champion whose turn it is
  function otWho(S) { return S.order[S.idx]; }
  function otAt(S, t) { for (var i = 0; i < S.b.length; i++) { var X = S.b[i]; if (!X.dead && X.pos[0] === t[0] && X.pos[1] === t[1]) return X; } return null; } // the living champion on a tile
  function otHeld(S, t) { return S.b.some(function (X) { return !X.dead && X.ch && X.ch.type === "tp" && X.ch.to[0] === t[0] && X.ch.to[1] === t[1]; }); } // a tile a teleport is about to land on
  function otBlock(S, B, t) { // why champion B cannot stand on tile t: "" when it can
    if (t[0] < 0 || t[1] < 0 || t[0] >= OT_W || t[1] >= OT_H) return "edge"; if (otIsAltar(t)) return "altar"; if (otSpawnOf(t) === 1 - B.team) return "spawn"; var X = otAt(S, t); if (X && X !== B) return "unit"; return otHeld(S, t) ? "held" : "";
  }
  var OT_WHY = { edge: "that is off the board", altar: "an altar cannot be moved onto", spawn: "a spawn tile cannot be entered by opponents", unit: "that tile is occupied", held: "that tile is held for a teleport" };
  function otDashMid(S, B, t) { // a two-step dash needs a tile beside both ends that holds no enemy, is not the enemy's spawn and is not held; allies and the altar do not block it
    for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) { var m = [B.pos[0] + dx, B.pos[1] + dy], X; if ((!dx && !dy) || m[0] < 0 || m[1] < 0 || m[0] >= OT_W || m[1] >= OT_H || cheb(m, t) !== 1) continue; X = otAt(S, m); if ((X && X.team !== B.team) || otSpawnOf(m) === 1 - B.team || otHeld(S, m)) continue; return true; }
    return false;
  }
  function otRecalc(B) { // stats and passives from the shards bought: every shard counts, only a finished emblem gives its passive, once per family
    var D = OT_KIT[B.name], G = OT_GROW[B.name], n = [0, 0, 0], fams = {}, nf = 0;
    Object.keys(B.sh).forEach(function (key) {
      var q = key.split("|"), fam = q[0], st = +q[1], c = B.sh[key], done = Math.floor(c / (fam === "Greed" ? 25 : 5)); n[st] += c;
      if (done) { if (fam === "Power") n[st] += done; if (fam === "Greed") n[st] += 15 * done; if (fam === "Bruiser") for (var s = 0; s < 3; s++) if (s !== st) n[s] += done; if (!fams[fam]) { fams[fam] = 1; nf++; } }
    });
    B.max = D[0] + n[0] * G[0]; B.str = D[1] + n[1] * G[1] + (B.name === "Ryth" ? 0.01 * n[0] * G[0] : 0); B.foc0 = D[2] + n[2] * G[2]; B.fams = fams; B.nfam = nf;
  }
  function otBody(id, team, name, pos, c) { var B = { id: id, team: team, k: KI[name], name: name, pos: pos.slice(), hp: 0, max: 0, str: 0, foc0: 0, gems: c.gems, gold: c.gold, prio: c.prio, nprio: c.prio, sh: {}, lock: false, crystal: false, fams: {}, nfam: 0, cd: [0, 0], stun: false, shield: 0, shieldT: 0, empower: false, ch: null, dead: false, resp: 0, link: -1 }; otRecalc(B); B.hp = Math.max(1, Math.round(B.max * c.hp / 100)); return B; }
  function otFoc(B) { return B.foc0 + (B.name === "Prism" ? 1.5 * B.gems : 0); } // Prism's Focus grows with her bag
  function otOut(B) { return (B.name === "Heart of Ruin" ? 1 + 0.5 * (1 - Math.max(0, B.hp) / B.max) : 1) * (B.fams.Skirmish ? 1.1 : 1) * (B.fams.Collectors ? 1 + 0.01 * B.nfam : 1); } // damage modifiers multiply
  function otGoldMul(B) { return 1 + (B.name === "Vesper Vale" ? 0.33 : 0) + (B.fams.Treasure ? 0.1 : 0); } // gold bonuses add; the fraction carries over
  function otLog(S, who, text, cls, rc) { S.log.push({ r: S.round, who: who, text: text, cls: cls || "", rc: rc || 0 }); if (S.log.length > 120) S.log.shift(); }
  function otOrder(S) { // this round's order: each team by priority (higher first, then draft order), interleaved one body at a time, the starting team first
    var first = S.round % 2 ? 0 : 1, T = [0, 1].map(function (tm) { return S.b.filter(function (X) { return X.team === tm; }).sort(function (p, q) { return q.prio - p.prio || p.id - q.id; }).map(function (X) { return X.id; }); }), out = [], i;
    for (i = 0; i < Math.max(T[0].length, T[1].length); i++) { if (i < T[first].length) out.push(T[first][i]); if (i < T[1 - first].length) out.push(T[1 - first][i]); }
    S.order = out; S.idx = 0;
  }
  function otFreeSpawn(S, team) { for (var i = 0; i < OT_SPAWN[team].length; i++) if (!otAt(S, OT_SPAWN[team][i]) && !otHeld(S, OT_SPAWN[team][i])) return OT_SPAWN[team][i].slice(); return null; } // which spawn tile the engine picks was not measured: the sandbox takes the first free one, front column first
  function otBegin(S) { // a turn starts: timers that reached zero resolve in the engine's order (respawn, shield expiry, then channels)
    var B = otNow(S), a = B.id, home; S.st = { stunned: false, walked: false, attack: true, cast: false, spelled: false, basics: 0, lockhit: false, lockatk: false, rStart: false, rCancel: false, tStart: false, tCancel: false }; S.dbl = S.last === a;
    if (S.over >= 0) return;
    if (B.dead) { if (B.resp <= 0) { home = otFreeSpawn(S, B.team); if (home) { B.dead = false; B.pos = home; B.hp = B.max; B.cd = [0, 0]; otLog(S, a, B.name + " respawns on its spawn at full health, its abilities ready", "end"); } else otLog(S, a, B.name + " cannot respawn yet: no spawn tile is free", "end"); } if (B.dead) return; }
    if (B.shield > 0 && B.shieldT <= 0) { B.shield = 0; otLog(S, a, B.name + "'s shield runs out", "end"); }
    B.empower = false; // Marcella's armed hit does not carry into her next turn
    if (B.ch && B.ch.t <= 0) {
      if (B.ch.type === "recall") { home = otFreeSpawn(S, B.team); if (home) { B.pos = home; otLog(S, a, B.name + " arrives home. It heals to full if it is still there when this turn ends", "end"); } else otLog(S, a, B.name + "'s recall finds no free spawn tile: what the engine does then was not measured, so it stays where it is", "unk"); }
      else if (B.ch.type === "tp") { B.pos = B.ch.to.slice(); otLog(S, a, B.name + " lands on " + B.pos[0] + ", " + B.pos[1], "end"); }
      else { S.bank[B.team] += B.gems; var bonus = B.name === "Marcella" ? 2 * B.gems * otGoldMul(B) : 0; B.gold += bonus; otLog(S, a, B.name + " tributes " + B.gems + " gems. They are safe now" + (B.name === "Prism" ? ", and her Focus drops back to " + Math.round(B.foc0) : "") + (bonus ? ", and she earns " + Math.floor(bonus + 1e-9) + " gold" : ""), "end"); B.gems = 0; if (S.bank[B.team] >= 1000) { S.over = B.team; otLog(S, a, (B.team ? "Red" : "Blue") + " has tributed 1,000 gems and wins", "end"); } }
      B.ch = null;
    }
    if (B.stun) S.st.stunned = true;
  }
  function otTick(S) { // a turn ends: the owner's timers tick, a turn spent on its own spawn heals it, and the turn passes on
    var B = otNow(S), a = B.id; for (var i = 0; i < 2; i++) if (B.cd[i] > 0) B.cd[i]--; if (B.shieldT > 0) B.shieldT--; if (B.ch) B.ch.t--;
    if (B.dead) B.resp--; else if (S.over < 0 && otSpawnOf(B.pos) === B.team && B.hp < B.max) { B.hp = B.max; otLog(S, a, B.name + " ends the turn on its spawn and heals to full", "end"); }
    if (S.st.stunned) B.stun = false; // the lost turn has been served
    S.last = a; if (++S.idx >= S.order.length) { S.round++; S.b.forEach(function (X) { X.prio = X.nprio; }); otOrder(S); }
  }
  function otKill(S, killer, dead) { // a death: the killer takes the bag and the reward; Cassi and Issac go together, for one reward
    var pair = dead.link >= 0 && !S.b[dead.link].dead ? S.b[dead.link] : null, gems = dead.gems + (pair ? pair.gems : 0), prize = (100 + (killer.fams.Hunter ? 50 : 0)) * otGoldMul(killer);
    [dead, pair].forEach(function (X) { if (!X) return; X.dead = true; X.resp = 60; X.hp = 0; X.gems = 0; X.ch = null; X.stun = false; X.shield = 0; X.shieldT = 0; X.empower = false; });
    killer.gems += gems; killer.gold += prize; if (killer.name === "Vendetta") killer.cd = [0, 0];
    return ". " + dead.name + (pair ? " dies, and " + pair.name + " with it" : " is dead") + ": " + killer.name + " takes " + Math.floor(prize + 1e-9) + " gold" + (gems ? " and " + gems + " gems" : "") + (killer.name === "Vendetta" ? ", and her cooldowns reset" : "") +
      (killer.dead ? " (a reward for a champion that is itself dead was not measured: the sandbox still pays it)" : "");
  }
  function otHit(S, src, dst, amount, kind) { // one hit: the target's Durability, then its shield, then its health. Any damage breaks a recall, even when a shield takes all of it
    if (dst.dead) return ""; var dealt = amount * (dst.fams.Durability ? 0.9 : 1), soak = Math.min(dst.shield, dealt), txt; dst.shield -= soak; dst.hp -= dealt - soak; otFx.hits.push({ id: dst.id, dmg: Math.round(dealt) });
    txt = Math.round(dealt) + " to " + dst.name + (soak ? " (" + Math.round(soak) + " into its shield)" : "");
    if (dst.ch && dst.ch.type === "recall") { dst.ch = null; txt += ", breaking its recall"; }
    if (dst.name === "Ren" && kind !== "splash" && kind !== "retaliate" && !src.dead) txt += ". Ren hits back: " + otHit(S, dst, src, 0.2 * otFoc(dst) * otOut(dst), "retaliate"); // on every direct hit, even the one that kills him; never from splash
    if (dst.hp <= 0 && !dst.dead) txt += otKill(S, src, dst);
    return txt;
  }
  function otStun(S, dst) {
    if (dst.dead) return ""; if (dst.name === "Marcella") return "Marcella is immune to stuns"; if (dst.stun) return dst.name + " is already stunned: a second stun does not stack";
    dst.stun = true; var broke = dst.ch ? (dst.ch.type === "recall" ? ", which breaks its recall" : dst.ch.type === "tp" ? ", which breaks its teleport: the crystal is lost" : ", which breaks its tribute") : ""; dst.ch = null; return dst.name + " is stunned and loses its next turn" + broke;
  }
  function otFoes(S, B, centre, r) { return S.b.filter(function (X) { return !X.dead && X.team !== B.team && cheb(X.pos, centre) <= r; }); } // living enemies within r tiles of a tile
  function otAims(S, kind) { // the tiles the champion to act could aim this action at; an empty list means nothing is in reach
    var B = otNow(S), K = KITS[B.k], reach = K[1] ? 3 : 1, sl = kind === "s0" ? 0 : kind === "s1" ? 1 : -1, info = sl >= 0 ? K[2 + sl] : null, eff = sl >= 0 ? OT_KIT[B.name][3 + sl] : null, out = [], x, y, t, X, d;
    for (y = 0; y < OT_H; y++) for (x = 0; x < OT_W; x++) { t = [x, y]; X = otAt(S, t); d = cheb(B.pos, t);
      if (kind === "basic") { if ((X && X.team !== B.team && d <= reach) || (otIsAltar(t) && S.lk[1 - B.team] > 0 && d <= reach)) out.push(t); }
      else if (kind === "tp") { if (d >= 1 && d <= 3 && !otBlock(S, B, t)) out.push(t); }
      else if (!info) continue;
      else if (info[1] === "dash") { if (d >= 1 && d <= 2 && !otBlock(S, B, t) && (d === 1 || otDashMid(S, B, t))) out.push(t); }
      else if (eff.heal) { if (X && X.team === B.team && X !== B && d <= 4) out.push(t); }
      else if (eff.area) { if (d <= 4) out.push(t); }
      else if (info[1] === "spell" && !eff.shield) { if (X && X.team !== B.team && d <= 4) out.push(t); }
    }
    return out;
  }
  function otNeedsAim(B, kind) { var sl = kind === "s0" ? 0 : kind === "s1" ? 1 : -1; if (kind === "basic" || kind === "tp") return true; if (sl < 0) return false; var info = KITS[B.k][2 + sl], eff = OT_KIT[B.name][3 + sl]; return info[1] === "dash" || (info[1] === "spell" && !eff.shield); } // self-cast spells need no target
  // One action by the champion whose turn it is: { a: "walk" | "basic" | "s0" | "s1" | "recall" | "bank" | "lock" | "tp", to: [x, y] }. Every target is given; nothing is picked for the reader.
  function otDo(S, act) {
    var B = otNow(S), K = KITS[B.k], D = OT_KIT[B.name], st = S.st, ranged = !!K[1], reach = ranged ? 3 : 1, kind = act.a, sl = kind === "s0" ? 0 : kind === "s1" ? 1 : -1, info = sl >= 0 ? K[2 + sl] : null, eff = sl >= 0 ? D[3 + sl] : null;
    var t = act.to || null, tgt = t ? otAt(S, t) : null, dd = t ? cheb(B.pos, t) : 0, da = cheb(B.pos, OT_ALTAR), foe = 1 - B.team, notes = [], w, dmg, any = false, chn = B.ch ? B.ch.type : "";
    var r = { label: info ? info[0] : { walk: "Walk", basic: t && otIsAltar(t) ? "Attack on the lock" : "Basic attack", recall: chn === "recall" ? "Cancel the recall" : "Recall", bank: chn === "tribute" ? "Cancel the tribute" : "Tribute", lock: "Altar lock", tp: "Teleport crystal" }[kind], no: "", rc: 0, fx: "", note: "", unk: false };
    var cast = function () { st.cast = true; B.cd[sl] = 8; }, foc = otFoc(B), out = otOut(B);
    if (S.over >= 0) r.no = "the game is over";
    else if (B.dead) r.no = "it is dead: until it respawns it can only shop and set its priority";
    else if (st.stunned) { r.no = "it is stunned, and every action is refused this turn"; r.rc = { walk: 21, recall: 44, bank: 45 }[kind] || 0; }
    else if (chn === "tp") { if (kind === "recall") { r.no = "a teleport cannot be cancelled"; r.rc = 124; } else { r.no = "it is teleporting, and can do nothing until it lands"; r.rc = 123; } }
    else if (chn && !(kind === "recall" && chn === "recall") && !(kind === "bank" && chn === "tribute")) { r.no = "it is " + (chn === "recall" ? "recalling" : "tributing") + ", and a champion that is channelling cannot act. Cancel first: it can still act this turn"; r.rc = chn === "recall" ? 34 : 35; }
    else if (kind === "recall") {
      if (chn) { if (st.rCancel) r.no = "one recall cancellation a turn"; else { st.rCancel = true; B.ch = null; notes.push("its recall is dropped, and it can act again this turn"); } }
      else if (st.rStart) r.no = "one recall start a turn";
      else { st.rStart = true; B.ch = { type: "recall", t: B.fams.Home ? 3 : 5 }; B.ch.n = B.ch.t; notes.push("home at the start of its turn in " + B.ch.t + " turns, unless it is hit or stunned first"); r.fx = "reset"; }
    } else if (kind === "lock") {
      if (!B.lock) r.no = "it carries no altar lock: the shop sells one for 10 gold";
      else if (da > 2) r.no = "a lock is placed from within 2 tiles of the altar, which is " + da + " away";
      else if (S.lk[B.team]) r.no = "its team's lock is already on the altar: one lock a team";
      else { B.lock = false; S.lk[B.team] = 5; r.fx = "reset"; notes.push("the other team cannot tribute here until five hits clear it"); w = S.b.filter(function (X) { return !X.dead && X.ch && X.ch.type === "tribute"; }); w.forEach(function (X) { X.ch = null; });
        if (w.length) notes.push("That cancels the tribute of " + w.map(function (X) { return X.name; }).join(" and ") + (w.some(function (X) { return X.team === B.team; }) ? " (a teammate's too: the engine cancels every tribute at the altar)" : "") + ". The gems stay in the bag"); }
    } else if (kind === "bank") {
      if (chn) { if (st.tCancel) r.no = "one tribute cancellation a turn"; else { st.tCancel = true; B.ch = null; notes.push("its tribute is dropped, and it can act again this turn"); } }
      else if (da > 1) r.no = "it must stand next to the altar, which is " + da + " tiles away";
      else if (B.gems < 1) { r.no = "no gems to tribute"; r.rc = 46; }
      else if (S.lk[foe]) { // against an enemy lock the attempt becomes a hit on the lock, once a turn
        if (st.lockhit) { r.no = "a lock takes one hit a turn this way"; r.rc = 125; }
        else if (st.lockatk) { r.no = "whether a tribute-hit can follow a basic attack on the lock in one turn was never run on the engine"; r.unk = true; }
        else { st.lockhit = true; r.fx = "hit"; notes.push(--S.lk[foe] <= 0 ? "the attempt hits the lock and breaks it. The altar is open: tribute again to start the channel this turn" : "the attempt hits the lock instead: " + S.lk[foe] + " of 5 hits left"); }
      }
      else if (st.tStart) r.no = "one tribute start a turn";
      else { st.tStart = true; w = Math.max(1, Math.ceil(B.gems / 10)); if (B.fams.Tribute) w = Math.max(1, Math.ceil(0.67 * w)); B.ch = { type: "tribute", t: w, n: w }; r.fx = "reset";
        notes.push(B.gems + " gems, tributed at the start of its turn in " + w + (w === 1 ? " turn" : " turns") + ". Damage will not stop it. A stun or a lock will"); }
    } else if (kind === "tp") {
      if (!B.crystal) r.no = "it carries no teleport crystal: the shop sells one for 10 gold";
      else if (!t || dd < 1) { r.no = "pick a tile to land on"; r.pick = !t; }
      else if (dd > 3) { r.no = "a crystal reaches 3 tiles"; r.rc = 37; }
      else if ((w = otBlock(S, B, t))) r.no = OT_WHY[w];
      else { B.crystal = false; B.ch = { type: "tp", t: 3, n: 3, to: t.slice() }; r.fx = "reset"; notes.push("it lands on " + t[0] + ", " + t[1] + " at the start of its turn in 3 turns. The tile is held for it until then. It cannot be cancelled, and damage does not stop it. A stun does"); }
    } else if (kind === "walk") {
      if (st.walked) r.no = "one walk a turn";
      else if (st.spelled) { r.no = "this ability cannot share a turn with a walk"; r.rc = 127; }
      else if (ranged && st.basics) { r.no = "a ranged champion that has shot cannot then walk"; r.rc = 36; }
      else if (!t || dd !== 1) r.no = "a walk is one tile, in any of the eight directions";
      else if ((w = otBlock(S, B, t))) { r.no = OT_WHY[w]; if (w === "unit" || w === "held") r.rc = 22; }
      else { st.walked = true; if (ranged) st.attack = false; B.pos = t.slice(); r.fx = "move"; }
    } else if (kind === "basic") {
      if (!st.attack) { if (ranged && st.walked && !st.basics) { r.no = "a ranged champion that has walked cannot then shoot"; r.rc = 41; } else r.no = "the attack is spent"; }
      else if (!t) { r.no = "pick a target"; r.pick = true; }
      else if (otIsAltar(t)) {
        if (!S.lk[foe]) r.no = "there is no enemy lock on the altar";
        else if (da > reach) r.no = "the altar is out of reach by " + (da - reach) + (da - reach === 1 ? " tile" : " tiles");
        else if (st.lockhit) { r.no = "whether a basic attack on the lock can follow a tribute-hit in one turn was never run on the engine"; r.unk = true; }
        else { st.attack = false; st.basics++; st.lockatk = true; B.empower = false; r.fx = "hit"; notes.push(--S.lk[foe] <= 0 ? "the lock breaks. The altar is open" : S.lk[foe] + " of 5 hits left");
          if (B.name === "Varg" && otFoes(S, B, t, 1).length) notes.push("Whether a hit on a lock splashes was not measured: no splash is applied"); }
      }
      else if (!tgt || tgt.team === B.team) { r.no = "a basic attack needs an enemy as its target"; r.rc = 42; }
      else if (dd > reach) r.no = "out of reach by " + (dd - reach) + (dd - reach === 1 ? " tile" : " tiles");
      else { st.attack = false; st.basics++; r.fx = "hit"; w = B.empower; B.empower = false; dmg = B.str * out; notes.push(otHit(S, B, tgt, dmg, "basic")); if (w) notes.push(otStun(S, tgt));
        if (B.name === "Varg") otFoes(S, B, t, 1).forEach(function (X) { if (X !== tgt) notes.push("Splash: " + otHit(S, B, X, dmg, "splash")); }); }
    } else if (B.cd[sl] > 0) r.no = "resting for " + B.cd[sl] + " more of its turns";
    else if (st.cast) { r.no = "one successful cast a turn, across both slots"; r.rc = 27; }
    else if (info[1] === "reset") { if (st.attack) { r.no = "refused while the attack is still available"; r.rc = 26; } else { cast(); st.attack = true; r.fx = "reset"; if (eff.empower) { B.empower = true; notes.push("the next basic attack this turn will stun"); } } }
    else if (info[1] === "dash") {
      if (!t || dd < 1) { r.no = "pick where to land"; r.pick = !t; }
      else if (dd > 2) r.no = "a dash is at most two tiles";
      else if ((w = otBlock(S, B, t))) { r.no = OT_WHY[w]; if (w === "unit" || w === "held") r.rc = 32; }
      else if (dd === 2 && !otDashMid(S, B, t)) r.no = "no legal path: an enemy, its spawn or a held tile blocks every tile between";
      else { cast(); B.pos = t.slice(); r.fx = "move"; if (eff.landing) { dmg = eff.d * foc * out; otFoes(S, B, t, 1).forEach(function (X) { any = true; notes.push(otHit(S, B, X, dmg, "landing")); notes.push(otStun(S, X)); }); r.fx = any ? "hit" : "move"; if (!any) notes.push("no enemy stands beside the landing"); } }
    }
    else if (info[2] && st.walked) { r.no = "this ability cannot follow a walk"; r.rc = 126; }
    else if (eff.shield) { cast(); B.shield = eff.shield * foc; B.shieldT = 5; r.fx = "reset"; notes.push("a shield of " + Math.round(B.shield) + " for five of its turns"); }
    else if (eff.heal) {
      if (!t) { r.no = "pick an ally"; r.pick = true; }
      else if (!tgt || tgt.team !== B.team || tgt === B) r.no = "the heal needs another allied champion as its target";
      else if (dd > 4) r.no = "out of reach by " + (dd - 4) + ": the heal reaches 4";
      else { cast(); r.fx = "cast"; w = Math.min(3 * foc, tgt.max - tgt.hp); tgt.hp += w; notes.push("restores " + Math.round(w) + " to " + tgt.name + " (up to " + Math.round(3 * foc) + ")"); }
    }
    else if (eff.area) { // a ground spell: the centre within 4, every enemy within one tile of it
      if (!t) { r.no = "pick the centre tile"; r.pick = true; }
      else if (dd > 4) r.no = "the centre must be within 4 tiles: it is " + dd + " away";
      else { cast(); if (info[2]) st.spelled = true; r.fx = "cast"; dmg = eff.d * foc * out; otFx.blast = t.slice(); otFoes(S, B, t, 1).forEach(function (X) { any = true; notes.push(otHit(S, B, X, dmg, "spell")); if (eff.stun) notes.push(otStun(S, X)); }); if (!any) notes.push("no enemy stands within one tile of the centre"); }
    }
    else if (!t) { r.no = "pick a target"; r.pick = true; }
    else if (!tgt || tgt.team === B.team) { r.no = "the ability needs an enemy as its target"; r.rc = 30; }
    else if (dd > 4) r.no = "out of reach by " + (dd - 4) + ": spells reach 4";
    else { cast(); if (info[2]) st.spelled = true; r.fx = "cast"; if (eff.d) notes.push(otHit(S, B, tgt, eff.d * foc * out, "spell")); if (eff.stun) notes.push(otStun(S, tgt)); }
    r.note = notes.filter(Boolean).join(". "); return r;
  }
  function otWhyNot(S, what, cost) { // why the champion to act cannot buy this; "" when it can
    var B = otNow(S), home = !B.dead && otSpawnOf(B.pos) === B.team;
    if (S.over >= 0) return "The game is over.";
    if (S.st.stunned) return "It is stunned: shopping is refused this turn (return code 33).";
    if (B.ch) return B.ch.type === "tp" ? "It is teleporting, and cannot shop until it lands." : "It is channelling. Cancel first.";
    if (!B.dead) { if (what === "lock" || what === "crystal") { if (!home) return "Consumables are bought on your own spawn tiles, or while dead."; } else if (!home && B.name !== "Tavi") return "Shards are bought on your own spawn tiles, or while dead. Walk or recall home first."; }
    if ((what === "lock" || what === "crystal") && B[what]) return "Carrying limit reached: one " + what + " at a time.";
    return B.gold + 1e-9 < cost ? "Not enough gold." : "";
  }
  function otBuy(S, what, qty) { // the shop: shards at 30 gold, the lock and the crystal at 10, on one's own spawn or while dead (Tavi buys shards anywhere)
    var B = otNow(S), a = B.id, f = OT_FAMS[otShop.fam], st = otShop.stat;
    if (what === "grant") { if (S.over < 0) { B.gold += 300; otLog(S, a, B.name + " is given 300 gold (a sandbox grant)", "end"); } return; }
    if (otWhyNot(S, what, what === "shard" ? 30 * qty : 10)) return;
    if (what === "lock" || what === "crystal") { B.gold -= 10; B[what] = true; otLog(S, a, B.name + " buys " + (what === "lock" ? "an altar lock" : "a teleport crystal") + " for 10 gold", "end"); return; }
    var key = f[0] + "|" + st, before = B.max, had = B.sh[key] || 0, made = Math.floor((had + qty) / f[1]) - Math.floor(had / f[1]); B.gold -= 30 * qty; B.sh[key] = had + qty; otRecalc(B); if (!B.dead && otSpawnOf(B.pos) === B.team) B.hp += B.max - before; // health bought on the spawn is filled in as well
    otLog(S, a, B.name + " buys " + (qty === 1 ? "a " + f[0] + " shard" : qty + " " + f[0] + " shards") + " of " + OT_STAT[st] + " for " + 30 * qty + " gold" + (made ? ". " + (f[1] === 25 ? "Twenty-five" : "Five") + " of a kind fuse into the " + f[0] + " Emblem of " + OT_STAT[st] : ""), "end");
  }
  function otSellWhy(S) { var B = otNow(S); return S.over >= 0 ? "The game is over." : S.st.stunned ? "It is stunned: selling is refused this turn (return code 33)." : B.dead ? "Selling needs him standing on his spawn tiles." : B.ch ? "It is channelling." : otSpawnOf(B.pos) !== B.team ? "Selling needs his own spawn tiles." : ""; }
  function otSell(S, emblem) { // only Tavi sells: one shard or a whole emblem, at the full price, as often as he likes, on his spawn
    var B = otNow(S), f = OT_FAMS[otShop.fam], key = f[0] + "|" + otShop.stat, own = B.sh[key] || 0, n = emblem ? f[1] : 1;
    if (B.name !== "Tavi" || otSellWhy(S) || (emblem ? own < f[1] : own % f[1] < 1)) return;
    B.sh[key] = own - n; if (!B.sh[key]) delete B.sh[key]; B.gold += 30 * n; otRecalc(B); B.hp = Math.min(B.hp, B.max);
    otLog(S, B.id, "Tavi sells " + (emblem ? "the " + f[0] + " Emblem of " + OT_STAT[otShop.stat] : "a " + f[0] + " shard of " + OT_STAT[otShop.stat]) + " for " + 30 * n + " gold, the full price", "end");
  }
  function otJudge(S, when) { // a challenge's check. when: "auto" as a turn of the team that takes no turns goes by, "act" after the reader acts
    var G = S.goal, P, V; if (!G || G.done) return;
    if (G.id === "double") { P = S.b[0]; V = S.b[2];
      if (when === "auto") G.seen = !P.dead && cheb(P.pos, V.pos) <= 5; // red has a turn while Prism stands where her blast reaches: in a game Vendetta would have used it
      else if (otFx.who === 0 && otFx.hits.some(function (h) { return h.id === 2; })) { G.done = G.seen ? 2 : 1; G.round = S.round; } }
    else if (G.id === "tribute") { P = S.b[2];
      if (S.bank[1] > 0) G.done = 2; else if (P.dead) { G.done = 1; G.how = "kill"; } else if (!P.ch) { G.done = 1; G.how = S.lk[0] ? "lock" : "stun"; } else G.left = P.ch.t;
      if (G.done) G.round = S.round; }
  }
  function otAuto(S) { // in a challenge the other team takes no turns: each of its turns ends by itself, and the check looks at what stands
    var G = S.goal, C = G && OT_CH[G.id], n = 0, B;
    while (C && !G.done && S.over < 0 && otNow(S).team === C.auto && n++ < 12) { B = otNow(S); otJudge(S, "auto"); if (G.done) break; otLog(S, B.id, B.name + " takes no turn: red does not act in this challenge", "end"); otTick(S); otBegin(S); otJudge(S, "auto"); }
  }
  function otVerdict(S) { // one line under the task: where the challenge stands
    var G = S.goal, C = OT_CH[G.id];
    if (G.id === "double") return G.done === 1 ? "<b>Solved in round " + G.round + ".</b> Vendetta had no turn between Prism's step into range and her cast." + (G.round > C.par ? " It can be done in round " + C.par + "." : " Round " + C.par + " is the earliest it can be done.")
      : G.done === 2 ? "<b>Not this way.</b> Vendetta had a turn while Prism stood in range, and in a game she would have used it. Undo or restart, and get the step and the cast back to back."
      : G.seen ? "Vendetta has had a turn with Prism in range. Step back out of range, or restart." : "Round " + S.round + ". Vendetta has not had a turn with Prism in range.";
    return G.done === 1 ? "<b>Stopped in round " + G.round + (G.how === "kill" ? " by a kill.</b> Her 40 gems are yours." : G.how === "lock" ? " by a lock.</b> A lock cancels every tribute at its altar." : " by a stun,</b> with " + G.left + " of her turns to spare.") + (G.round > C.par ? " It can be done in round " + C.par + "." : "")
      : G.done === 2 ? "<b>She handed in her 40 gems.</b> Damage did not stop her: only a stun, a lock on the altar or a kill breaks a tribute. Undo or restart."
      : "Round " + S.round + ". Prism hands in her gems in " + G.left + " of her turns.";
  }
  function otNextOrder(S) { var T = { round: S.round + 1, b: S.b.map(function (X) { return { id: X.id, team: X.team, prio: X.nprio }; }) }; otOrder(T); return T.order; } // next round's order, from the priorities set so far
  function otNew() { // the draft becomes bodies: ids follow draft order, blue first, with Cassi and Issac side by side; each starts on its own spawn
    var b = [], id = 0, C = OT_CH[otGoalId];
    if (C) C.bodies.forEach(function (q) { b.push(otBody(id++, q[0], q[1], q[2], q[3])); });
    else [0, 1].forEach(function (team) { var spot = 0; otCfg[team].forEach(function (c) { if (c.pick) (c.pick === "Cassi & Issac" ? ["Cassi", "Issac"] : [c.pick]).forEach(function (name) { b.push(otBody(id++, team, name, OT_SPAWN[team][OT_START[spot++]], c)); }); }); });
    b.forEach(function (B) { if (B.name === "Cassi" || B.name === "Issac") b.forEach(function (O) { if (O.team === B.team && O !== B && (O.name === "Cassi" || O.name === "Issac")) B.link = O.id; }); });
    otS = { round: 1, b: b, order: [], idx: 0, bank: [0, 0], lk: [0, 0], st: null, log: [], over: -1, dbl: false, last: -1, goal: C ? { id: otGoalId, done: 0, seen: false, left: 0, round: 0, how: "" } : null }; if (C && C.init) C.init(otS); otJudge(otS, "auto");
    otOrder(otS); otFx = { who: -1, fx: "", hits: [] }; otBegin(otS); otAuto(otS);
    otHist = []; otMode = ""; otPick = -1; otNote = ""; otRef = ""; otBan = ""; otShop.open = false; otShop.qty = 1;
  }

  /* ---- drawing: the board, the bar, the cards, the shop ---- */
  var ART = window.NovaArt, spr = ART.spr, ab = ART.ab, ui = ART.ui, TEAMC = ["#58b0ff", "#ff6b5a"], SIDE = ["Blue", "Red"], STAT_IC = [16, 15, 17];
  var IC_LOCK = ART.item("lock"), IC_CRYSTAL = ART.item("crystal"), COIN = ui(0, "gold"), GEM = ui(1, "gems"), HEART = ui(16, "health");
  function itemIc(fam, st, emblem) { return ART.item(fam, st, emblem); }
  function otFace(X) { var f = OT_FACE[X.name]; return f ? window.NovaFace.img(f, "") : ""; }
  function otFaces(pick) { // a pick's portrait: one face, or both cats for the one pick that makes two bodies
    return pick === "Cassi & Issac" ? '<span class="tb-duo">' + window.NovaFace.img("cassi", "") + window.NovaFace.img("issac", "") + "</span>" : '<span class="tb-solo">' + window.NovaFace.img(OT_FACE[pick], "") + "</span>"; }
  function otSetup() { // the team builder: three slots a team. A slot is a champion's portrait with its gems, gold, health and priority; an empty one adds a champion. Redrawn only when a pick changes, so typing is never interrupted
    var step = function (f, at, d, lab) { return '<button type="button" class="tb-st" data-step="' + d + '" data-sf="' + f + '"' + at + ' aria-label="' + lab + '">' + (d < 0 ? "−" : "+") + "</button>"; };
    var num = function (f, at, c, ic, d, lab) { return '<div class="tb-row">' + ic + step(f, at, -d, lab + ", less") + '<input type="text" inputmode="numeric" maxlength="4" data-f="' + f + '"' + at + ' value="' + c[f] + '" aria-label="' + lab + '">' + step(f, at, d, lab + ", more") + "</div>"; };
    $("ot-setup").innerHTML = [0, 1].map(function (tm) {
      var open = otRoster && otRoster[0] === tm ? otRoster[1] : -1, n = otCfg[tm].filter(function (o) { return o.pick; }).length;
      return '<div class="tb-team ' + (tm ? "b" : "a") + '"><b class="tb-side">' + SIDE[tm] + '</b><div class="tb-cards">' + otCfg[tm].map(function (c, i) { var at = ' data-at="' + tm + "," + i + '"', lab = SIDE[tm] + " pick " + (i + 1);
        if (!c.pick) return '<button type="button" class="tb-card tb-empty' + (open === i ? " on" : "") + '" data-roster="' + tm + "," + i + '" aria-expanded="' + (open === i) + '"><span>+</span><b>Add a champion</b><small>pick ' + (i + 1) + "</small></button>";
        return '<div class="tb-card' + (open === i ? " on" : "") + '"><button type="button" class="tb-who" data-roster="' + tm + "," + i + '" aria-expanded="' + (open === i) + '" aria-label="' + lab + ": " + otEsc(c.pick) + '. Change champion">' + otFaces(c.pick) + "<b>" + otEsc(c.pick) + "</b><small>pick " + (i + 1) + " · swap</small></button>" +
          num("gems", at, c, GEM, 10, lab + ", gems carried, 0 to 9,999") + num("gold", at, c, COIN, 100, lab + ", gold, 0 to 9,999") +
          '<div class="tb-row tb-hp">' + HEART + '<input type="range" min="1" max="100" step="1" data-f="hp"' + at + ' value="' + c.hp + '" aria-label="' + lab + ', starting health, 1 to 100 per cent"><output>' + c.hp + "%</output></div>" +
          '<div class="tb-row"><i class="tb-p" title="Priority: within a team the higher acts first">P</i>' + step("prio", at, -1, lab + ", priority, lower") + '<input type="text" inputmode="numeric" maxlength="4" data-f="prio"' + at + ' value="' + c.prio + '" aria-label="' + lab + ', starting priority, -999 to 999">' + step("prio", at, 1, lab + ", priority, higher") + "</div></div>"; }).join("") + "</div>" +
        (open >= 0 ? '<div class="tb-roster" role="group" aria-label="Choose ' + SIDE[tm] + "'s pick " + (open + 1) + '">' + DRAFT.map(function (nm) { var taken = otCfg[tm].some(function (o, j) { return j !== open && o.pick === nm; }), cur = otCfg[tm][open].pick === nm;
            return '<button type="button" class="tb-opt' + (cur ? " cur" : "") + '" data-pickname="' + otEsc(nm) + '"' + (taken ? ' disabled title="' + SIDE[tm] + " already has " + otEsc(nm) + '"' : "") + ">" + otFaces(nm) + "<b>" + otEsc(nm) + "</b></button>"; }).join("") +
          (otCfg[tm][open].pick && n > 1 ? '<button type="button" class="tb-opt tb-none" data-pickname=""><span class="tb-solo"><i class="tb-x">×</i></span><b>Leave empty</b></button>' : "") + "</div>" : "") + "</div>"; }).join("") +
      '<p class="ot-draftmsg" id="ot-draftmsg" aria-live="polite"></p>';
    var sm = $("ot-free") && $("ot-free").querySelector("summary"); // the closed drawer still shows who is on each team
    if (sm) sm.innerHTML = '<span class="tb-sum"><b>Teams</b>' + [0, 1].map(function (tm) { return '<span class="tb-mini ' + (tm ? "b" : "a") + '">' + otCfg[tm].filter(function (c) { return c.pick; }).map(function (c) { return otFaces(c.pick); }).join("") + "</span>"; }).join("<em>v</em>") + "</span>";
  }
  function otPickSet(tm, i, name) { // put a champion in a slot under the draft's rules -> "" or why not
    if (name && otCfg[tm].some(function (o, j) { return j !== i && o.pick === name; })) return SIDE[tm] + " already has " + name + ": a team picks each champion once (the engine answers a duplicate pick with return code 14). The other team may still take it.";
    if (!name && !otCfg[tm].some(function (o, j) { return j !== i && o.pick; })) return "A team needs at least one champion.";
    otCfg[tm][i].pick = name; return "";
  }
  function otPick2(tm, i, name) { var msg = otPickSet(tm, i, name); otRoster = null; otSetup(); $("ot-draftmsg").textContent = msg; if (!msg) { otNew(); sequencer(); } return msg; } // a pick from the roster: redraw the builder and start the fight again
  function otItemList(X) { // what a champion owns, as the game's own icons: an emblem, or a stack of shards with its count
    var out = [];
    Object.keys(X.sh).forEach(function (key) { var q = key.split("|"), f = OT_FAMS.filter(function (z) { return z[0] === q[0]; })[0], c = X.sh[key], done = Math.floor(c / f[1]), rest = c % f[1], stat = OT_STAT[+q[1]];
      if (done) out.push('<i class="it" data-item="' + key + '" title="' + q[0] + " Emblem of " + stat + (done > 1 ? " x " + done : "") + ": " + otEsc(f[2]) + '">' + itemIc(q[0], +q[1], true) + (done > 1 ? "<u>" + done + "</u>" : "") + "</i>");
      if (rest) out.push('<i class="it" data-item="' + key + '" title="' + q[0] + " Shard of " + stat + ", " + rest + " of " + f[1] + '">' + itemIc(q[0], +q[1], false) + "<u>" + rest + "</u></i>"); });
    if (X.crystal) out.push('<i class="it" title="A teleport crystal, ready to use">' + IC_CRYSTAL + "</i>");
    if (X.lock) out.push('<i class="it" title="An altar lock, ready to place">' + IC_LOCK + "</i>");
    return out;
  }
  function otSlots(X, min) { var L = otItemList(X); while (L.length < min) L.push('<i class="it empty"></i>'); return L.join(""); }
  function otSpellTip(B, sl) { // what a spell slot does right now, in the acting champion's own numbers
    var info = KITS[B.k][2 + sl], eff = OT_KIT[B.name][3 + sl], foc = otFoc(B), out = otOut(B), s;
    if (info[1] === "reset") s = "gives back a spent basic attack" + (eff.empower ? ", and the next basic attack this turn stuns" : "") + ". Refused while the attack is still unused";
    else if (info[1] === "dash") s = "up to two tiles: click where to land" + (eff.landing ? ". Every enemy beside the landing takes " + Math.round(eff.d * foc * out) + " and is stunned" : "") + ". A dash is a cast, not a walk";
    else if (eff.shield) s = "a shield of " + Math.round(eff.shield * foc) + " (" + eff.shield + " × Focus) for five of its turns";
    else if (eff.heal) s = "restores up to " + Math.round(3 * foc) + " (3 × Focus) to another allied champion within 4 tiles: click it";
    else if (eff.area) s = Math.round(eff.d * foc * out) + " damage (" + eff.d + " × Focus)" + (eff.stun ? " and a stun" : "") + " to every enemy within one tile of a centre you pick, up to 4 tiles away";
    else s = (eff.d ? Math.round(eff.d * foc * out) + " damage (" + eff.d + " × Focus)" : "no damage") + (eff.stun ? " and a stun" : "") + " to an enemy within 4 tiles: click it";
    return info[0] + ": " + s + "." + (info[2] ? " Cannot be cast in a turn with a walk." : "") + " Rests for 8 of its turns after a cast.";
  }
  function otShopHtml(S) { // the shop, in the visualiser's arrangement: family, stat, the selected item with a quantity, then the inventory
    var B = otNow(S), G = OT_GROW[B.name], f = OT_FAMS[otShop.fam], st = otShop.stat, own = B.sh[f[0] + "|" + st] || 0, rest = own % f[1], miss = f[1] - rest, qty = otShop.qty, cons = otShop.sel !== "shard";
    var why = otWhyNot(S, otShop.sel, cons ? 10 : 30 * qty), inv = otItemList(B), isC = otShop.sel === "crystal", cname = isC ? "Teleport crystal" : "Altar lock", right;
    if (cons) right = '<div class="sh-sel">' + (isC ? IC_CRYSTAL : IC_LOCK) + '<b class="sh-name">' + cname + '</b></div><p class="sh-rec">' + (isC ? "Pick a free tile within three. After a channel of three turns the champion lands there, and the tile is held for it meanwhile. It cannot be cancelled and damage does not stop it. A stun does, and the crystal is lost." : "Place it on the altar from within two tiles. The other team cannot tribute there, and every tribute already under way at the altar is cancelled. Five hits clear it.") +
      '</p><p class="sh-own">Carry up to 1. Owned: ' + (B[otShop.sel] ? 1 : 0) + '.</p><button type="button" class="sh-buy" data-shop="buy"' + (why ? " disabled" : "") + "><span>Buy " + cname + "</span><span>" + COIN + " 10</span></button>";
    else { right = '<div class="sh-sel">' + itemIc(f[0], st, false) + '<b class="sh-name">' + f[0] + " Shard of " + OT_STAT[st] + '</b></div><p class="sh-plus s' + st + '">+' + (+(G[st] * qty).toFixed(1)) + " " + ui(STAT_IC[st], OT_STAT[st]) + " <small>(" + qty + " × " + G[st] + ")</small></p>" +
      '<p class="sh-rec"><span class="sh-recipe">' + itemIc(f[0], st, false) + " " + f[1] + " shards → " + itemIc(f[0], st, true) + " 1 emblem</span>" + f[2] + (f[3] ? "" : " <em>No effect here: the sandbox has no camps.</em>") + '</p><p class="sh-own">' + rest + " / " + f[1] + " shards owned · Combines automatically" + (own >= f[1] ? " · " + Math.floor(own / f[1]) + " made" : "") + "</p>" +
      '<div class="sh-kv"><span>Shard price</span><b>' + COIN + ' 30</b></div><div class="sh-kv"><span>Quantity</span><span class="sh-qty"><button type="button" data-shop="qty" data-v="-1" aria-label="One fewer"' + (qty <= 1 ? " disabled" : "") + '>−</button><b>' + qty + '</b><button type="button" data-shop="qty" data-v="1" aria-label="One more"' + (qty >= 25 ? " disabled" : "") + ">+</button></span></div>" +
      '<button type="button" class="sh-next" data-shop="next" title="Select the shards still missing from the next emblem"><span>Next emblem</span><span>' + miss + (miss === 1 ? " shard" : " shards") + " · " + COIN + " " + 30 * miss + "</span></button>" +
      '<button type="button" class="sh-buy" data-shop="buy"' + (why ? " disabled" : "") + "><span>Buy " + qty + (qty === 1 ? " shard" : " shards") + "</span><span>" + COIN + " " + 30 * qty + "</span></button>";
      if (B.name === "Tavi") { var sw = otSellWhy(S), dn = Math.floor(own / f[1]);
        right += '<div class="sh-sell">' + (rest ? '<button type="button" data-shop="sell" data-v="0"' + (sw ? " disabled" : "") + ">Sell 1 shard for " + COIN + " 30</button>" : "") + (dn ? '<button type="button" data-shop="sell" data-v="1"' + (sw ? " disabled" : "") + ">Sell the emblem for " + COIN + " " + 30 * f[1] + "</button>" : "") +
          "<small>" + (own ? sw || "Tavi sells at full value, as often as he likes, on his spawn." : "Tavi does not own this item.") + "</small></div>"; } }
    return '<div class="sh-win" role="dialog" aria-modal="true" aria-label="Champion shop"><div class="sh-h"><b>Shop</b><button type="button" class="sh-grant" data-shop="grant" title="A sandbox grant: not something the game allows">+300 gold</button><span class="sh-pill">' + B.name + "'s gold " + COIN + " <b>" + Math.floor(B.gold + 1e-9).toLocaleString("en-GB") + '</b></span><button type="button" data-shop="close" aria-label="Close shop">Close</button></div>' +
      '<div class="sh-cols"><div class="sh-l"><h5>Equipment</h5><p class="sh-step"><i>1</i> Family</p><div class="sh-fams">' + OT_FAMS.map(function (z, j) { return '<button type="button" class="sh-b' + (z[3] ? "" : " dim") + '" data-shop="fam" data-v="' + j + '" aria-pressed="' + (!cons && j === otShop.fam) + '" title="' + otEsc(z[2]) + '">' + itemIc(z[0], st, false) + z[0] + "</button>"; }).join("") + "</div>" +
      '<p class="sh-step"><i>2</i> Stat</p><div class="sh-stats">' + [1, 0, 2].map(function (j) { return '<button type="button" class="sh-b" data-shop="stat" data-v="' + j + '" aria-pressed="' + (!cons && j === st) + '">' + OT_STAT[j] + "<small>+" + G[j] + " a shard</small></button>"; }).join("") + "</div>" +
      '<h5>Consumables</h5><div class="sh-cons"><button type="button" class="sh-c" data-shop="sel" data-v="crystal" aria-pressed="' + isC + '">' + IC_CRYSTAL + "<span>Teleport crystal<small>" + COIN + ' 10</small></span></button><button type="button" class="sh-c" data-shop="sel" data-v="lock" aria-pressed="' + (otShop.sel === "lock") + '">' + IC_LOCK + "<span>Altar lock<small>" + COIN + ' 10</small></span></button></div><p class="sh-tip">Double-click an item to buy it.</p></div>' +
      '<div class="sh-r"><h5>Selected item</h5>' + right + '<p class="sh-msg" id="ot-shopmsg">' + why + "</p></div></div>" +
      "<h5>" + B.name + "'s inventory</h5><div class=\"sh-inv\">" + (inv.join("") || '<small class="none">Nothing bought yet.</small>') + "</div></div>";
  }
  /* ---- the board: the Maps renderer's scene under the shared camera, with the champions drawn on top ---- */
  // The sandbox is a small map of its own (open ground, two spawns, an altar), so it is drawn by the same code as the Maps tab and
  // the replays and moves the same way: scroll to zoom, drag to pan, tokens from far out and the game's sprites close up.
  var otB = null, otCur = null, otReach = "", otShown = {}, otFrom = {}, otT0 = 0, otRaf = 0;
  var OT_THEME = { grass: "#5e6f25", hi: "#8d9e25", shade: "#395125", nearwall: "#4b6927", dirt: "#504e26", dirtdark: "#454521", dusty: "#58562c", moss: "#444c23", pebble: "#545447", slab: "#545242", flowerA: "#d9cc8c", flowerB: "#b89ed9", flowers: 1, bush: "#05332a", bushmin: "#789065", bushmax: "#c0d6a0" }; // the standard map palette
  function otMap() { // this board as a map the Maps renderer can draw. Its rows run bottom to top, ours top to bottom
    var rows = [], x, y, s; for (y = OT_H - 1; y >= 0; y--) { s = ""; for (x = 0; x < OT_W; x++) s += otIsAltar([x, y]) ? "A" : otSpawnOf([x, y]) === 0 ? "1" : otSpawnOf([x, y]) === 1 ? "2" : "."; rows.push(s); }
    return { w: OT_W, h: OT_H, rows: rows, name: "sandbox", theme: OT_THEME, inbush: [], seed: 7 };
  }
  function otXY() { var xy = $("ot-xy"); if (xy) xy.textContent = otCur ? "x: " + otCur[0] + ", y: " + otCur[1] : "x: —, y: —"; }
  function otMoved() { // the state changed: each champion slides from where it is drawn now to where it stands (a jump across the board is not a slide)
    otS.b.forEach(function (X) { var sh = otShown[X.id]; otFrom[X.id] = sh && !X.dead && Math.max(Math.abs(sh[0] - X.pos[0]), Math.abs(sh[1] - X.pos[1])) <= 2.5 ? sh.slice() : (X.dead ? [0, 0] : X.pos.slice()); }); otT0 = performance.now();
  }
  function otBoard() {
    if (otRaf) { cancelAnimationFrame(otRaf); otRaf = 0; } if (!otB || !otS) return; var v = otB.begin(); if (!v) return;
    var S = otS, B = otNow(S), c = v.c, st = S.st, over = S.over >= 0, ranged = !!KITS[B.k][1], reach = ranged ? 3 : 1, free = !over && !B.dead && !st.stunned, kind = otModeKind(B), aims = otMode && otMode !== "move" ? otAims(S, otMode) : [], mover = otPick >= 0 ? S.b[otPick] : null;
    var canStep = free && !otMode && !B.ch && !st.walked && !st.spelled && !(ranged && st.basics), now = performance.now(), q = Math.min(1, (now - otT0) / 240), ease = q * q * (3 - 2 * q), busy = q < 1, rg = otMode === "basic" ? String(reach) : otMode ? "" : otReach, x, y;
    var at = function (tx, ty) { return v.at(tx, OT_H - 1 - ty); }; // our rows run top to bottom, the map's bottom to top
    var quad = function (tx, ty) { return [at(tx - 0.5, ty - 0.5), at(tx + 0.5, ty - 0.5), at(tx + 0.5, ty + 0.5), at(tx - 0.5, ty + 0.5)]; };
    var fill = function (tx, ty, col) { var p4 = quad(tx, ty); c.beginPath(); c.moveTo(p4[0][0], p4[0][1]); c.lineTo(p4[1][0], p4[1][1]); c.lineTo(p4[2][0], p4[2][1]); c.lineTo(p4[3][0], p4[3][1]); c.closePath(); c.fillStyle = col; c.fill(); };
    for (y = 0; y < OT_H; y++) for (x = 0; x < OT_W; x++) { var t = [x, y], X0 = otAt(S, t), dd = B.dead ? 99 : cheb(B.pos, t), da = cheb(t, OT_ALTAR);
      if (canStep && dd === 1 && !otBlock(S, B, t)) fill(x, y, "rgba(88,176,255,0.3)"); // where it can step: tinted blue, as the visualiser does
      if (rg === "A" ? da === 1 : rg === "L" ? da === 1 || da === 2 : false) fill(x, y, "rgba(183,156,255,0.36)"); else if (+rg && dd >= 1 && dd <= +rg) fill(x, y, "rgba(255,255,255,0.18)"); // the reach of the action under the pointer, or of an attack being aimed
      if (otMode === "move" && (mover ? !otBlock(S, mover, t) && X0 !== mover : !!X0)) fill(x, y, "rgba(255,255,255,0.3)"); }
    aims.forEach(function (a) { fill(a[0], a[1], kind === "area" ? "rgba(255,255,255,0.1)" : "rgba(255,255,255,0.32)"); }); // what the armed action could be aimed at
    var onAim = !!otCur && aims.some(function (a) { return a[0] === otCur[0] && a[1] === otCur[1]; });
    if (kind === "area" && onAim) for (y = otCur[1] - 1; y <= otCur[1] + 1; y++) for (x = otCur[0] - 1; x <= otCur[0] + 1; x++) if (x >= 0 && y >= 0 && x < OT_W && y < OT_H) fill(x, y, "rgba(255,120,100,0.42)"); // an area spell: the nine tiles it would cover
    if (otCur) { fill(otCur[0], otCur[1], "rgba(255,255,255,0.2)"); // the tile under the pointer: a pale square, with white corners when a click there would do something
      if (onAim || otMode === "move" || (canStep && cheb(B.pos, otCur) === 1 && !otBlock(S, B, otCur))) { var p4 = quad(otCur[0], otCur[1]); c.strokeStyle = "#fff"; c.lineWidth = 2; c.beginPath();
        p4.forEach(function (pt, i) { var n1 = p4[(i + 1) % 4], n0 = p4[(i + 3) % 4]; c.moveTo(pt[0] + (n0[0] - pt[0]) * 0.28, pt[1] + (n0[1] - pt[1]) * 0.28); c.lineTo(pt[0], pt[1]); c.lineTo(pt[0] + (n1[0] - pt[0]) * 0.28, pt[1] + (n1[1] - pt[1]) * 0.28); }); c.stroke(); } }
    var ap = at(OT_ALTAR[0], OT_ALTAR[1]), tw = ap[2];
    [0, 1].forEach(function (tm) { if (!S.lk[tm]) return; var lx = ap[0] + (tm ? 0.46 : -0.46) * tw, ly = ap[1] + tw * 0.12, sz = Math.max(12, tw * 0.5), bw = tw * 0.52, bh = Math.max(3, tw * 0.1), by = ly - sz * 0.5 - bh - 3, i; // a lock stands by the altar with its health over it: five hits
      c.save(); c.shadowColor = TEAMC[tm]; c.shadowBlur = 6; ART.cell(c, "items", 1, 7, lx, ly, sz); c.restore();
      c.fillStyle = "#101012"; c.fillRect(lx - bw / 2 - 1, by - 1, bw + 2, bh + 2); c.fillStyle = TEAMC[tm]; c.fillRect(lx - bw / 2, by, bw * S.lk[tm] / 5, bh); c.fillStyle = "#101012"; for (i = 1; i < 5; i++) c.fillRect(lx - bw / 2 + bw * i / 5 - 0.5, by, 1, bh); });
    S.b.filter(function (X) { return !X.dead; }).sort(function (m, n) { return m.pos[1] - n.pos[1]; }).forEach(function (X) { // far rows first, so a nearer champion covers the one behind
      var f0 = otFrom[X.id] || X.pos, px = f0[0] + (X.pos[0] - f0[0]) * ease, py = f0[1] + (X.pos[1] - f0[1]) * ease, near = null, hit = 0, ch = X.ch, me = X.id === B.id && !over; otShown[X.id] = [px, py];
      S.b.forEach(function (O) { if (!O.dead && O.team !== X.team && (!near || cheb(O.pos, X.pos) < cheb(near.pos, X.pos))) near = O; }); // it faces its nearest enemy
      var flip = near ? near.pos[0] < X.pos[0] || (near.pos[0] === X.pos[0] && X.team === 1) : X.team === 1;
      if (ch && ch.type === "tp") otB.unit({ name: X.name, face: OT_FACE[X.name], x: ch.to[0], y: OT_H - 1 - ch.to[1], colour: TEAMC[X.team], flip: flip, alpha: 0.42 }); // a faint copy where a teleport will land
      var u = otB.unit({ key: X.id, name: X.name, face: OT_FACE[X.name], x: px, y: OT_H - 1 - py, colour: TEAMC[X.team], sel: me, flip: flip, hp: X.hp / X.max, shield: X.shield / X.max, stun: X.stun, gems: X.gems,
        pie: ch ? [1 - Math.max(0, ch.t) / ch.n, ch.type === "tribute" ? "#b07cff" : "#f2f6ff"] : null }); // a channel: a disc that fills turn by turn. From far out it is a token with its health bar over it; the one to act has a white rim
      otFx.hits.forEach(function (hh) { if (hh.id === X.id) hit += hh.dmg; });
      if (hit && otFx.t && now - otFx.t < 1100) { var fl = (now - otFx.t) / 1100, ty = u.p[1] - u.p[2] * (1.5 + fl * 0.5); c.globalAlpha = 1 - fl; c.font = "800 " + Math.max(11, u.p[2] * 0.3) + "px 'IBM Plex Mono', monospace"; c.textAlign = "center"; c.textBaseline = "middle"; c.lineWidth = 3; c.strokeStyle = "#000"; c.fillStyle = "#ff8a75"; c.strokeText("−" + hit, u.p[0], ty); c.fillText("−" + hit, u.p[0], ty); c.globalAlpha = 1; busy = true; } // what a hit took, rising off the champion
    });
    var zb = document.querySelector('#ot-status [data-sq="z100"]'); if (zb) zb.textContent = Math.round(otB.cam.zoom() * 100) + "%";
    if (busy) otRaf = requestAnimationFrame(otBoard);
  }
  function otModeKind(B) { // what the armed action wants clicked: "unit", "ally", "area", "land" or ""
    if (otMode === "basic") return "unit"; if (otMode === "tp") return "land"; if (otMode !== "s0" && otMode !== "s1") return ""; var sl = otMode === "s0" ? 0 : 1, info = KITS[B.k][2 + sl], eff = OT_KIT[B.name][3 + sl];
    return info[1] === "dash" ? "land" : eff.heal ? "ally" : eff.area ? "area" : "unit";
  }
  function sequencer() {
    var S = otS, B = otNow(S), a = B.id, K = KITS[B.k], D = OT_KIT[B.name], st = S.st, ranged = !!K[1], reach = ranged ? 3 : 1, over = S.over >= 0, row = ART.AB_ROW[B.name], free = !over && !B.dead && !st.stunned;
    var n = function (v) { return Math.round(v).toLocaleString("en-GB"); }, g = function (v) { return Math.floor(v + 1e-9).toLocaleString("en-GB"); };
    // remember where the keyboard focus is: most of what follows is redrawn, and the keys only work while focus stays inside
    var root = $("q-turn"), ae = document.activeElement, keep = root.contains(ae) && ae !== root && !ae.closest("#ot-setup") ? (ae.dataset.sq ? '[data-sq="' + ae.dataset.sq + '"]' : ae.dataset.shop ? '[data-shop="' + ae.dataset.shop + '"]' + (ae.dataset.v !== undefined ? '[data-v="' + ae.dataset.v + '"]' : "") : ae.dataset.x !== undefined ? '.ot-tile[data-x="' + ae.dataset.x + '"][data-y="' + ae.dataset.y + '"]' : ae.dataset.prio ? "[data-prio]" : "") : null;
    if ($("ot-tip")) $("ot-tip").hidden = true;
    // the overlays at the top: sandbox buttons, the tribute bar, the readout, each team's portraits, and this round's order
    var chip = function (X, cls) { return '<span class="ovz-face ' + (X.team ? "b" : "a") + (cls || "") + (X.id === a && !over ? " act" : "") + (X.dead ? " dead" : "") + '" title="' + X.name + (X.dead ? ", dead: back in " + Math.max(0, X.resp) + " of its turns" : "") + '">' + (X.dead ? Math.max(0, X.resp) : otFace(X)) + "</span>"; };
    var G = S.goal, C = G && OT_CH[G.id], nx = otNextOrder(S), lastId = S.order[S.order.length - 1], join = S.b[lastId].team !== S.b[nx[0]].team ? "" : lastId === nx[0] ? "dbl" : "pair";
    // what to play: the challenges and free play, then the task and where it stands
    $("ot-goal").innerHTML = '<div class="og-tabs" role="group" aria-label="What to play"><button type="button" data-goal="" aria-pressed="' + !otGoalId + '">Free play</button><span class="og-lab">Challenges</span>' + Object.keys(OT_CH).map(function (k) { return '<button type="button" data-goal="' + k + '" aria-pressed="' + (otGoalId === k) + '">' + OT_CH[k].title + "</button>"; }).join("") + "</div>" +
      (C ? '<div class="og-task"><div><p><b>' + C.title + ".</b> " + C.task + '</p><p class="og-rule">' + C.rule + '</p></div><div><p class="og-res' + (G.done === 1 ? " ok" : G.done === 2 ? " bad" : "") + '" role="status">' + otVerdict(S) + '</p><div class="og-btns"><button type="button" data-sq="how" aria-expanded="' + otHow + '">' + (otHow ? "Hide the solution" : "Show a solution") + '</button><a href="' + C.from + '">Where this comes from: ' + C.fromText + "</a></div></div>" + (otHow ? '<p class="og-how">' + C.how + "</p>" : "") + "</div>"
        : "");
    if ($("ot-free")) $("ot-free").hidden = !!C;
    $("ot-status").innerHTML = '<div class="ovz-btns"><button type="button" data-sq="new">' + (C ? "Restart" : "New fight") + "</button>" + (C ? "" : '<button type="button" data-sq="move" aria-pressed="' + (otMode === "move") + '">Move a champion</button>') +
      '<span class="ovz-zoom" role="group" aria-label="Zoom"><button type="button" data-sq="zout" aria-label="Zoom out">−</button><button type="button" data-sq="z100" aria-label="Reset zoom">' + Math.round((otB ? otB.cam.zoom() : 1) * 100) + '%</button><button type="button" data-sq="zin" aria-label="Zoom in">+</button></span></div>' +
      '<div class="ovz-trib" title="Gems tributed. The first team to 1,000 wins"><i style="width:' + Math.min(50, S.bank[0] / 20) + '%"></i><u style="width:' + Math.min(50, S.bank[1] / 20) + '%"></u><b></b><span>' + n(S.bank[0]) + " tributed · first to 1,000 · " + n(S.bank[1]) + " tributed</span></div>" +
      '<div class="ovz-read"><span id="ot-xy">x: —, y: —</span></div>' +
      '<div class="ovz-order" title="This round\'s turn order: each team by priority, then draft order, one body at a time. ' + SIDE[S.round % 2 ? 0 : 1] + ' starts this round"><em>Round ' + S.round + "</em>" + S.order.map(function (id, j) { return chip(S.b[id], " sm" + (j < S.idx ? " done" : "") + (join === "dbl" && j === S.order.length - 1 ? " oz-dbl" : "")); }).join("") +
        '<i class="ovz-join ' + (join === "dbl" ? "oz-jd" : join === "pair" ? "oz-jp" : "") + '" title="' + (join === "dbl" ? "A double turn: the same champion ends this round and starts the next" : join === "pair" ? "The same team ends this round and starts the next" : "The round changes here") + '">' + (join === "dbl" ? "double turn" : join === "pair" ? "same team twice" : "") + '</i><em>Round ' + (S.round + 1) + "</em>" + nx.map(function (id, j) { return chip(S.b[id], " sm oz-nx" + (join === "dbl" && !j ? " oz-dbl" : "")).replace(" act", ""); }).join("") + "</div>" +
      (otBan ? '<div class="ovz-alert" role="alert">' + otBan + "</div>" : "");
    // the board itself is a canvas: the Maps renderer's scene under the shared camera, drawn by otBoard()
    var kind = otModeKind(B), canStep = free && !otMode && !B.ch && !st.walked && !st.spelled && !(ranged && st.basics), mover = otPick >= 0 ? S.b[otPick] : null;
    otMoved(); otBoard();
    // the action bar, floating over the foot of the stage: the champion whose turn it is
    var tile = function (key, ic, label, kbd, badge, cls, tip, rg) { return '<button type="button" class="ab-t k-' + key + (cls ? " " + cls : "") + '" data-sq="' + key + '" data-tip="' + otEsc(tip) + '"' + (rg ? ' data-rg="' + rg + '"' : "") + (otMode === key ? ' aria-pressed="true"' : "") + (over && key !== "passive" && key !== "shop" ? " disabled" : "") +
      '><i class="ab-ic">' + ic + "</i><b>" + label + "</b>" + (kbd ? "<kbd>" + kbd + "</kbd>" : "") + (badge ? '<em class="' + badge[1] + '">' + badge[0] + "</em>" : "") + "</button>"; };
    var spell = function (sl) { var info = K[2 + sl], eff = D[3 + sl];
      return tile("s" + sl, ab(1 + sl, row), info[0], sl ? "W" : "Q", B.cd[sl] ? [B.cd[sl], "cd"] : null, B.cd[sl] || st.cast || B.ch || !free ? "off" : "", otSpellTip(B, sl), info[1] === "dash" ? 2 : info[1] === "spell" && !eff.shield ? 4 : 0); };
    var buff = function (label, num) { return '<span class="ab-chip">' + (num !== "" ? "<u>" + num + "</u>" : "") + label + "</span>"; }, sep = '<span class="ab-sep"></span>', chn = B.ch ? (B.ch.type === "recall" ? "recall" : B.ch.type === "tp" ? "teleport" : "tribute") : "", ing = chn === "recall" ? "recalling" : chn === "teleport" ? "teleporting" : "tributing";
    var prompt = { unit: "Choose a target: click a lit enemy" + (otMode === "basic" && S.lk[1 - B.team] ? " or the locked altar" : ""), ally: "Choose an ally to heal: click a lit champion", area: "Choose the centre: every enemy within one tile of it is hit", land: "Choose where to land: click a lit tile" }[kind];
    var line = otNote ? otNote : otMode === "move" ? (mover ? "Click a lit tile to put " + mover.name + " there" : "Click the champion to move") + " · right-click or <kbd>Esc</kbd> to cancel" : prompt ? prompt + " · right-click or <kbd>Esc</kbd> to cancel" :
      otRef ? '<span class="bad">' + otRef + "</span>" : over ? "The game is over. New fight starts another." : B.dead ? B.name + " is dead and returns in " + Math.max(0, B.resp) + " of its turns. It can still shop and set its priority. End the turn to go on." :
      st.stunned ? B.name + " is stunned: every action is refused this turn. It can still set its priority. End the turn to go on." : B.ch ? B.name + " is " + ing + ". End the turn to let it run" + (chn === "teleport" ? ": a teleport cannot be cancelled." : ", or cancel it.") :
      "<b>" + B.name + " to act.</b> " + (canStep ? "Click a blue-tinted tile to walk, or pick an action and then its target." : "Its walk is used this turn: pick an action, or end the turn.");
    $("ot-bar").innerHTML = '<div class="ab-buffs">' + (B.ch ? buff(ing, Math.max(0, B.ch.t)) : "") + (B.shield > 0 ? buff("shield " + n(B.shield), B.shieldT) : "") + (B.empower ? buff("next hit stuns", "") : "") + (B.stun ? buff("stunned", "") : "") + (B.dead ? buff("dead", Math.max(0, B.resp)) : "") + "</div>" +
      '<div class="ab-who"><span class="ab-port ' + (B.team ? "b" : "a") + (B.dead ? " dead" : "") + '">' + otFace(B) + "</span><b>" + B.name + "</b><small>" + SIDE[B.team].toLowerCase() + "</small></div>" +
      '<div class="ab-main"><div class="ab-tiles">' + tile("passive", ab(0, row), "Passive", "", null, "pas", B.name + "'s passive: " + OT_PASSIVE[B.name]) + sep +
        tile("basic", ab(3, 0), "Attack", "A", null, st.attack && !B.ch && free ? "" : "off", "Basic attack: " + Math.round(B.str * otOut(B)) + " damage to an enemy within " + reach + (ranged ? ". A ranged champion walks or shoots in a turn, not both." : ". A melee champion can walk and hit in the same turn.") + (B.name === "Varg" ? " It splashes the same onto other enemies beside the target." : ""), reach) + sep + spell(0) + spell(1) + sep +
        tile("recall", ab(1, 0), chn === "recall" ? "Cancel" : "Recall", "B", null, chn === "recall" ? "on" : B.ch || !free ? "off" : "", chn === "recall" ? "Cancel the recall. It can still act this turn." : "Recall: home at the start of its turn in " + (B.fams.Home ? 3 : 5) + " turns. Damage or a stun breaks it.") +
        tile("bank", ab(0, 0), chn === "tribute" ? "Cancel" : "Gems", "G", [B.gems, "gm"], chn === "tribute" ? "on" : B.gems && !B.ch && free ? "" : "off", chn === "tribute" ? "Cancel the tribute. It can still act this turn." : "Tribute the gems it carries, from a tile next to the altar: one turn for every ten gems. Damage does not stop it. A stun or a lock does.", "A") + sep +
        (B.crystal ? '<button type="button" class="ab-slot has" data-sq="tp" data-rg="3" data-tip="Teleport crystal: pick a free tile within 3 and land there at the start of its turn in 3 turns. It cannot be cancelled and damage does not stop it. A stun does."' + (otMode === "tp" ? ' aria-pressed="true"' : "") + (over ? " disabled" : "") + ">" + IC_CRYSTAL + "<kbd>1</kbd><em>1</em></button>" : '<span class="ab-slot" title="No teleport crystal: the shop sells one for 10 gold"></span>') +
        (B.lock ? '<button type="button" class="ab-slot has" data-sq="lock" data-rg="L" data-tip="Altar lock: place it from within 2 tiles of the altar. The other team cannot tribute there until five hits clear it."' + (over ? " disabled" : "") + ">" + IC_LOCK + "<kbd>2</kbd><em>1</em></button>" : '<span class="ab-slot" title="No altar lock: the shop sells one for 10 gold"></span>') +
        '<span class="ab-gap"></span>' + tile("shop", ab(4, 0), "Shop", "P", null, "", "Shop: shards, emblems, the altar lock and the teleport crystal. Buying needs your own spawn tiles, or being dead.") + "</div>" +
      '<p class="ab-line" id="ot-line" aria-live="polite">' + line + "</p>" +
      '<div class="ab-row"><span class="ab-hp" title="Health"><i>♥</i> ' + n(Math.max(0, B.hp)) + "/" + n(B.max) + (B.shield > 0 ? " <small>+" + n(B.shield) + "</small>" : "") + '</span><span class="ab-items">' + otSlots(B, 6) + '</span><span class="ab-gold" title="Gold">' + COIN + " " + g(B.gold) + '</span><span class="ab-gems" title="Gems carried">' + GEM + " " + g(B.gems) +
        '</span><label class="ab-prio" title="Its priority from the next round on: within a team the higher number acts first, and a tie goes to the earlier pick. This round it is acting on ' + B.prio + '">Next priority <input type="text" inputmode="numeric" maxlength="4" data-prio="1" value="' + B.nprio + '"' + (over ? " disabled" : "") + '></label><button type="button" class="ab-end" data-sq="end"' + (over ? " disabled" : "") + ">End turn <kbd>E</kbd></button></div></div>";
    // the side panel: one card a champion
    $("ot-cards").innerHTML = S.b.map(function (X3) { var cds = [0, 1].map(function (s) { return KITS[X3.k][2 + s][0] + (X3.cd[s] ? " in " + X3.cd[s] : " ready"); }).join(" · "), items = otItemList(X3).join("");
      return '<div class="cc ' + (X3.team ? "b" : "a") + (X3.id === a && !over ? " act" : "") + (X3.dead ? " dead" : "") + '"><div class="cc-h"><span class="cc-port">' + otFace(X3) + "</span><b>" + X3.name + '</b><span class="cc-p" title="Priority this round' + (X3.nprio !== X3.prio ? ", and " + X3.nprio + " from the next" : "") + '">P ' + X3.prio + (X3.nprio !== X3.prio ? "→" + X3.nprio : "") + '</span><span class="cc-g" title="Gold">' + COIN + " " + g(X3.gold) + '</span><span class="cc-m" title="Gems carried">' + GEM + " " + g(X3.gems) + "</span></div>" +
        '<i class="ot-hp"><u style="width:' + Math.max(0, 100 * X3.hp / X3.max) + '%"></u>' + (X3.shield > 0 ? '<s style="width:' + Math.min(100, 100 * X3.shield / X3.max) + '%"></s>' : "") + "</i>" +
        '<div class="cc-s"><span class="h" title="Health">' + ui(16) + " " + n(Math.max(0, X3.hp)) + "/" + n(X3.max) + '</span><span class="s" title="Strength">' + ui(15) + " " + (+X3.str.toFixed(1)) + '</span><span class="f" title="Focus">' + ui(17) + " " + (+otFoc(X3).toFixed(1)) + "</span></div>" + (items ? '<div class="cc-i">' + items + "</div>" : "") +
        '<div class="cc-t">' + (X3.dead ? "<em>dead: back in " + Math.max(0, X3.resp) + "</em>" : "") + (X3.stun ? "<em>stunned</em>" : "") + (X3.empower ? "<em>next hit stuns</em>" : "") + (X3.shield > 0 ? "<em>shield " + n(X3.shield) + ", " + X3.shieldT + " turns</em>" : "") + (X3.ch ? "<em>" + (X3.ch.type === "recall" ? "recalling" : X3.ch.type === "tp" ? "teleporting" : "tributing") + ", " + Math.max(0, X3.ch.t) + " to go</em>" : "") + "<small>" + cds + "</small></div></div>"; }).join("");
    var rows = S.log.slice(-60), lastR = 0;
    $("sq-out").innerHTML = rows.map(function (e) { var head = e.r !== lastR ? '<li class="rd">Round ' + e.r + "</li>" : ""; lastR = e.r;
      return head + '<li class="' + (e.cls === "no" || e.cls === "unk" ? "no" : "") + '"><i class="dot" style="background:' + TEAMC[S.b[e.who].team] + '"></i>' + (e.cls === "no" ? '<span class="pill bad">refused' + (e.rc ? " · return code " + e.rc : "") + "</span> " : e.cls === "unk" ? '<span class="pill unk">not measured</span> ' : "") + "<span>" + e.text + "</span></li>"; }).join("") || '<li class="no">Nothing has happened yet. ' + B.name + " acts first.</li>";
    $("sq-out").scrollTop = $("sq-out").scrollHeight;
    // the shop, in its own window over the stage
    $("ot-shop").hidden = !otShop.open; $("ot-shop").innerHTML = otShop.open ? otShopHtml(S) : "";
    var out = $("sq-reach");
    if (over) out.innerHTML = "<b>" + SIDE[S.over] + " wins with " + n(S.bank[S.over]) + " gems tributed.</b> Press New fight to go again.";
    else if (S.dbl) out.innerHTML = "<b>A double turn.</b> " + B.name + " acted last in round " + (S.round - 1) + " and acts first in round " + S.round + ": nobody acts in between.";
    else out.textContent = "";
    $("ot-undo").disabled = !otHist.length;
    var box = $("ot-cards"), ac = box.querySelector(".cc.act"); if (ac && box.scrollHeight > box.clientHeight) { if (ac.offsetTop < box.scrollTop) box.scrollTop = ac.offsetTop - 4; else if (ac.offsetTop + ac.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = ac.offsetTop + ac.offsetHeight - box.clientHeight + 4; } // the column scrolls when there are many bodies
    if (keep !== null && !root.contains(document.activeElement)) { var el = keep ? root.querySelector(keep) : null; otQuiet = true; (el && !el.disabled ? el : root).focus({ preventScroll: true }); otQuiet = false; }
  }
  function otSnap() { otHist.push(JSON.stringify(otS)); if (otHist.length > 300) otHist.shift(); } // one step of undo for every input, as the visualiser's Ctrl+Z
  function otApply(act) { // carry out one action and write it into the timeline: who, what, and what came of it
    var S = otS, B = otNow(S), r, where = act.to && (act.a === "walk" || act.a === "tp" || (act.a !== "basic" && KITS[B.k][2 + (act.a === "s0" ? 0 : 1)] && KITS[B.k][2 + (act.a === "s0" ? 0 : 1)][1] === "dash")) ? " to " + act.to[0] + ", " + act.to[1] : "";
    otSnap(); otFx = { who: B.id, fx: "", hits: [], t: performance.now() }; r = otDo(S, act); if (r.no) otHist.pop(); otFx.fx = r.no ? "" : r.fx; if (!r.no) otJudge(S, "act");
    otLog(S, B.id, B.name + (act.a === "walk" && !r.no ? " walks" + where : ": " + r.label + (r.no ? "" : where)) + (r.no ? ": " + r.no : r.note ? ": " + r.note : ""), r.no ? (r.unk ? "unk" : "no") : "", r.rc);
    otRef = r.no ? r.label + (r.unk ? " was not carried out" : " refused" + (r.rc ? " (return code " + r.rc + ")" : "")) + ": " + r.no + "." : "";
  }
  function otAct(what) {
    otNote = ""; otRef = ""; otBan = ""; var S = otS, B = otNow(S), probe;
    if (what === "zin" || what === "zout" || what === "z100") { if (otB) { if (what === "z100") otB.cam.reset(); else otB.cam.step(what === "zin" ? 1 : -1); } return; } // the board's zoom, as on the other boards
    if (what === "how") otHow = !otHow;
    else if (what === "new") otNew();
    else if (what === "undo") { if (otHist.length) { otS = JSON.parse(otHist.pop()); otFx = { who: -1, fx: "", hits: [] }; otMode = ""; otPick = -1; } }
    else if (what === "move") { if (S.goal) return; otMode = otMode === "move" ? "" : "move"; otPick = -1; otShop.open = false; }
    else if (what === "shop") { otShop.open = !otShop.open; otShop.qty = 1; otMode = ""; }
    else if (what === "passive") otNote = "<b>" + B.name + "'s passive.</b> " + OT_PASSIVE[B.name];
    else if (S.over >= 0) return;
    else if (what === "end") { otSnap(); otLog(S, B.id, B.name + " ends the turn", "end"); otTick(S); otFx = { who: -1, fx: "", hits: [] }; otBegin(S); otAuto(S); otMode = ""; otPick = -1; otShop.open = false; }
    else if (otNeedsAim(B, what)) { // an aimed action: nothing is chosen for the reader. If it could not start at all, say why now; if nothing is in reach, say that
      if (otMode === what) otMode = "";
      else { probe = otDo(JSON.parse(JSON.stringify(S)), { a: what }); if (!probe.pick) otApply({ a: what }); else if (!otAims(S, what).length) { otRef = probe.label + ": nothing it could be aimed at is in reach."; otMode = ""; } else otMode = what; }
    }
    else { otApply({ a: what }); otMode = ""; }
    sequencer();
  }
  function otTile(x, y) {
    otNote = ""; otRef = ""; otBan = ""; var S = otS, B = otNow(S), t = [x, y], X = otAt(S, t), bad = false;
    if (otMode === "move") { // a sandbox edit: any living champion can be put on any tile it could stand on
      if (otPick < 0) { if (X) otPick = X.id; else bad = true; }
      else { var M = S.b[otPick]; if (X === M || otBlock(S, M, t)) bad = true; else { otSnap(); M.pos = t; M.ch = null; otLog(S, M.id, M.name + " is moved to " + x + ", " + y + " (a sandbox move)", "end"); otMode = ""; otPick = -1; } }
    }
    else if (S.over >= 0) return;
    else if (otMode) { if (otAims(S, otMode).some(function (q) { return q[0] === x && q[1] === y; })) { otApply({ a: otMode, to: t }); otMode = ""; } else bad = true; } // a click outside the lit tiles: the banner, and the aim stays on
    else if (!B.dead && cheb(B.pos, t) === 1) otApply({ a: "walk", to: t });
    else return;
    if (bad) otBan = OT_BAN;
    sequencer();
  }
  function otGoal(id) { otGoalId = OT_CH[id] ? id : ""; otHow = false; otNew(); if (!otGoalId && $("ot-free")) $("ot-free").open = true; sequencer(); } // take a challenge, or free play
  function otField(el) { // one number in the team builder changed: clamp it, then start the fight again with it
    var at = el.dataset.at.split(","), c = otCfg[+at[0]][+at[1]], f = el.dataset.f, v, o;
    if (f === "prio") { v = (el.value.match(/-?\d{1,3}/) || ["0"])[0]; c.prio = Math.max(-999, Math.min(999, +v || 0)); el.value = c.prio; }
    else { v = el.value.replace(/\D/g, ""); c[f] = f === "gems" || f === "gold" ? Math.min(9999, +v || 0) : Math.max(1, Math.min(100, +v || 100)); el.value = c[f]; }
    if (f === "hp") { o = el.parentNode.querySelector("output"); if (o) o.textContent = c.hp + "%"; }
    $("ot-draftmsg").textContent = ""; otNew(); sequencer();
  }
  function otStart() {
    var root = $("q-turn"); if (!root) return;
    otSetup();
    // the board: one canvas under the shared camera, on the Maps renderer's picture of this small map
    otB = window.NovaPlayer.board($("ot-map"), { max: 5, pad: 0, height: function () { return Math.max(230, Math.min(470, window.innerHeight - 330)); }, onChange: otBoard,
      frame: function (p) { var a = p.tile(-0.5, OT_H - 0.5), b = p.tile(OT_W - 0.5, OT_H - 0.5), d = p.tile(-0.5, -0.5), e = p.tile(OT_W - 0.5, -0.5), sz = p.size, x0 = Math.min(a[0], d[0]) - sz * 0.6, x1 = Math.max(b[0], e[0]) + sz * 0.6, y0 = Math.min(a[1], b[1]) - sz * 1.9, y1 = Math.max(d[1], e[1]) + sz * 0.9; return [x0, y0, x1 - x0, y1 - y0]; }, // the board, with room for a sprite's head over the far row and a channel's disc under the near one
      onTap: function (hit) { if (hit && hit.tile) otTile(hit.tile[0], OT_H - 1 - hit.tile[1]); } });
    window.NovaMaps.picture(otMap()).then(function (p) { otB.set(p, OT_W, OT_H); otBoard(); });
    $("ot-map").addEventListener("pointermove", function (e) { if (otB.cam.dragging()) return; var hit = otB.pick(e), cur = hit && hit.tile ? [hit.tile[0], OT_H - 1 - hit.tile[1]] : null; // the tile under the pointer
      if ((!cur && !otCur) || (cur && otCur && cur[0] === otCur[0] && cur[1] === otCur[1])) return; otCur = cur; otXY(); otBoard(); });
    $("ot-map").addEventListener("pointerleave", function () { if (otCur) { otCur = null; otXY(); otBoard(); } });
    document.addEventListener("nova:art", otBoard); window.NovaArt.ready(otBoard); window.addEventListener("resize", otBoard); window.addEventListener("hashchange", function () { setTimeout(otBoard, 0); });
    root.addEventListener("input", function (e) { var el = e.target, o; if (el.type === "range" && el.dataset.f === "hp") { o = el.parentNode.querySelector("output"); if (o) o.textContent = el.value + "%"; } }); // the health bar's number follows the drag
    root.addEventListener("change", function (e) { var el = e.target, v;
      if (el.dataset.f) otField(el);
      else if (el.dataset.prio) { v = +((el.value.match(/-?\d{1,3}/) || ["0"])[0]) || 0; otNote = ""; otRef = ""; if (otS.over < 0 && v !== otNow(otS).nprio) { otSnap(); otNow(otS).nprio = v; otLog(otS, otWho(otS), otNow(otS).name + " sets its priority to " + v + ": it takes effect next round and stays", "end"); } sequencer(); } });
    root.addEventListener("click", function (e) {
      var sh = e.target.closest("[data-shop]"), it = e.target.closest(".sh-inv [data-item]"), b = e.target.closest("[data-sq]"), gl = e.target.closest("[data-goal]"), k, v, f, q;
      if (gl) return otGoal(gl.dataset.goal);
      var ro = e.target.closest("[data-roster]"), pn = e.target.closest("[data-pickname]"), sp = e.target.closest("[data-step]"), at, inp;
      if (ro) { at = ro.dataset.roster.split(","); otRoster = otRoster && otRoster[0] === +at[0] && otRoster[1] === +at[1] ? null : [+at[0], +at[1]]; return otSetup(); } // open or close the roster for that slot
      if (pn && otRoster) return otPick2(otRoster[0], otRoster[1], pn.dataset.pickname);
      if (sp) { inp = $("ot-setup").querySelector('input[data-f="' + sp.dataset.sf + '"][data-at="' + sp.dataset.at + '"]'); if (inp) { inp.value = Math.max(sp.dataset.sf === "prio" ? -999 : 0, (+inp.value || 0) + +sp.dataset.step); otField(inp); } return; } // a stepper beside a number
      if (sh) { k = sh.dataset.shop; v = sh.dataset.v; if (k === "buy" || k === "sell" || k === "grant" || (e.detail === 2 && (k === "fam" || k === "sel"))) otSnap();
        if (k === "close") otShop.open = false;
        else if (k === "fam") { otShop.fam = +v; otShop.sel = "shard"; otShop.qty = 1; if (e.detail === 2) otBuy(otS, "shard", 1); } // a double-click buys one, as in the visualiser
        else if (k === "stat") { otShop.stat = +v; otShop.sel = "shard"; otShop.qty = 1; }
        else if (k === "sel") { otShop.sel = v; if (e.detail === 2) otBuy(otS, v, 1); }
        else if (k === "qty") otShop.qty = Math.max(1, Math.min(25, otShop.qty + +v));
        else if (k === "next") { f = OT_FAMS[otShop.fam]; otShop.sel = "shard"; otShop.qty = f[1] - ((otNow(otS).sh[f[0] + "|" + otShop.stat] || 0) % f[1]); }
        else if (k === "buy") { otBuy(otS, otShop.sel, otShop.qty); otShop.qty = 1; }
        else if (k === "sell") otSell(otS, v === "1");
        else if (k === "grant") otBuy(otS, "grant");
        sequencer(); }
      else if (it) { q = it.dataset.item.split("|"); OT_FAMS.forEach(function (z, j) { if (z[0] === q[0]) otShop.fam = j; }); otShop.stat = +q[1]; otShop.sel = "shard"; otShop.qty = 1; sequencer(); } // an owned item selects itself
      else if (b) otAct(b.dataset.sq);
      else if (otShop.open && e.target.id === "ot-shop") { otShop.open = false; sequencer(); } // a click on the dimmed stage closes the shop
    });
    var tip = function (e) { // a tooltip over the hovered action: what it does, and on the board how far it reaches
      var b = e.target.closest ? e.target.closest("[data-tip]") : null, box = $("ot-tip"), stage = $("ot-stage"); if (!b || !box || otQuiet) return;
      var r = b.getBoundingClientRect(), s = stage.getBoundingClientRect(); box.textContent = b.dataset.tip; box.hidden = false;
      box.style.left = Math.max(6, Math.min(r.left - s.left, s.width - box.offsetWidth - 6)) + "px"; box.style.bottom = (s.bottom - r.top + 8) + "px";
      if (b.dataset.rg && !otMode && otReach !== b.dataset.rg) { otReach = b.dataset.rg; otBoard(); } };
    var untip = function (e) { var b = e.target.closest ? e.target.closest("[data-tip]") : null; if (!b || (e.relatedTarget && b.contains(e.relatedTarget))) return; $("ot-tip").hidden = true; if (otReach) { otReach = ""; otBoard(); } };
    root.addEventListener("mouseover", tip); root.addEventListener("mouseout", untip);
    root.addEventListener("focusin", tip); root.addEventListener("focusout", untip);
    root.addEventListener("contextmenu", function (e) { if (otMode && e.target.closest("#ot-stage")) { e.preventDefault(); otMode = ""; otPick = -1; otBan = ""; sequencer(); } }); // a right-click cancels an aim
    root.addEventListener("keydown", function (e) { // the official visualiser's keys: A attacks, Q and W cast, B recalls or cancels, G tributes or cancels, 1 uses the crystal, 2 places the lock, P opens the shop, E ends the turn, Ctrl+Z steps back one input, Esc cancels an aim
      if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || e.altKey) return; var k = e.key.toLowerCase();
      if (otShop.open) { if (e.key === "Escape" || k === "p") { e.preventDefault(); otShop.open = false; sequencer(); } return; } // shortcuts pause while the shop is open
      if ((e.ctrlKey || e.metaKey) && k === "z") { e.preventDefault(); return otAct("undo"); } if (e.ctrlKey || e.metaKey) return;
      var m = { a: "basic", q: "s0", w: "s1", e: "end", b: "recall", g: "bank", "1": "tp", "2": "lock", p: "shop" }[k];
      var step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], B = otNow(otS);
      if (step) { e.preventDefault(); if (!otCur) otCur = B.dead ? [6, 3] : B.pos.slice(); else otCur = [Math.max(0, Math.min(OT_W - 1, otCur[0] + step[0])), Math.max(0, Math.min(OT_H - 1, otCur[1] + step[1]))]; otXY(); otBoard(); } // the arrows move a cursor over the tiles; Enter or the space bar clicks it
      else if ((e.key === "Enter" || e.key === " ") && otCur && e.target === root) { e.preventDefault(); otTile(otCur[0], otCur[1]); }
      else if (m) { e.preventDefault(); otAct(m); } else if (e.key === "Escape" && otMode) { otMode = ""; otPick = -1; otBan = ""; sequencer(); }
    });
    document.addEventListener("click", function (e) { var a = e.target.closest && e.target.closest("[data-challenge]"); if (a) otGoal(a.dataset.challenge); }); // a link beside a claim on another tab starts its challenge
    otNew(); sequencer();
  }
  window.NovaSandbox = { start: otStart, challenge: otGoal, pick: otPick2, goal: function () { return otS.goal; }, at: function (x, y) { var t = otB && otB.at(x, OT_H - 1 - y), b = $("ot-map").getBoundingClientRect(); return t ? [b.left + t[0], b.top + t[1], t[2]] : null; }, // where a tile is on screen, and what is lit: for tests
    state: function () { var aims = otMode && otMode !== "move" ? otAims(otS, otMode) : []; return { mode: otMode, lit: aims.length, aims: aims, cur: otCur, zoom: otB ? otB.cam.zoom() : 1, round: otS.round, now: otNow(otS).name, alive: otS.b.filter(function (X) { return !X.dead; }).length }; } };
})();
