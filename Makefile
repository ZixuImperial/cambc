# Fork-and-run entry points. `make setup` once, then `make match`.
# Local settings (CAMBC_BIN, the tools' paths) go in .env: see .env.example.
-include .env
CAMBC_BIN ?= .venv/bin/cambc
A ?= nova_v919
B ?= nova_spar_sbg
MAP ?= 00anvil

.PHONY: venv setup match view ab site-dev deploy

# Installs the cambc CLI (and the MCP server's library) into .venv, at the versions in requirements.txt.
venv:
	@python3 -c 'import sys; sys.exit(sys.version_info < (3, 10))' || { echo "Python 3.10 or newer is needed"; exit 1; }
	@python3 -c 'import venv, ensurepip' 2>/dev/null || { echo "Python's venv module is missing (Debian/Ubuntu: install python3-venv)"; exit 1; }
	python3 -m venv .venv
	.venv/bin/pip install --quiet -r requirements.txt

# venv, then refreshes sdk/ and maps/ to match the CLI.
# The SDK checked into the repo is older than the bot, so the bot will not build without this.
setup: venv
	$(CAMBC_BIN) init --yes .

# One local match, e.g. `make match B=nova_spar_fish MAP=00lanes`. The first build takes a couple of minutes.
match:
	$(CAMBC_BIN) run $(A) $(B) --map $(MAP) --release

# Opens the most recent replay in the visualiser.
view:
	$(CAMBC_BIN) view

# A v B on every map in maps/, both seats, on the native engine, in seconds.
# `make ab N=30` samples 30 maps. Needs gcc or clang; the first run compiles the engine and both bots (about 2 minutes).
ab:
	CAMBC_BIN=$(abspath $(CAMBC_BIN)) python3 tools/cxe/engine.py ab $(A) $(B) $(if $(N),--maps $(N),)

# The postmortem site, locally: http://localhost:8000
site-dev:
	python3 site/scripts/dev_server.py 8000

# Deploys site/ to Vercel: a preview URL, or production with `make deploy PROD=1`. Run `npx vercel login` once first.
deploy:
	cd site && npx --yes vercel@latest deploy $(if $(PROD),--prod,)
