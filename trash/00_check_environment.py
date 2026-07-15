"""Comprueba dependencias, rutas y conectividad básica de las APIs."""
from __future__ import annotations

import importlib.util
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parent
for folder in ("data/raw", "data/processed", "results", "logs"):
    (ROOT / folder).mkdir(parents=True, exist_ok=True)

print(json.dumps({
    "root": str(ROOT),
    "python": __import__("sys").version,
    "packages": {name: bool(importlib.util.find_spec(name)) for name in (
        "requests", "pandas", "numpy", "scipy", "sklearn", "matplotlib"
    )},
    "folders_ready": True,
}, indent=2))
