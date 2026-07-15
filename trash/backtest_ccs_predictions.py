#!/usr/bin/env python3
"""Backtest independiente de la ecuación CCS de inu/PREDICTIONS.md.

Toma sólo datos observados hasta t y contrasta la predicción t+3 h contra el
caudal CELEC (mrid 100037) disponible posteriormente. No reentrena el modelo.
"""
import csv
import json
import math
import ssl
import sys
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode
from urllib.request import Request, urlopen

CTX = ssl._create_unverified_context()
INAMHI = 'https://inamhi.gob.ec/api_visor/station_data_automaticas'
CELEC = 'https://generacioncsr.celec.gob.ec:8443/ords/csr/sardomcsr/pointValues'


def request_json(url, payload=None):
    headers = {'Content-Type': 'application/json'} if payload else {}
    data = json.dumps(payload).encode() if payload else None
    req = Request(url, data=data, headers=headers, method='POST' if payload else 'GET')
    with urlopen(req, context=CTX, timeout=90) as response:
        return json.load(response)


def station_level(station_id, table_names):
    data = request_json(f'{INAMHI}/get_data_hour/', {
        'id_estacion': station_id, 'table_names': table_names,
    })
    series = next(item for item in data['series'] if item['code'] == '014100401h')
    return {parse(item['date']): float(item['value']) for item in series['data'] if item['value'] is not None}


def precipitation(station_id):
    data = request_json(f'{INAMHI}/get_precipitation/', {
        'id_estacion': station_id, 'fecha_desde': '2026-07-05', 'fecha_hasta': '2026-07-15',
    })
    series = next(item for item in data['series'] if item['code'].endswith('h'))
    return {parse(item['date']): float(item['value']) for item in series['data'] if item['value'] is not None}


def parse(value):
    return datetime.fromisoformat(value.replace('Z', '+00:00')).astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)


def celec_day(day):
    # El endpoint devuelve una jornada local por petición; la ventana es UTC.
    start = datetime(day.year, day.month, day.day, 6, tzinfo=timezone.utc)
    end = start + timedelta(hours=23, minutes=59, seconds=59)
    params = urlencode({
        'mrid': '100037', 'fechaInicio': start.isoformat(timespec='milliseconds').replace('+00:00', 'Z'),
        'fechaFin': end.isoformat(timespec='milliseconds').replace('+00:00', 'Z'),
        'fecha': day.strftime('%d/%m/%Y 01:00:00'),
    })
    data = request_json(f'{CELEC}?{params}')
    return {parse(item['loctimestamp']): float(item['valueedit']) for item in data['items'] if item['valueedit'] is not None}


def metrics(rows, field):
    errors = [row[field] - row['actual'] for row in rows]
    mae = sum(abs(x) for x in errors) / len(errors)
    rmse = math.sqrt(sum(x * x for x in errors) / len(errors))
    bias = sum(errors) / len(errors)
    x = [row[field] for row in rows]
    y = [row['actual'] for row in rows]
    mx, my = sum(x) / len(x), sum(y) / len(y)
    denom = math.sqrt(sum((a - mx) ** 2 for a in x) * sum((b - my) ** 2 for b in y))
    r = sum((a - mx) * (b - my) for a, b in zip(x, y)) / denom if denom else float('nan')
    return {'n': len(rows), 'mae_m3_s': mae, 'rmse_m3_s': rmse, 'bias_m3_s': bias, 'pearson_r': r}


def main():
    quijos = station_level(62023, ['014100101h', '014100201h', '014100401h', '014101601h'])
    salado = station_level(65012, ['014100101h', '014100201h', '014100401h'])
    sierrazul, papallacta, campo_alegre = (precipitation(x) for x in (63781, 66270, 63821))
    actual = {}
    for offset in range(5, 15):
        day = datetime(2026, 7, offset, tzinfo=timezone.utc)
        actual.update(celec_day(day))

    rows = []
    for t, h_quijos in quijos.items():
        target = t + timedelta(hours=3)
        required = [t, t - timedelta(hours=9), t - timedelta(hours=6), target, t]
        if not all(key in source for key, source in [
            (t, salado), (t - timedelta(hours=9), sierrazul),
            (t - timedelta(hours=6), papallacta), (t - timedelta(hours=6), campo_alegre),
            (target, actual), (t, actual),
        ]):
            continue
        prediction = (219.53 * h_quijos + 115.85 * salado[t]
                      - 7.86 * sierrazul[t - timedelta(hours=9)]
                      + 42.80 * papallacta[t - timedelta(hours=6)]
                      + 0.50 * campo_alegre[t - timedelta(hours=6)] - 47.79)
        rows.append({
            'issued_at_utc': t.isoformat().replace('+00:00', 'Z'),
            'target_at_utc': target.isoformat().replace('+00:00', 'Z'),
            'prediction': prediction, 'actual': actual[target], 'persistence': actual[t],
            'abs_error': abs(prediction - actual[target]),
        })

    writer = csv.DictWriter(sys.stdout, fieldnames=list(rows[0]))
    writer.writeheader(); writer.writerows(rows)
    print('# model_metrics=' + json.dumps(metrics(rows, 'prediction'), ensure_ascii=False), file=sys.stderr)
    print('# persistence_metrics=' + json.dumps(metrics(rows, 'persistence'), ensure_ascii=False), file=sys.stderr)


if __name__ == '__main__':
    main()
