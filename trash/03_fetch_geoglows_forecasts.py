"""Guarda pronósticos CSV de GEOGLOWS para comparar tendencias y sesgo."""
from __future__ import annotations

import argparse
from datetime import date, timedelta
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent
COMIDS = {"mazar": 620967750, "molino": 620976006, "sopladora": 620976003, "minas_san_francisco": 670022995, "agoyan": 620964932, "coca_codo_sinclair": 620922213}
HYDROPOWERS = {"molino": "Amaluza", "agoyan": "Agoyán"}


def get(session, url, params):
    response = session.get(url, params=params, timeout=120)
    response.raise_for_status()
    return response.content


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--start", required=True, type=date.fromisoformat)
    parser.add_argument("--end", required=True, type=date.fromisoformat)
    parser.add_argument("--central", choices=["all", *COMIDS], default="all")
    args = parser.parse_args()
    out = ROOT / "data/raw/geoglows"; out.mkdir(parents=True, exist_ok=True)
    centrals = COMIDS if args.central == "all" else {args.central: COMIDS[args.central]}
    session = requests.Session()
    day = args.start
    while day <= args.end:
        for central, comid in centrals.items():
            try:
                content = get(session, "https://services.geoglows.org/api/hydroviewer/get-forecast-csv", {"comid": comid, "date": day.isoformat()})
                (out / f"{central}_{day}.csv").write_bytes(content)
                print("hydroviewer", central, day)
            except Exception as exc:
                print("ERROR hydroviewer", central, day, exc)
        for central, hydro in HYDROPOWERS.items():
            if central not in centrals:
                continue
            try:
                content = get(session, "https://services.geoglows.org/api/hydropowers/get-forecast-csv", {"hydropower": hydro, "date": day.isoformat()})
                (out / f"hydropower_{central}_{day}.csv").write_bytes(content)
            except Exception as exc:
                print("ERROR hydropower", central, day, exc)
        day += timedelta(days=1)


if __name__ == "__main__":
    main()
