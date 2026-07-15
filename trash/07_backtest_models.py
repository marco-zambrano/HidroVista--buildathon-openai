"""Backtest temporal: persistencia, Pearson/OLS, Ridge y Random Forest."""
from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import LinearRegression, Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parent
TARGETS = {"ccs": "coca_codo_sinclair__inflow", "mazar": "mazar__inflow", "molino": "molino__inflow", "sopladora": "sopladora__inflow", "agoyan": "agoyan__inflow", "minas_san_francisco": "minas_san_francisco__inflow"}


def metrics(y, p):
    return {"mae": mean_absolute_error(y, p), "rmse": mean_squared_error(y, p) ** 0.5, "r2": r2_score(y, p), "bias": float(np.mean(p - y))}


def main():
    parser = argparse.ArgumentParser(); parser.add_argument("--target", choices=TARGETS, required=True); parser.add_argument("--horizon", type=int, default=3); parser.add_argument("--test-fraction", type=float, default=0.2)
    args = parser.parse_args()
    df = pd.read_csv(ROOT / "data/processed/feature_store_hourly.csv", index_col=0, parse_dates=True).sort_index()
    target = TARGETS[args.target]
    feature_cols = [c for c in df if c != target and ("inflow" in c or "level" in c or "rain" in c)]
    if not feature_cols: raise SystemExit("No hay features de caudal, nivel o lluvia")
    x = df[feature_cols].shift(1); y = df[target].shift(-args.horizon).rename("target")
    data = pd.concat([x, y], axis=1).dropna(); cut = int(len(data) * (1 - args.test_fraction)); train, test = data.iloc[:cut], data.iloc[cut:]
    results = []
    persistence = df[target].shift(1).reindex(test.index).fillna(train[target].iloc[-1])
    results.append({"model": "persistence", **metrics(test["target"], persistence)})
    for name, model in (("linear", LinearRegression()), ("ridge", make_pipeline(StandardScaler(), Ridge(alpha=10))), ("random_forest", RandomForestRegressor(n_estimators=250, max_depth=12, random_state=42, n_jobs=-1))):
        model.fit(train[feature_cols], train["target"]); pred = model.predict(test[feature_cols]); results.append({"model": name, **metrics(test["target"], pred)})
    out = pd.DataFrame(results).sort_values("mae"); out["target"] = args.target; out["horizon_hours"] = args.horizon; out.to_csv(ROOT / "results" / f"backtest_{args.target}_{args.horizon}h.csv", index=False); print(out.to_string(index=False))


if __name__ == "__main__":
    main()
