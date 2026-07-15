"""Descarga niveles de río y precipitación de INAMHI según API_REFERENCE_SHEET."""
from __future__ import annotations

import argparse
import json
import time
from datetime import date, timedelta
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent
BASE = "https://inamhi.gob.ec/api_visor/station_data_automaticas"
LEVEL_STATIONS = {
    "quijos": {"id": 62023, "tables": ["014100101h", "014100201h", "014100401h", "014101601h"], "key": "014100401h"},
    "salado": {"id": 65012, "tables": ["014100101h", "014100201h", "014100401h"], "key": "014100401h"},
    "cosanga": {"id": 65008, "tables": ["014100101h", "014100201h", "014100401h"], "key": "014100401h"},
    "paute": {"id": 62179, "tables": ["014100101h", "014100201h", "014100401h"], "key": "014100401h"},
}
RAIN_STATIONS = {"sierrazul": 63781, "papallacta": 66270, "campo_alegre": 63821, "captacion_ccs": 65011, "mazar": 65005, "sopladora": 65009}


def post(session, url, payload):
    response = session.post(url, json=payload, timeout=90)
    response.raise_for_status()
    return response.json()


def fetch_levels(session, station, start, end):
    spec = LEVEL_STATIONS[station]
    payload = {"id_estacion": spec["id"], "table_names": spec["tables"], "fecha_desde": f"{start}T00:00:00-05:00", "fecha_hasta": f"{end}T23:50:00-05:00"}
    data = post(session, f"{BASE}/get_data_hour/", payload)
    rows = []
    for series in data if isinstance(data, list) else data.get("series", data.get("data", [])):
        code = series.get("nemonico", series.get("code"))
        if code != spec["key"]:
            continue
        for item in series.get("data", []):
            rows.append({"timestamp": item.get("fecha"), "value": item.get("valor"), "station": station, "variable": "river_level", "source": "INAMHI"})
    return rows


def fetch_rain(session, station, start, end):
    payload = {"id_estacion": RAIN_STATIONS[station], "fecha_desde": start, "fecha_hasta": end}
    data = post(session, f"{BASE}/get_precipitation/", payload)
    rows = []
    for series in data.get("series", []) if isinstance(data, dict) else []:
        code = series.get("code", "")
        for item in series.get("data", []):
            rows.append({"timestamp": item.get("fecha"), "value": item.get("valor"), "station": station, "variable": "rain_daily" if code.endswith("d") else "rain_hourly", "code": code, "source": "INAMHI"})
    return rows


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--start", required=True, type=date.fromisoformat)
    parser.add_argument("--end", required=True, type=date.fromisoformat)
    args = parser.parse_args()
    out = ROOT / "data/raw/inamhi"; out.mkdir(parents=True, exist_ok=True)
    session = requests.Session()
    for station in LEVEL_STATIONS:
        try:
            rows = fetch_levels(session, station, args.start.isoformat(), args.end.isoformat())
            (out / f"level_{station}.json").write_text(json.dumps(rows), encoding="utf-8")
            print("level", station, len(rows))
        except Exception as exc:
            print("ERROR level", station, exc)
        time.sleep(0.25)
    for station in RAIN_STATIONS:
        try:
            rows = fetch_rain(session, station, args.start.isoformat(), args.end.isoformat())
            (out / f"rain_{station}.json").write_text(json.dumps(rows), encoding="utf-8")
            print("rain", station, len(rows))
        except Exception as exc:
            print("ERROR rain", station, exc)
        time.sleep(0.25)


if __name__ == "__main__":
    main()
