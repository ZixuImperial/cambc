#!/usr/bin/env python3
"""Copies the generator modules the live endpoint needs from tools/lab into site/api/_gen, so the Vercel function is
self-contained (the deployment root is site/). Run from anywhere after the generators change: python3 site/scripts/sync_gen.py"""
import os
import shutil

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MODS = ["genweird", "genmaps", "genfam", "gencruel", "genfuel", "mapfeat", "map26a"]
dst = os.path.join(ROOT, "site", "api", "_gen")
os.makedirs(dst, exist_ok=True)
for m in MODS:
    shutil.copyfile(os.path.join(ROOT, "tools", "lab", m + ".py"), os.path.join(dst, m + ".py"))
shutil.copyfile(os.path.join(ROOT, "tools", "novapaths.py"), os.path.join(dst, "novapaths.py"))  # the generators import it
print("copied", len(MODS), "modules to", dst)
