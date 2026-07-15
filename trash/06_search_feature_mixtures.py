"""Prueba mezclas de variables con regresión lineal regularizada y validación temporal."""
from __future__ import annotations

import argparse
from itertools import combinations
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parent
TARGETS = {"ccs": "coca_codo_sinclair__inflow", "mazar": "mazar__inflow", "molino": "molino__inflow", "sopladora": "sopladora__inflow", "agoyan": "agoyan__inflow", "minas_san_francisco": "minas_san_francisco__inflow"}


def score(y, pred):
    return {"mae": mean_absolute_error(y, pred), "rmse": mean_squared_error(y, pred) ** 0.5, "r2": r2_score(y, pred), "bias": float(np.mean(pred - y))}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--target", choices=TARGETS, required=True)
    parser.add_argument("--horizon", type=int, default=3)
    parser.add_argument("--top", type=int, default=12)
    parser.add_argument("--max-features", type=int, default=4)
    args = parser.parse_args()
    df = pd.read_csv(ROOT / "data/processed/feature_store_hourly.csv", index_col=0, parse_dates=True).sort_index()
    y = df[TARGETS[args.target]].shift(-args.horizon).rename("target")
    corr = pd.read_csv(ROOT / "results" / f"pearson_{args.target}_{args.horizon}h.csv")
    candidate_names = corr.drop_duplicates("feature").sort_values("abs_r", ascending=False).head(args.top)["feature"].tolist()
    records = []
    cut = int(len(df) * 0.8)
    train_index, test_index = df.index[:cut], df.index[cut:]
    for size in range(1, min(args.max_features, len(candidate_names)) + 1):
        for combo in combinations(candidate_names, size):
            X = df[list(combo)].copy()
            data = pd.concat([X, y], axis=1).dropna()
            train = data.loc[data.index.isin(train_index)]
            test = data.loc[data.index.isin(test_index)]
            if len(train) < 30 or len(test) < 10:
                continue
            model = make_pipeline(StandardScaler(), Ridge(alpha=10.0))
            model.fit(train[list(combo)], train["target"])
            pred = model.predict(test[list(combo)])
            records.append({"target": args.target, "horizon": args.horizon, "features": "|".join(combo), "n_features": size, "train_n": len(train), "test_n": len(test), **score(test["target"], pred)})
    result = pd.DataFrame(records).sort_values("mae")
    result.to_csv(ROOT / "results" / f"mixtures_{args.target}_{args.horizon}h.csv", index=False)
    print(result.head(20).to_string(index=False))


if __name__ == "__main__":
    main()

