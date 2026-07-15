# Repository Guidelines

## Project Structure & Module Organization

This is a Vite + React single-page application for authenticated hydroelectric monitoring and forecasts.

- `src/App.jsx` contains the UI and authenticated dashboard flow.
- `src/lib/` contains API clients and domain logic: CELEC telemetry, GEOGLOWS/INAMHI forecasts, and Supabase setup.
- `src/styles.css` is the global visual system.
- `tests/` holds Node test-runner suites, currently `celec.test.js`.
- `information/` is the product and endpoint reference. Read it before changing units, formulas, source mappings, or forecast claims.
- `trash/` contains research/audit utilities; it is not application code.

## Build, Test, and Development Commands

- `npm run dev` starts Vite for local development.
- `npm run build` creates the production build in `dist/`.
- `npm test` runs the Node built-in test runner (`node --test`).

Run `npm test` and `npm run build` before handing off a change. Do not commit `dist/`, `node_modules/`, local `.env` files, or downloaded research artifacts.

## Coding Style & Naming Conventions

Use ES modules, React function components, and two-space indentation. Keep UI components in `App.jsx` until they become reusable; put data fetching, parsing, and calculations in `src/lib/`.

Use camelCase for functions and variables (`loadGeoglowsForecast`), PascalCase for React components (`PredictionPanel`), and descriptive lowercase filenames (`predictions.js`). Preserve source units in names and UI: `m³/s`, `MWh`, and `MW` are not interchangeable.

## Testing Guidelines

Write focused tests for parsers, API query parameters, date/UTC boundaries, null handling, and published forecast equations. Name test files `*.test.js` and describe observable behavior in Spanish or English. Mock `globalThis.fetch`; tests must not call public endpoints.

## Commit & Pull Request Guidelines

Follow the existing concise conventional style: `feat: add hydroelectric flow forecasts`, `fix: handle null readings`, or `docs: clarify CELEC units`. Keep commits scoped.

Pull requests should explain the user-visible change, list validation commands run, identify affected data sources, and include screenshots for dashboard/UI updates. Explicitly document any prediction limitation or uncertainty; never present a forecast as observed telemetry.

## Security & Configuration

Keep Supabase values in `.env.local` using the public/publishable key only. Never add service-role keys, API secrets, or credentials to frontend code or Git.
