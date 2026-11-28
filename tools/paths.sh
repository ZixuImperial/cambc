# Loads the machine paths for the shell tools: NOVA_DATA, NOVA_HOME, NOVA_REPO. novapaths.py next to this file does the same for Python.
# Settings live in .env at the repo root (see .env.example); do not edit paths here.
: "${NOVA_TOOLS:?set NOVA_TOOLS to this repo's tools/ directory}"
_nv_repo=$(cd "$NOVA_TOOLS/.." && pwd)
if [ -f "$_nv_repo/.env" ]; then
  while IFS='=' read -r _nv_k _nv_v || [ -n "$_nv_k" ]; do
    case $_nv_k in
      NOVA_ROOT|NOVA_DATA|NOVA_HOME|NOVA_REPO) eval "[ -n \"\${$_nv_k:-}\" ] || $_nv_k=\$_nv_v" ;;
    esac
  done < "$_nv_repo/.env"
fi
NOVA_REPO="${NOVA_REPO:-$_nv_repo}"
NOVA_ROOT="${NOVA_ROOT:-$NOVA_REPO/.nova}"
NOVA_DATA="${NOVA_DATA:-$NOVA_ROOT/data}"
NOVA_HOME="${NOVA_HOME:-$NOVA_ROOT/home}"
export NOVA_REPO NOVA_ROOT NOVA_DATA NOVA_HOME
