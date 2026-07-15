# Laboratorio de experimentos para predicción de caudales

Esta carpeta contiene scripts independientes para construir un histórico y probar qué combinación de señales predice mejor el caudal de entrada de las centrales.

## Objetivo

Comparar, con validación temporal, combinaciones de:

- caudal histórico de CELEC;
- cota/nivel y turbinas activas de CELEC;
- niveles horarios de ríos de INAMHI;
- lluvia horaria y diaria de INAMHI;
- pronósticos de caudal de GEOGLOWS;
- lluvia WRF consultada mediante GeoServer WMS;
- rezagos (`lags`) de 1, 3, 6, 9, 12, 24, 48 y 72 horas.

## Orden sugerido

```bash
cd /home/zezenta/Desktop/Coding/OpenAI-Buildathon/codex-buildathon-openai/trash
python 00_check_environment.py
python 01_fetch_celec_history.py --start 2024-01-01 --end 2026-07-15
python 02_fetch_inamhi_history.py --start 2024-01-01 --end 2026-07-15
python 03_fetch_geoglows_forecasts.py --start 2026-01-01 --end 2026-07-15
python 04_build_feature_store.py
python 05_scan_pearson_lags.py --target ccs --horizon 3
python 05_scan_pearson_lags.py --target mazar --horizon 24
python 06_search_feature_mixtures.py --target ccs --horizon 3
python 06_search_feature_mixtures.py --target mazar --horizon 24
python 07_backtest_models.py --target ccs --horizon 3
python 07_backtest_models.py --target mazar --horizon 24
python 08_compare_horizons.py
python 09_make_report.py
```

## Dependencias

```bash
python -m pip install requests pandas numpy scipy scikit-learn matplotlib
```

Los scripts que solamente descargan JSON pueden funcionar con `requests`; los análisis necesitan las demás dependencias.

## Advertencias metodológicas

- No usar una división aleatoria (`train_test_split`) para series temporales.
- Separar entrenamiento, validación y prueba por fecha.
- No calcular correlaciones con datos futuros accidentalmente alineados.
- Reportar siempre cantidad de observaciones, porcentaje de datos faltantes y fecha de corte.
- `Pearson r` mide asociación lineal; no demuestra causalidad ni garantiza buen pronóstico.
- Las operaciones de embalse pueden romper la relación natural entre lluvia y caudal.
- La verificación SSL está desactivada únicamente porque el API de CELEC lo exige según la documentación del proyecto; no reutilizar esa configuración en servicios nuevos.

## Archivos generados

Los resultados se guardan en:

```text
trash/data/raw/
trash/data/processed/
trash/results/
trash/logs/
```

Cada CSV incluye fecha UTC, fuente, variable y fecha de descarga cuando es posible.
