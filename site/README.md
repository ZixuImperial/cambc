# nova postmortem site

An interactive postmortem of nova, team BattleCats' bot for Cambridge Battlecode 2026. It is a static site: no build step and no front-end dependencies. Two small Python functions back the Maps tab.

The game, its engine, the visualiser and all artwork belong to the Cambridge Battlecode team. This is an unofficial fan site; the committee has said it is happy for postmortems to show the game and its art.

## Run locally

From the repo root:

```sh
python3 site/scripts/dev_server.py 8000
```

Open <http://localhost:8000>. The server also runs the two functions: `/api/genmap` makes a fresh map for **New map**, and `/api/draft` returns nova's pick order for a map. A plain static server (`python3 -m http.server`) works too; the Maps tab then falls back to the pre-built maps and shows no pick order.

Address options, useful when testing the map: `?nogl` draws the map on a plain canvas, `?gl` forces WebGL even on a software renderer. Put them before the `#tab`.

## Deploy on Vercel

The site is the Vercel project `cambc`, linked from `site/` (the link lives in `site/.vercel/`, which is not committed). Vercel's own Git integration is switched off on purpose. There are two ways to deploy, both run from the repo root:

```sh
npx vercel login      # once
make deploy           # a preview address
make deploy PROD=1    # production
```

A push to `main` that changes anything under `site/` also deploys to production, through `.github/workflows/deploy-site.yml`. So once that workflow is active, whatever is committed under `site/` goes live.

`api/genmap.py` and `api/draft.py` deploy as Python functions (see `vercel.json`).

`site/.vercelignore` keeps the build scripts, this README, `site/.ref/` and the raw data dumps (`data/*_raw.json`, `data/elo_uk_derived_daily.json`) out of the deployment. If a page starts reading one of those files, take it off that list.

## Tabs

| Tab (address) | What it is | Main files |
| --- | --- | --- |
| Overview (`#overview`) | Who we are, the run in four lines, thanks and credits | `index.html` |
| How it works (`#basics`) | The rules for a newcomer, with links to the official handbook | `index.html` |
| Games (`#games`) | Twelve of our finals games replayed, three per series, with what decided each | `js/games.js`, `js/player.js`, `data/games.json`, `data/games/` |
| Results (`#results`) | The six events, the finals video, the brackets, the ladder, and the rating and rank over time | `js/app.js`, `js/elo.js`, `data/results.json`, `data/elo.json`, `data/versions.json` |
| Strategy (`#strategy`) | How nova plays, in game order, with the interactive decision walkthrough | `js/think.js`, `js/player.js`, `data/think/` |
| Tricks & code (`#tricks`) | Double turns, rule tricks, the 1,024 bytes of draft memory, fuel; the "Try it" boxes animate the measured rules | `js/rules.js` |
| Maps (`#maps`) | Map explorer: our map families and the official maps, walk field, pick order | `js/maps.js`, `js/gl.js`, `data/index.json`, `data/maps/`, `data/pool/` |
| Sandbox (`#sandbox`) | A slice of the real rules, laid out like the official visualiser. Challenges (a set-up fight, an enemy that takes no turns, a check; each launched from the claim it proves with a `data-challenge` link) and free play, where the reader drafts up to three a side and plays every champion | `js/sandbox.js` (`OT_CH` holds the challenges), `img/game/` |
| Process (`#process`) | What made it autonomous, who did what, the agent loop, from diff to live, the test and its simulator, where ideas came from, what broke, the tools | `js/process.js` |
| Lessons (`#lessons`) | How we beat the field, why we lost the final (with every finals game as one square), what went wrong, what we would change | `js/finals.js`, `data/finals_battlecats_games.json` |

`js/app.js` holds the router (the `VIEWS` list sets which addresses are tabs; any other `#id` scrolls to that element inside its tab), the theme switch, and the Results tab's event cards and brackets. `styles.css` is one file; later blocks override earlier ones.

## How the boards fit together

Every board on the site is one scene, one camera and one art module:

- **The scene** is the Maps renderer. `NovaMaps.picture(map)` in `js/maps.js` draws any map (the pool maps, a replay's map, the Sandbox's small one) and returns the picture with a `redraw(lod, view, target)` that renders it again at any zoom, as round tokens or as the game's sprites.
- **The board view** is `NovaPlayer.board(canvas, options)` in `js/player.js`. It sizes the canvas, owns the shared camera (wheel, drag, pinch, gliding zoom), keeps the scene sharp while it moves (`NovaPlayer.backdrop`), maps a tile to the screen and the pointer to a tile, and draws a champion as its token or its sprite, switching for the whole view at about 26 pixels a tile. The Games viewer, the Strategy walkthrough and the Sandbox are all built on it and only add what is theirs: events, reasoning, or the rules.
- **The art** is `window.NovaArt` in `js/player.js`: the tables for the game's sprite sheets in `img/game/`, and the functions that draw a sprite, an ability, an item or an icon as an element or on a canvas. `window.NovaFace` does the same for the champions' round faces, which are the visualiser's own icons in `img/face/`.
- **The token** is `NovaMaps.token` in `js/maps.js`: the one round icon every far view uses (a shadow, a disc, the art clipped inside, a ring, a dark edge, and a rim a small gap outside when it is hovered or chosen, as the official visualiser draws it). What it stands for only decorates it. The scene draws monsters and altars with it, gold-ringed and grey-ringed. `NovaArt.champion` draws a champion with it: its face, a ring in its team's colour, a health bar over it in that colour (`NovaArt.bar`, the one bar every board uses), a badge for carried gems, a channel's disc and a stun's stars. `NovaArt.monster` is what a board adds to a camp: from far out the rim round its token and the ring in the colour of the team that holds it, close up an outline round its sprite in the same colours, and at either distance a gold health bar over it. The board view finds what is under the pointer and gives it the rim; a new kind of icon should call `NovaMaps.token`, not draw its own disc.
- **The transport** for anything that plays through rounds is `NovaPlayer.mount`.

The Maps tab itself keeps its own interaction code and WebGL path in `js/maps.js` and `js/gl.js`; it is the reference the shared view follows. A new board should start from `NovaPlayer.board`, not from a copy of one of the others.

**Depth behind folds.** On the long tabs a block shows its lead and keeps its detail in `<details class="fold more"><summary>What is inside</summary> ... </details>`. Name the fold for its contents, keep charts and Try-it widgets outside it, and never put a block's only statement of a result inside one. `js/app.js` opens a fold when a link points into it and adds an "Open all detail" control to the tab's navigation.

`index.html` loads every script with `?v=<number>`. Change the number when a script or the stylesheet changes, so browsers fetch the new copy.

We keep a change log of the site, newest first, in `docs/site-changelog.md`. It is a private working note and is not in the repository: if you have it, read it before editing a section and add to it after.

## Data files and how to rebuild them

All of these are plain JSON under `data/`, fetched when a tab needs them.

- **`index.json`, `maps/*.json`, `pool/*.json`**: the map families (six sample maps each) and the official maps. Rebuild with a freshly pulled official map folder, never the repo's `maps/` folder:

  ```sh
  cambc init --yes /tmp/official
  python3 -I site/scripts/build_maps.py --pool /tmp/official/maps --n 6
  ```

  Then put the draft's reasons back into the official maps' files, because `build_maps.py` writes them afresh:

  ```sh
  python3 -I site/scripts/build_why.py --workspace /tmp/official
  ```

  `build_why.py` adds `why` to each `pool/*.json` and to each example in `maps/*.json` (so run it after `build_maps.py`, which writes both afresh): for every pick on that map, how it got its seat (best lineup by value, a swap rule and the stat it fired on, or Prism's carry plan), and each champion's value with what the map added to it. It asks the bot itself: it builds a copy of `bots/nova_v919` whose draft prints its reasons, plays it once on every official map with the native engine, and stops if the copy's picks differ from the real bot's on any map. It also records the best lineup by value before any rule, who a rule unseated, and every swap rule with that map's number beside its band. The Maps tab lists all nine drafted champions in position under the pick order; choosing one marks the numbers that give it its value and its seat. It needs no server for an official map's picks. The saved examples of our own families (`maps/*.json`) carry the same record, written by the same script. A map generated on the spot gets it from the draft function, which plays `api/_bot/nova_why.zip` (`build_why.py --zip` makes it; rebuild it whenever `_bot/nova.zip` is rebuilt): one game gives the picks and the record. That copy only appends to a list while it drafts and prints as the turn ends, and `build_why.py` checks its picks against the real bot's on every official map and every saved example.

  Each run draws new random maps, so the samples change every time.

- **`js/player.js`**: the one replay transport (play, pause, step a round, jump, scrub, speed, keyboard). The Games viewer and the Strategy walkthrough both mount it and add their own timeline marks and jump buttons through its hooks; a new replay view should do the same rather than build its own controls.
- **`think/*.json`** (`prism`, `win`, `loss`; `marshland`, `tears`, `rift`, `spin`, `blocks`): the Strategy tab's decision walkthrough (`js/think.js`). Three are local games against a sparring bot and five are our real finals losses (downloaded with `cambc matches download`; pass `flip` to the build script when we played as team B), each decoded turn by turn: positions, health, gems and every action. The page re-runs a simplified copy of the bot's camp score and fight rules on that real state. To rebuild one, read the replay once with `tools/lab/replay.py` (which caches a decoded copy), then:

  ```
  python3 -I site/scripts/build_think.py DECODED.json.gz MAP_NAME OUT_NAME "Team A" "Team B" "Title"
  ```
- **`games.json`, `games/<match id>.json`, `games/maps/*.json`**: the game viewer. Built from the platform's match summaries, which hold every event and the running totals but no per-round positions. Positions come from the replay: `build_tracks.py` downloads each game's replay, decodes it with `tools/lab/replay.py` on the native engine, and adds `track` to each game file: every champion's tile, health, channel and stun (one row each time something changed), every camp's health, every attack with what it took, every capture, and each camp group's reward, deaths and returns. The file's own docstring has the layout. Run it after `build_games.py`; a game without `track` still plays, with champions shown where their last event was.

  ```sh
  python3 -I site/scripts/build_tracks.py
  ```

  ```sh
  python3 -I site/scripts/build_games.py MATCH_ID=Best MATCH_ID=Closest MATCH_ID=Worst ...
  ```

  The text after `=` is the label on the game's card. `finals_battlecats_games.json` lists all 84 of our finals games (ids, maps, scores, drafts). The Lessons tab's finals grid reads it directly, so it is deployed; the script also reads it to group games by series, and cuts any map that is not in `data/pool` out of the game's replay. Needs the `cambc` CLI, logged in (`CAMBC_BIN`, or the repo's `.venv/bin/cambc`).

- **`results.json`**: the six events (`tournaments`), the 16 finalists, our ladder line (`us`), and `brackets`. A bracket is `{ "title", "note", "tree", "placings" }`; `tree` has `cols` (round names), `labels`, and `matches`, each `{ "n", "col", "y", "from", "a", "sa", "b", "sb", "score", "winner" }` or a folded stand-in `{ "n", "col", "y", "more", "sub" }`. `col` and `y` place the card; `from` lists the matches that feed it and draws the connector lines.

- **`elo.json`**: `points` (`[time, rating, world rank]`, from the competition site's team history), `uk` (`[time, UK rank]`, worked out once a day, approximate), `marks` (the numbered turning points) and `events` (when each tournament was seeded).

- **`versions.json`**: the upload time of every version, from `cambc submissions list`.

## The functions

- **`api/genmap.py`**: makes one map from a family, on request. It runs the generator modules copied into `api/_gen/`; after changing a generator in `tools/lab`, run `python3 site/scripts/sync_gen.py` (it also copies `tools/novapaths.py`, which the generators import).
- **`api/draft.py`**: plays one real game of the compiled bot against itself on a map (about 1.6 seconds) and returns the picks. Pick orders are not stored; the page keeps each answer in the browser.
  - `api/_bot/nova.zip` is the compiled bot. Rebuild it with `python3 site/scripts/build_bot.py` after changing the bot.
    Both bundle scripts (`build_bot.py`, and `build_why.py --zip` for `nova_why.zip`) take the compiler's `build.log` out of the bundle and remove the `compile.log` it leaves beside it: the logs name the building machine's paths, and the runner reads only `manifest.json` and `bot.wasm`.
  - `api/_official/` holds the official map files it drafts on. Refresh it by copying `maps/*.map26a` from a fresh `cambc init` workspace.
  - The `cambc` runner is not in the repo. The function uses `CAMBC_BIN`, then the repo's `.venv/bin/cambc` (made by `make setup`), then any `cambc` on the path, and otherwise downloads the official package from PyPI into `/tmp` once per server instance (about 30 seconds the first time).

## Map drawing on different machines

`js/gl.js` draws the map with WebGL; `js/maps.js` holds a plain-canvas fallback for browsers without a real graphics card. The WebGL path starts at the screen's pixel density (up to 3x; 1.5x on a machine that reports little memory or few cores), lowers its resolution when frames run slow, raises it again when they run fast, and only switches the grass animation off if it is still slow at the lowest step.

## Artwork and sources

`img/` holds champion art, camp icons, tiles and sprites from Cambridge Battlecode. `img/game/` holds four of the official visualiser's own sprite sheets, unchanged, as the `cambc` tool caches them (`~/.cache/cambc/assets/<hash>/visualiser/assets/`): `characters.png` (champions, monsters, the altar), `abilities.png`, `items.png` and `ui.png`. The boards cut their sprites and icons from them; the cell tables are in `NovaArt` in `js/player.js`. `img/face/` holds the visualiser's champion icons, one 128-pixel square each, cut from its `champion-icons-atlas` and `heart-of-ruin-icon`: every round champion face on the site, with one each for Cassi and Issac. They belong to the organisers. The committee has said postmortems may include the game and its art, so the site shows them as they are. Game numbers come from the official handbook (finals patch, engine 3.0.0). Tournament, bracket and rating data were read from the competition site; sponsor names and organiser credits are as the site lists them.
