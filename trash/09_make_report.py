"""Resume los experimentos en CSV y Markdown sin interpretar causalidad."""
from __future__ import annotations

from pathlib import Path
import pandas as pd

ROOT = Path(__file__).resolve().parent


def main():
    result_dir = ROOT / "results"
    lines = ["# Reporte de experimentos de predicción de caudales", "", "Generado automáticamente. Los rankings son descriptivos y deben revisarse con validación hidrológica.", ""]
    for path in sorted(result_dir.glob("pearson_*.csv")):
        df = pd.read_csv(path)
        if df.empty: continue
        lines += [f"## {path.stem}", "", df.head(10).to_markdown(index=False), ""]
    for path in sorted(result_dir.glob("backtest_*.csv")):
        df = pd.read_csv(path)
        if df.empty: continue
        lines += [f"## {path.stem}", "", df.to_markdown(index=False), ""]
    (result_dir / "REPORT.md").write_text("\n".join(lines), encoding="utf-8")
    print(result_dir / "REPORT.md")


if __name__ == "__main__":
    main()
