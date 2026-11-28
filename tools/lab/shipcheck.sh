#!/bin/sh
NOVA_TOOLS="${NOVA_TOOLS:-$(cd "$(dirname "$0")/.." && pwd)}"; . "$NOVA_TOOLS/paths.sh"  # machine paths: .env at the repo root
# shipcheck.sh CAND TAG [LANE=fix] [TRIGGER=list]: the fast gate in one command, then the submit on PASS (see shipcheck.py).
# DRY=1: everything except the submit and unrsets.sh.
cd "${NOVA_REPO}" || exit 2
exec python3 -I "${NOVA_REPO}"/tools/lab/shipcheck.py "$@"
