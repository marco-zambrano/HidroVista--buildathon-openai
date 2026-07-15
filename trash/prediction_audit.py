#!/usr/bin/env python3
"""Collects forecast evidence now and validates matured targets against CELEC.

Usage: python3 prediction_audit.py collect | validate
All artifacts remain under trash/audit/ and are deliberately gitignored.
"""
import csv, json, ssl, sys
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).parent / 'audit'
CTX = ssl._create_unverified_context()
CELEC = 'https://generacioncsr.celec.gob.ec:8443/ords/csr/sardomcsr/pointValues'
HYDRO = 'https://services.geoglows.org/api/hydroviewer/get-forecast-csv'
POWER = 'https://services.geoglows.org/api/hydropowers/get-forecast-csv'
MODELS = [
    ('mazar', 'hydroviewer', '620967750', '30538'),
    ('molino', 'hydropower', 'Amaluza', '24811'),
    ('sopladora', 'hydroviewer', '620976003', '90537'),
    ('minas_sf', 'hydroviewer', '670022995', '650538'),
    ('agoyan', 'hydropower', 'Agoyán', '140537'),
    ('ccs_reference', 'hydroviewer', '620922213', '100037'),
]

def get(url, params):
    with urlopen(f'{url}?{urlencode(params)}', context=CTX, timeout=90) as r:
        return r.read().decode()

def iso(dt): return dt.astimezone(timezone.utc).isoformat(timespec='seconds').replace('+00:00', 'Z')
def parse(text): return datetime.fromisoformat(text.replace('Z', '+00:00')).replace(tzinfo=timezone.utc)

def collect():
    now = datetime.now(timezone.utc)
    run = ROOT / now.strftime('%Y%m%dT%H%M%SZ'); run.mkdir(parents=True, exist_ok=True)
    manifest = {'collected_at_utc': iso(now), 'assumption': 'GEOGLOWS datetime treated as UTC; verify before scientific publication', 'models': []}
    for name, kind, key, mrid in MODELS:
        url, params = (HYDRO, {'comid': key, 'date': now.date().isoformat()}) if kind == 'hydroviewer' else (POWER, {'hydropower': key, 'date': now.date().isoformat()})
        try:
            text = get(url, params); path = run / f'{name}.csv'; path.write_text(text)
            manifest['models'].append({'name': name, 'kind': kind, 'key': key, 'mrid': mrid, 'file': path.name})
        except Exception as error:
            manifest['models'].append({'name': name, 'error': str(error)})
    # Raw CELEC observation snapshot for later forensic comparison.
    for item in manifest['models']:
        if 'mrid' not in item: continue
        day = now.astimezone(timezone(timedelta(hours=-5))).date()
        start = datetime(day.year, day.month, day.day, 6, tzinfo=timezone.utc)
        try:
            raw = get(CELEC, {'mrid': item['mrid'], 'fechaInicio': iso(start), 'fechaFin': iso(start + timedelta(hours=24)), 'fecha': day.strftime('%d/%m/%Y 01:00:00')})
            (run / f"celec_{item['mrid']}.json").write_text(raw)
        except Exception as error: item['celec_error'] = str(error)
    (run / 'manifest.json').write_text(json.dumps(manifest, indent=2, ensure_ascii=False))
    print(run)

def observed(mrid, day, cache):
    key = (mrid, day)
    if key not in cache:
        start = datetime(day.year, day.month, day.day, 6, tzinfo=timezone.utc)
        raw = json.loads(get(CELEC, {'mrid': mrid, 'fechaInicio': iso(start), 'fechaFin': iso(start + timedelta(hours=24)), 'fecha': day.strftime('%d/%m/%Y 01:00:00')}))
        cache[key] = {parse(x['loctimestamp']): float(x['valueedit']) for x in raw['items'] if x['valueedit'] is not None}
    return cache[key]

def validate():
    now = datetime.now(timezone.utc); cache, rows = {}, []
    for manifest_path in ROOT.glob('*/manifest.json'):
        manifest = json.loads(manifest_path.read_text())
        for model in manifest['models']:
            if 'file' not in model: continue
            with (manifest_path.parent / model['file']).open() as f:
                for point in csv.DictReader(f):
                    # GEOGLOWS high_res is preferred because it is hourly; flow_avg fills 3-hour rows.
                    value = point.get('high_res') or point.get('flow_avg')
                    if not value: continue
                    target = datetime.fromisoformat(point['datetime']).replace(tzinfo=timezone.utc)
                    if target > now: continue
                    actual = observed(model['mrid'], target.astimezone(timezone(timedelta(hours=-5))).date(), cache).get(target)
                    if actual is not None:
                        rows.append({'model': model['name'], 'target_utc': iso(target), 'forecast': float(value), 'actual': actual})
    grouped = defaultdict(list)
    for row in rows:
        grouped[row['model']].append(row)
    summary = []
    for model, values in grouped.items():
        errors = [row['forecast'] - row['actual'] for row in values]
        mae = sum(abs(e) for e in errors) / len(errors)
        summary.append({'model': model, 'n': len(values), 'mae_m3_s': round(mae, 3), 'bias_m3_s': round(sum(errors)/len(errors), 3)})
    out = ROOT / 'validation_latest.json'; out.write_text(json.dumps({'validated_at_utc': iso(now), 'summary': summary, 'rows': rows}, indent=2))
    print(json.dumps({'file': str(out), 'summary': summary}, ensure_ascii=False, indent=2))

if __name__ == '__main__':
    {'collect': collect, 'validate': validate}[sys.argv[1]]()
