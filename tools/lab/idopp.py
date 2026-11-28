#!/usr/bin/env python3
"""The fixed opponent for byte-identity and reference games: nochase2 while its folder exists, else the live bot (the owner deleted the spars on 8 Nov)."""
import os as _nvo, sys as _nvs; _nvd = _nvo.path.dirname(_nvo.path.abspath(__file__)); _nvs.path += [_nvo.path.join(_nvd, ".."), _nvd]
from novapaths import NOVA_DATA, NOVA_REPO  # machine paths: .env at the repo root
import os

REPO = NOVA_REPO


def id_opp():
    if os.path.isdir(f"{REPO}/bots/nova_spar_nochase2/src"):
        return "nova_spar_nochase2"
    try:
        return open((NOVA_DATA + "/st/bq/live.txt")).readline().split()[1]
    except (OSError, IndexError):  # a Condor node has no /data/USER: the shared bots/ folder
        return sorted(n for n in os.listdir(f"{REPO}/bots") if n.startswith("nova_"))[0]
