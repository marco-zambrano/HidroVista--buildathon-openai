"""Convierte JSON/CSV crudos en una tabla horaria ancha para análisis."""
from __future__ import annotations

import json
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent


def read_json_files(folder):
    frames = []
    for path in sorted(folder.glob("*.json")):
        rows = json.loads(path.read_text(encoding="utf-8"))
        if rows:
            frames.append(pd.DataFrame(rows))
    return pd.concat(frames, ignore_index=True) if frames else pd.DataFrame()


def main():
    raw = ROOT / "data/raw"; out = ROOT / "data/processed"; out.mkdir(exist_ok=True)
    frames = []
    for folder in (raw / "celec", raw / "inamhi"):
        frame = read_json_files(folder)
        if not frame.empty:
            frame["timestamp"] = pd.to_datetime(frame["timestamp"], utc=True, errors="coerce")
            frame["value"] = pd.to_numeric(frame["value"], errors="coerce")
            frames.append(frame.dropna(subset=["timestamp"]))
    if not frames:
        raise SystemExit("No hay JSON en data/raw; ejecuta los descargadores primero.")
    long = pd.concat(frames, ignore_index=True)
    long.to_csv(out / "observations_long.csv", index=False)
    long["name"] = long.apply(lambda r: r.get("central") or r.get("station"), axis=1).astype(str) + "__" + long["variable"].astype(str)
    wide = long.pivot_table(index="timestamp", columns="name", values="value", aggfunc="mean").sort_index()
    wide = wide.resample("1h").mean()
    wide.to_csv(out / "feature_store_hourly.csv")
    print(f"saved {len(long)} long rows and {wide.shape[0]} hourly rows / {wide.shape[1]} columns")


if __name__ == "__main__":
    main()
