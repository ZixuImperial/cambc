# nova postmortem site

An interactive postmortem of nova, team BattleCats' bot for Cambridge Battlecode 2026. It is a static site: no build step and no front-end dependencies. Two small Python functions back the Maps tab.

The game, its engine, the visualiser and all artwork belong to the Cambridge Battlecode team. This is an unofficial fan site.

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

`site/.vercelignore` keeps the build scripts, this README, `site/.ref/` and the raw data dumps (`data/*_raw.json`, `data/elo_uk_derived_daily.json`, `data/finals_battlecats_games.json`) out of the deployment. If a page starts reading one of those files, take it off that list.

## Tabs

| Tab (address) | What it is | Main files |
| --- | --- | --- |
| Overview (`#overview`) | Headline results, the effort in numbers, thanks and credits | `index.html` |
| How it works (`#basics`) | The rules for a newcomer, with links to the official handbook | `index.html` |
| Games (`#games`) | Twelve of our finals games replayed, three per series, with what decided each | `js/games.js`, `data/games.json`, `data/games/` |
| Results (`#results`) | The six events, the finals video, the brackets, the ladder | `js/app.js`, `data/results.json` |
| Season (`#season`) | Rating, world rank and UK rank over time with the turning points | `js/elo.js`, `data/elo.json`, `data/versions.json` |
| Maps (`#maps`) | Map explorer: our map families and the official maps, walk field, pick order | `js/maps.js`, `js/gl.js`, `data/index.json`, `data/maps/`, `data/pool/` |
| Process (`#process`) | The test simulator and the idea-to-live steps | `js/process.js` |
| Engine quirks (`#rules`) | Widgets for engine edge cases | `js/rules.js` |
| Play (`#play`) | A simplified one-champion board (experimental) | `js/game.js` |
| Lessons (`#lessons`) | What worked, what failed, where we were wrong | `index.html` |

`js/app.js` holds the router (the `VIEWS` list sets which addresses are tabs; any other `#id` scrolls to that element inside its tab), the theme switch, and the Results tab's event cards and brackets. `styles.css` is one file; later blocks override earlier ones.

`index.html` loads every script with `?v=<number>`. Change the number when a script or the stylesheet changes, so browsers fetch the new copy.

## Data files and how to rebuild them

All of these are plain JSON under `data/`, fetched when a tab needs them.

- **`index.json`, `maps/*.json`, `pool/*.json`**: the map families (six sample maps each) and the official maps. Rebuild with a freshly pulled official map folder, never the repo's `maps/` folder:

  ```sh
  cambc init --yes /tmp/official
  python3 -I site/scripts/build_maps.py --pool /tmp/official/maps --n 6
  ```

  Each run draws new random maps, so the samples change every time.

- **`games.json`, `games/<match id>.json`, `games/maps/*.json`**: the game viewer. Built from the platform's match summaries, which hold every event and the running totals but no per-round positions.

  ```sh
  python3 -I site/scripts/build_games.py MATCH_ID=Best MATCH_ID=Closest MATCH_ID=Worst ...
  ```

  The text after `=` is the label on the game's card. `finals_battlecats_games.json` lists all 84 of our finals games (ids, maps, scores); the script reads it to group games by series, and cuts any map that is not in `data/pool` out of the game's replay. Needs the `cambc` CLI, logged in (`CAMBC_BIN`, or the repo's `.venv/bin/cambc`).

- **`results.json`**: the six events (`tournaments`), the 16 finalists, our ladder line (`us`), and `brackets`. A bracket is `{ "title", "note", "tree", "placings" }`; `tree` has `cols` (round names), `labels`, and `matches`, each `{ "n", "col", "y", "from", "a", "sa", "b", "sb", "score", "winner" }` or a folded stand-in `{ "n", "col", "y", "more", "sub" }`. `col` and `y` place the card; `from` lists the matches that feed it and draws the connector lines.

- **`elo.json`**: `points` (`[time, rating, world rank]`, from the competition site's team history), `uk` (`[time, UK rank]`, worked out once a day, approximate), `marks` (the numbered turning points) and `events` (when each tournament was seeded).

- **`versions.json`**: the upload time of every version, from `cambc submissions list`.

## The functions

- **`api/genmap.py`**: makes one map from a family, on request. It runs the generator modules copied into `api/_gen/`; after changing a generator in `tools/lab`, run `python3 site/scripts/sync_gen.py` (it also copies `tools/novapaths.py`, which the generators import).
- **`api/draft.py`**: plays one real game of the compiled bot against itself on a map (about 1.6 seconds) and returns the picks. Pick orders are not stored; the page keeps each answer in the browser.
  - `api/_bot/nova.zip` is the compiled bot. Rebuild it with `python3 site/scripts/build_bot.py` after changing the bot.
  - `api/_official/` holds the official map files it drafts on. Refresh it by copying `maps/*.map26a` from a fresh `cambc init` workspace.
  - The `cambc` runner is not in the repo. The function uses `CAMBC_BIN`, then the repo's `.venv/bin/cambc` (made by `make setup`), then any `cambc` on the path, and otherwise downloads the official package from PyPI into `/tmp` once per server instance (about 30 seconds the first time).

## Map drawing on different machines

`js/gl.js` draws the map with WebGL; `js/maps.js` holds a plain-canvas fallback for browsers without a real graphics card. The WebGL path starts at the screen's pixel density (up to 3x; 1.5x on a machine that reports little memory or few cores), lowers its resolution when frames run slow, raises it again when they run fast, and only switches the grass animation off if it is still slow at the lowest step.

## Artwork and sources

`img/` holds champion art, camp icons, tiles and sprites from Cambridge Battlecode. They belong to the organisers; check with them before hosting this publicly. Game numbers come from the official handbook (finals patch, engine 3.0.0). Tournament, bracket and rating data were read from the competition site; sponsor names and organiser credits are as the site lists them.
