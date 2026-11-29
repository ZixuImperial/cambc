# nova: BattleCats' Cambridge Battlecode 2026 bot

nova is the bot team BattleCats entered in Cambridge Battlecode 2026, a contest where bots play a MOBA-style game against each other. This repository holds the final bot, the opponents it was tested against, the testing tools, and an interactive postmortem of the whole run.

| | |
| --- | --- |
| UK qualifiers | Won |
| Finals | Joint 5th-6th of 16 |
| World ladder | 4th of 831 |
| UK ladder | 1st of 195 |

## The postmortem

**Read it online: <https://battlecats-cambc.vercel.app>**

It is a small website you can click through: how the game works, twelve of our finals games replayed, the tournament brackets and our rating over the season, how nova decides and the rule tricks under it, the maps we tested on, a sandbox that plays a duel on the real rules, how each of the 919 versions was judged, and what we learned.

Two earlier write-ups, generated during the competition, are kept as they were: [POSTMORTEM.md](POSTMORTEM.md) and [STRATEGY.md](STRATEGY.md).

## Run the bot

You need Python 3.10 or newer and `make`, on Linux, macOS or WSL. From a fresh clone:

```sh
make setup    # once: installs the cambc tool into .venv and refreshes sdk/ and maps/
make match    # nova_v919 v nova_spar_sbg on the map 00anvil
make view     # opens that game's replay in the visualiser
```

`make setup` is required. The SDK checked into this repository is older than the bot, and the bot does not build against it until the setup step refreshes it. The first build downloads its own compiler and takes a couple of minutes.

To pick other bots or maps:

```sh
make match A=nova_v919 B=nova_spar_fish MAP=00lanes
```

Any folder in `bots/` and any file in `maps/` works. To change the bot, edit `bots/nova_v919/src/` and run `make match` again.

## Test one bot against another, fast

`make match` plays a single game through the official tool and takes about two minutes. To compare two bots properly you want many games:

```sh
make ab A=nova_v919 B=nova_spar_sbg
```

This plays A against B on every map in `maps/`, once from each side, on a native build of the game engine. It needs `make setup` and a C compiler (gcc or clang). The first run compiles the engine and both bots, which takes about two minutes; after that, 60 games take a few seconds on a 16-core machine.

To read a replay from either engine:

```sh
python3 tools/lab/replay.py info GAME.repl26a --us A
```

`timeline` and `track` in place of `info` give the game round by round and one champion's turns. More in [tools/README.md](tools/README.md).

## What is in here

| Path | What it is |
| --- | --- |
| `bots/nova_v919/` | The final bot, version 919: C++ compiled to WebAssembly |
| `bots/nova_spar_*/` | Sparring opponents the bot was tested against |
| `site/` | The interactive postmortem |
| `maps/` | The official map files |
| `sdk/`, `cmake/`, `cambc.toml` | The game's SDK and build setup |
| `tools/` | The testing tools: a fast native game engine, replay readers, fuel profilers and the map generators |
| `mcp/` | A small server that lets an AI assistant run matches and read the ladder |
| `docs/` | Notes on the bot's code and on the game's edge cases |
| `GameRules.md`, `BotAPICpp.md`, `BalanceChanges.md` | The competition's rules, API and balance changes |

Only `bots/`, `sdk/` and `maps/` are needed to run matches.

The scripts that only ran on the original cluster (HTCondor batch runs, quota guards, ship daemons) are not in this repository.

## Notes for working on the code

- [docs/code-map.md](docs/code-map.md): which source file owns which decision.
- [docs/interactions.md](docs/interactions.md): game edge cases the official handbook leaves out, as measured on the engine.
- [docs/rules-gaps.md](docs/rules-gaps.md): places where the bot's code disagrees with the rules.
- [CLAUDE.md](CLAUDE.md): short instructions for an AI assistant working in this repository.

## Links

- Official site: <https://2026a.battlecode.co.uk>
- Final ladder: <https://2026a.battlecode.co.uk/game/ladder>
- UK qualifiers bracket: <https://2026a.battlecode.co.uk/game/tournaments/f160945b-afb8-49f2-8b67-eab4574e94fd>
- Finals bracket: <https://2026a.battlecode.co.uk/game/tournaments/18df17b0-5c09-4af7-80e5-5a37a2857a7a>

## Credits

The game, its engine, the SDK, the visualiser and all artwork are the work of the Cambridge Battlecode team. This repository is one team's entry and write-up, and is not affiliated with the organisers.
