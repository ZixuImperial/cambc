# Tools

Everything here runs on one machine. No cluster, queue or daemon is needed. Run `make setup` first.

## Native game engine: `cxe/engine.py`

Plays games natively instead of through the `cambc` runner: about a third of a second a game instead of about two minutes. It is not a re-implementation of the rules. It takes the official engine module that ships with the `cambc` visualiser and each bot's own release WebAssembly, translates both to C (`cxe/w2c.py`) with the same fuel metering, and compiles them.

```
python3 tools/cxe/engine.py play nova_v919 nova_spar_sbg 00anvil     # one game
python3 tools/cxe/engine.py ab nova_v919 nova_spar_sbg               # every map in maps/, both seats
python3 tools/cxe/engine.py ab nova_v919 nova_spar_sbg --maps 30     # a sample of 30 maps
make ab A=nova_v919 B=nova_spar_fish N=30                            # the same through make
```

- Needs `gcc` or `clang` (set `CC` / `CXX` to choose).
- The first run compiles the engine host (about half a minute) and each bot (about a minute each); after that only changed bots are rebuilt.
- Each game writes a replay (`.repl26a`, opens in the visualiser), per-turn fuel (`.fuel.tsv`) and statistics (`.json`, the fields `cambc run --statistics --json` gives).
- Output and caches go under `.nova/` in the checkout; set `NOVA_ROOT` in `.env` to move them.

Compare a change with its base over many maps and both seats; one game proves nothing.

## Replay reader: `lab/replay.py`

Turn-by-turn analysis of a replay from the native engine, `cambc run` or the platform. The first use of a replay decodes it with the engine host, so run `engine.py build` (or any game) once first.

```
python3 tools/lab/replay.py info GAME.repl26a --us A
python3 tools/lab/replay.py timeline GAME.repl26a --us A --every 100
python3 tools/lab/replay.py track GAME.repl26a --us A --champ 1
python3 tools/lab/deaths.py GAME.repl26a --us A --out deaths.tsv
```

`python3 tools/lab/replay.py` with no arguments lists every command.

## Fuel profilers: `cxe/fuelprof.py`, `lineprof.py`, `cutprof.py`, `cxeident.py`

Where a bot's fuel goes, per function and per source line, where its turns get cut, and whether two bots play byte-identical games.

```
python3 tools/cxe/fuelprof.py nova_v919 --opp nova_spar_sbg --maps 12
python3 tools/cxe/lineprof.py nova_v919 --opp nova_spar_sbg --maps 4 --local
python3 tools/cxe/cutprof.py nova_v919 --opp nova_spar_sbg --maps 4
python3 tools/cxe/cxeident.py BOT_A BOT_B --maps 20
```

`cxe/callmax.py` needs `clang`: gcc 13 crashes compiling its instrumented build.

## The ship workflow: `lab/shipcheck.py`, `shipwatch.py`, `armq.py`, `gate.py`, `inforead.py` and the rest of `lab/`

The whole testing and shipping workflow is here: the candidate queue (`armq.py`), the checks a candidate must pass (`shipcheck.py`, `gate.py`, `inforead.py`, `mergecheck.py`), the watcher that ships on a pass (`shipwatch.py`, `handsubmit.py`), the batch game runner (`condab.py`, `cqbatch.py`, `pilotd.py`), plus readers, statistics, code lookup (`card.py`, `codeindex.py`, `funcdiff.py`), bot scaffolding (`newbot.sh`, `flip.sh`) and platform fetchers. Each file's docstring says what it does.

What to expect on a new machine:

- Paths come from `.env`; nothing is hardcoded.
- The batch game runner sends games to an HTCondor pool. Without one, the workflow tools that play games through it will not get results. The native engine above plays games locally.
- Many scripts expect state the workflow keeps on disk (queues, ledgers, result folders) and stop with a missing-file error on a fresh checkout.
- A few need `numpy` (in `requirements.txt`), and the platform tools need a logged-in `cambc`.
- Housekeeping for the original machines (disk quota and load guards, watchdogs, clean-up jobs) is not in this repository.

## Map generators: `lab/gen*.py`

The random and pathological map families (`genmaps`, `genfam`, `genfuel`, `genweird`, `gencruel`), with `map26a.py` (the map file format) and `mapfeat.py` (map features). They work as a library; the postmortem site uses them that way (`site/api/genmap.py`). Their own command lines also run an engine check through a helper script that is not in this repository, so they do not produce checked map files as they stand.

## Paths

`novapaths.py` (Python) and `paths.sh` (shell) read `NOVA_ROOT`, `NOVA_DATA`, `NOVA_HOME` from `.env` at the repo root; see `.env.example`. Nothing is hardcoded.
