"""Ejecuta una matriz de correlaciones para horizontes rápidos y diarios."""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
for target in ("ccs", "mazar", "molino", "sopladora", "agoyan", "minas_san_francisco"):
    for horizon in (1, 3, 6, 12, 24, 48, 72):
        command = [sys.executable, str(ROOT / "05_scan_pearson_lags.py"), "--target", target, "--horizon", str(horizon), "--max-lag", "168"]
        print("RUN", " ".join(command)); subprocess.run(command, check=False)
print("Matriz creada en results/pearson_*h.csv")
