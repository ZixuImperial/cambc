# cambc

**nova**, team BattleCats' bot for Cambridge Battlecode 2026: C++ compiled to WASM. The competition is over; `bots/nova_v919` is the final submission.

## Prerequisites

- Linux, macOS or WSL (untested on native Windows).
- Python 3.10 or newer, with the `venv` module (on Debian/Ubuntu: `python3-venv`).
- `make`.
- Internet access for `make setup` and for the first build: `cambc` downloads its own compiler toolchain (cmake, ninja, wasi-sdk) into `~/.cache/cambc`. No system C++ compiler is needed.
- A platform account only for the online commands (`cambc login`, ladder, submissions, match downloads). Local matches need none.

## Run

```
make setup    # once: installs the cambc CLI into .venv, refreshes sdk/ and maps/
make match    # nova_v919 v nova_spar_sbg on 00anvil; A=, B=, MAP= override
make view     # opens the latest replay
make ab       # A v B on every map, both seats, on the native engine (seconds); N=30 samples maps
```

`make setup` is required before the first build: the SDK checked into the repo is older than the bot. The first build of a bot takes a couple of minutes; a game takes about two.

Local settings go in `.env` at the repo root (template: `.env.example`): the `cambc` binary and the paths the lab tools use. The MCP server in `.mcp.json` runs from the same `.venv`.

## Where things are

- `bots/nova_v919/src/`: the bot. `nova_all.cpp` is the only compiled file and includes every `.cc`; a new `.cc` must be added there, after what it depends on. docs/code-map.md says which file owns what.
- `bots/nova_spar_*/`: sparring opponents. `nova_spar_aggro`, `nova_spar_sbg` and `nova_spar_fish` are the test panel.
- `GameRules.md` is the authority on the rules; also `BotAPICpp.md`, `BalanceChanges.md`. Edge cases the handbook leaves out: docs/interactions.md.
- `tools/`: tools that run on one machine (see tools/README.md). `tools/cxe/engine.py` is the native game engine: `make ab` plays every map in both seats in seconds. It runs the official engine module; four games cross-checked against `cambc run` matched exactly. `tools/lab/replay.py` reads replays.
- `imperial/` (not in this repository; a private folder if present): the part of the testing pipeline that only runs on the original cluster (HTCondor batch runs, quota and load guards, ship daemons). Nothing in the repository needs it.
- `site/`: the postmortem website (`python3 site/scripts/dev_server.py 8000`).

## Bot code rules

- WASM32 `long` is 32-bit: `1L<<40` is 0. Use `int64_t` / `1LL`.
- Never `#if` on a float define.
- Read a feature flag before doing any of its work: `FLAG_ON && helper()`.
- Use unique macro prefixes; a clash silently changes another flag.
- No map identity in bot code: no per-map tables, switches or fixed drafts.
- Any code change shifts fuel timing and so reshuffles most games; one match proves nothing. Compare a change with its base over many maps, both seats.

## Working here

- Do not commit unless asked.
- Never run `cambc login` or `cambc submit` unless asked.
