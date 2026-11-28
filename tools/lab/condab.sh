#!/bin/sh
NOVA_TOOLS="${NOVA_TOOLS:-$(cd "$(dirname "$0")/.." && pwd)}"; . "$NOVA_TOOLS/paths.sh"  # machine paths: .env at the repo root
# Condor fan-out of a bot A/B (abl.sh + sprt.py + heldout.sh games): see tools/lab/condab.py.
# usage: sh tools/lab/condab.sh CAND BASE NAME [all|pool|fresh|heldout|MAPLIST]
exec nice -n 10 python3 -I "${NOVA_REPO}"/tools/lab/condab.py "$@"
