"""Busca correlaciones Pearson entre cada señal y el caudal futuro."""
from __future__ import annotations

import argparse
from pathlib import Path

import pandas as pd
from scipy.stats import pearsonr

ROOT = Path(__file__).resolve().parent
TARGETS = {"ccs": "coca_codo_sinclair__inflow", "mazar": "mazar__inflow", "molino": "molino__inflow", "sopladora": "sopladora__inflow", "agoyan": "agoyan__inflow", "minas_san_francisco": "minas_san_francisco__inflow"}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--target", choices=TARGETS, required=True)
    parser.add_argument("--horizon", type=int, default=3)
    parser.add_argument("--max-lag", type=int, default=168)
    args = parser.parse_args()
    df = pd.read_csv(ROOT / "data/processed/feature_store_hourly.csv", index_col=0, parse_dates=True).sort_index()
    target = TARGETS[args.target]
    if target not in df:
        raise SystemExit(f"No existe target {target}")
    records = []
    y = df[target].shift(-args.horizon)
    for column in df.columns:
        if column == target:
            continue
        for lag in range(0, args.max_lag + 1):
            pair = pd.concat([df[column].shift(lag), y], axis=1).dropna()
            if len(pair) < 30 or pair.iloc[:, 0].nunique() < 2:
                continue
            r, p = pearsonr(pair.iloc[:, 0], pair.iloc[:, 1])
            records.append({"target": args.target, "horizon_hours": args.horizon, "feature": column, "lag_hours": lag, "n": len(pair), "pearson_r": r, "abs_r": abs(r), "p_value": p})
    result = pd.DataFrame(records).sort_values("abs_r", ascending=False)
    out = ROOT / "results"; out.mkdir(exist_ok=True)
    result.to_csv(out / f"pearson_{args.target}_{args.horizon}h.csv", index=False)
    print(result.head(30).to_string(index=False))


if __name__ == "__main__":
    main()
