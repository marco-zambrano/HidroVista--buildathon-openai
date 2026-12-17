# HidroVista (prototipo) — Tablero de hidroeléctricas de Ecuador con pronósticos de caudal

Tablero web que unifica datos públicos de las principales centrales hidroeléctricas del Ecuador —generación, caudal, unidades activas y demanda nacional— y los combina con **pronósticos de caudal** que muestran su incertidumbre en lugar de ocultarla.

Prototipo desarrollado en un **buildathon** con **React 19 + Vite + Supabase Auth**. La versión evolucionada del proyecto (Next.js, agente conversacional con IA) vive en el repositorio [Represas](https://github.com/marco-zambrano/Represas).

## Vista previa

Datos reales de CELEC y CENACE, capturados en el tablero.

![Producción en vivo por central](docs/dashboard.jpg)

| Demanda nacional por distribuidora | Pronóstico de caudal |
| --- | --- |
| ![Demanda nacional](docs/demanda.jpg) | ![Modelos y pronóstico](docs/modelos.jpg) |

![Pantalla de acceso](docs/login.jpg)

## El problema

La información pública de generación hidroeléctrica está fragmentada: una fuente da totales nacionales, otra series por central, y los datos hidrológicos y de pronóstico vienen de sistemas distintos. Responder "¿qué central está generando, con cuánto caudal y qué se espera en las próximas horas?" exige abrir varios portales.

## Qué hace

- Consulta por central y por periodo: **diario, mensual, anual e histórico**, con selector de rango de fechas.
- Muestra **energía generada, caudal, unidades activas y cota** conservando las unidades de la fuente (`MWh`, `MW`, `m³/s`).
- **Pronóstico de caudal** separado visualmente de la telemetría observada.
- Modelo de corto plazo para **Coca Codo Sinclair** basado en niveles de ríos y lluvia (INAMHI).
- Panel de **demanda nacional** (CENACE) por empresa distribuidora y mapa por provincias.
- Laboratorio de escenarios con recomendaciones de apoyo al análisis.
- Acceso protegido mediante **Supabase Auth** (registro, inicio y cierre de sesión).
- Selector de varios diseños visuales de la interfaz.

Centrales incluidas: Mazar, Paute-Molino, Sopladora, Minas San Francisco, Agoyán y Coca Codo Sinclair.

## Fuentes de datos

| Fuente | Uso |
| --- | --- |
| CELEC | Energía, caudal y unidades activas por central |
| CENACE | Demanda nacional y producción (snapshot operativo) |
| GEOGLOWS | Pronóstico de caudal por tramo de río |
| INAMHI | Niveles y lluvia para el modelo de Coca Codo Sinclair |

Cada dato conserva su origen, unidad y periodo. Los valores no publicados se mantienen como `null`, nunca como cero.

> Las predicciones son estimaciones de apoyo al análisis. No son telemetría observada ni instrucciones de operación.

## Ejecutar en local

Requisitos: Node.js 18+ y un proyecto de Supabase con Auth habilitado.

```bash
npm install
cp .env.example .env.local   # completa VITE_SUPABASE_URL y VITE_SUPABASE_PUBLISHABLE_KEY
npm run dev
```

En Supabase → *Authentication → URL Configuration* añade `http://localhost:5173` a las Redirect URLs. Usa solo la clave pública/publicable, nunca la `service_role`.

```bash
npm test         # pruebas con el test runner de Node (parsers de CELEC, fechas UTC, nulos)
npm run build    # build de producción
```

## Estructura

```
src/App.jsx      # interfaz y flujo autenticado del tablero
src/lib/         # clientes CELEC / CENACE / GEOGLOWS / INAMHI, predicciones, Supabase
api/             # funciones serverless (demanda y producción CENACE, gestor hidro)
tests/           # pruebas unitarias
information/     # documentación de endpoints y validación de predicciones
presentacion/    # problema, arquitectura, validación y guion de demo
```

## Documentación

Detalle de endpoints, unidades y metodología en [`information/INDEX.md`](information/INDEX.md) y el material de presentación en [`presentacion/`](presentacion/README.md).
