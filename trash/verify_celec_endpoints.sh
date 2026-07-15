#!/usr/bin/env bash
set -uo pipefail

# Evidencia reproducible de las pruebas documentadas en information/.
# Salida: TSV con estado, cantidad y rango de cada respuesta JSON.
base='https://generacioncsr.celec.gob.ec:8443/ords/csr'
fecha='15/07/2026 00:00:00'
inicio='2026-07-15T06:00:00.000Z'
fin='2026-07-16T05:00:00.000Z'

get_json() {
  curl -ksS --retry 2 --retry-all-errors --max-time 60 --get "$1" "${@:2}"
}

printf 'tipo\tcentral\tcampo\tendpoint\thttp\tcount\tprimero\tultimo\n'

while IFS='|' read -r central modulo codigo unidades caudal cota; do
  for periodo in Dia Anios; do
    archivo=$(mktemp)
    http=$(get_json "$base/$modulo/${codigo}Ener$periodo" --data-urlencode "fecha=$fecha" -o "$archivo" -w '%{http_code}')
    if jq -e '.items | type == "array"' "$archivo" >/dev/null 2>&1; then
      jq -r --arg central "$central" --arg endpoint "${codigo}Ener${periodo}" --arg http "$http" \
        '["energia", $central, "MWh", $endpoint, $http, (.count|tostring), (.items|map(.loctimestamp)|min // ""), (.items|map(.loctimestamp)|max // "")] | @tsv' "$archivo"
    else
      printf 'energia\t%s\tMWh\t%s\t%s\tERROR\t\t\n' "$central" "${codigo}Ener${periodo}" "$http"
    fi
    rm -f "$archivo"
  done
  for campo_mrid in "unidades:$unidades" "caudal_m3_s:$caudal" "cota_msnm:$cota"; do
    campo=${campo_mrid%%:*}
    mrid=${campo_mrid#*:}
    archivo=$(mktemp)
    http=$(get_json "$base/sardomcsr/pointValues" --data-urlencode "mrid=$mrid" --data-urlencode "fechaInicio=$inicio" --data-urlencode "fechaFin=$fin" --data-urlencode "fecha=15/07/2026 01:00:00" -o "$archivo" -w '%{http_code}')
    if jq -e '.items | type == "array"' "$archivo" >/dev/null 2>&1; then
      jq -r --arg central "$central" --arg campo "$campo" --arg endpoint "pointValues?mrid=$mrid" --arg http "$http" \
        '["telemetria", $central, $campo, $endpoint, $http, (.count|tostring), (.items|map(.loctimestamp)|min // ""), (.items|map(.loctimestamp)|max // "")] | @tsv' "$archivo"
    else
      printf 'telemetria\t%s\t%s\tpointValues?mrid=%s\t%s\tERROR\t\t\n' "$central" "$campo" "$mrid" "$http"
    fi
    rm -f "$archivo"
  done
done <<'CENTRALES'
Mazar|sardommaz|maz|30503|30538|30031
Paute-Molino|sardommol|mol|44822|24811|24019
Sopladora|sardomsop|sop|90503|90537|90919
Minas San Francisco|sardommsf|msf|650503|650538|650919
Agoyán|sardomago|ago|140503|140537|140031
Manduriacu|sardomman|man|110503|110537|110031
Coca Codo Sinclair|sardomccs|ccs|100503|100037|100540
CENTRALES
