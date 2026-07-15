"""Descarga series horarias de caudal, cota y turbinas desde CELEC.

Ejemplo:
    python 01_fetch_celec_history.py --start 2024-01-01 --end 2026-07-15
"""
from __future__ import annotations

import argparse
import json
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import requests
import urllib3

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)
ROOT = Path(__file__).resolve().parent
BASE = "https://generacioncsr.celec.gob.ec:8443/ords/csr/sardomcsr/pointValues"
CENTRALS = {
    "mazar": {"inflow": 30538, "level": 30031, "units": 30503},
    "molino": {"inflow": 24811, "level": 24019, "units": 44822},
    "sopladora": {"inflow": 90537, "level": 90919, "units": 90503},
    "minas_san_francisco": {"inflow": 650538, "level": 650919, "units": 650503},
    "coca_codo_sinclair": {"inflow": 100037, "level": 100540, "units": 100503},
    "agoyan": {"inflow": 140537, "level": 140031, "units": None},
}


def one_day(session: requests.Session, mrid: int, day: date) -> list[dict]:
    start = datetime(day.year, day.month, day.day, tzinfo=timezone.utc)
    end = start + timedelta(days=1) - timedelta(milliseconds=1)
    params = {
        "mrid": mrid,
        "fechaInicio": start.strftime("%Y-%m-%dT%H:%M:%S.000Z"),
        "fechaFin": end.strftime("%Y-%m-%dT%H:%M:%S.000Z"),
        "fecha": day.strftime("%d/%m/%Y 01:00:00"),
    }
    response = session.get(BASE, params=params, timeout=60, verify=False)
    response.raise_for_status()
    payload = response.json()
    return payload.get("items", payload if isinstance(payload, list) else [])


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--start", required=True, type=date.fromisoformat)
    parser.add_argument("--end", required=True, type=date.fromisoformat)
    parser.add_argument("--central", choices=["all", *CENTRALS], default="all")
    parser.add_argument("--sleep", type=float, default=0.15)
    args = parser.parse_args()
    centrals = CENTRALS if args.central == "all" else {args.central: CENTRALS[args.central]}
    out = ROOT / "data/raw/celec"
    out.mkdir(parents=True, exist_ok=True)
    session = requests.Session()
    for central, variables in centrals.items():
        for variable, mrid in variables.items():
            if mrid is None:
                continue
            rows = []
            day = args.start
            while day <= args.end:
                try:
                    for item in one_day(session, mrid, day):
                        rows.append({
                            "timestamp": item.get("loctimestamp"),
                            "value": item.get("valueedit"),
                            "central": central,
                            "variable": variable,
                            "mrid": mrid,
                            "source": "CELEC",
                        })
                    print(central, variable, day, len(rows))
                except Exception as exc:
                    print(f"ERROR {central} {variable} {day}: {exc}")
                day += timedelta(days=1)
                time.sleep(args.sleep)
            (out / f"{central}_{variable}.json").write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    main()
