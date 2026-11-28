"""Machine paths for the Python tools: NOVA_DATA, NOVA_HOME, NOVA_REPO (paths.sh next to this file does the same for shell).
Settings live in .env at the repo root (see .env.example); an environment variable of the same name wins.
Defaults: NOVA_REPO is this checkout, NOVA_ROOT is NOVA_REPO/.nova, NOVA_DATA and NOVA_HOME are NOVA_ROOT/data and /home."""
import os

_REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _load():
    vals = {}
    try:
        with open(os.path.join(_REPO, ".env")) as f:
            for line in f:
                k, eq, v = line.rstrip("\n").partition("=")
                if eq and k in ("NOVA_ROOT", "NOVA_DATA", "NOVA_HOME", "NOVA_REPO"):
                    vals[k] = v
    except OSError:
        pass
    get = lambda k: os.environ.get(k) or vals.get(k)  # noqa: E731
    repo = get("NOVA_REPO") or _REPO
    root = get("NOVA_ROOT") or os.path.join(repo, ".nova")
    return repo, get("NOVA_DATA") or root + "/data", get("NOVA_HOME") or root + "/home"


NOVA_REPO, NOVA_DATA, NOVA_HOME = _load()


def maps_or_repo(path):
    """PATH when that map folder exists (the pipeline's own workspace), else this checkout's maps/."""
    return path if os.path.isdir(path) else os.path.join(NOVA_REPO, "maps")


def cambc_cache(sub=""):
    """A path inside the cambc CLI's toolchain cache: the pipeline's copy when it exists, else the CLI's own (CAMBC_CACHE or ~/.cache/cambc)."""
    own = os.path.join(NOVA_DATA, "cambc-cache")
    base = own if os.path.isdir(own) else (os.environ.get("CAMBC_CACHE") or os.path.join(os.path.expanduser("~"), ".cache", "cambc"))
    return base + sub
