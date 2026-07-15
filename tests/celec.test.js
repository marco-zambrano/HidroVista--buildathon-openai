import assert from 'node:assert/strict'
import test from 'node:test'
import { latestValue, loadOverview, loadPlantHistory, loadPlantTelemetry, plants, sumSeries } from '../src/lib/celec.js'
import { calculateCcsThreeHour, parseGeoglowsCsv, parseGeoglowsScenarios } from '../src/lib/predictions.js'

const originalFetch = globalThis.fetch

function jsonResponse(items) {
  return { ok: true, json: async () => ({ items }) }
}

test('latestValue y sumSeries manejan series vacías y valores publicados', () => {
  const series = [{ at: '2026-07-15T06:00:00Z', value: 12.5 }, { at: '2026-07-15T07:00:00Z', value: 18 }]
  assert.equal(latestValue([]), null)
  assert.equal(sumSeries([]), 0)
  assert.equal(latestValue(series), 18)
  assert.equal(sumSeries(series), 30.5)
})

test('cada central disponible tiene fotografía real y fuente de atribución', () => {
  assert.equal(plants.length, 6)
  plants.forEach((plant) => {
    assert.match(plant.photo, /^https:\/\//)
    assert.match(plant.photoSource, /^https:\/\//)
    assert.ok(plant.photoCredit)
  })
})

test('loadOverview consulta las centrales activas y descarta lecturas nulas', { concurrency: false }, async () => {
  const requests = []
  globalThis.fetch = async (url) => {
    requests.push(new URL(url))
    return jsonResponse([
      { loctimestamp: '2026-07-15T06:00:00Z', valueedit: 85.2 },
      { loctimestamp: '2026-07-15T07:00:00Z', valueedit: null },
    ])
  }

  try {
    const result = await loadOverview('day', '2026-07-15')
    assert.equal(requests.length, plants.length)
    assert.equal(result.failures, 0)
    assert.equal(result.readings.length, plants.length)
    assert.equal(result.readings[0].energy.length, 1)
    assert.equal(result.readings[0].energy[0].value, 85.2)
    assert.equal(requests[0].pathname, '/ords/csr/sardommaz/mazEnerDia')
    assert.equal(requests[0].searchParams.get('fecha'), '15/07/2026 00:00:00')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('loadOverview conserva las centrales disponibles cuando una consulta falla', { concurrency: false }, async () => {
  let call = 0
  globalThis.fetch = async () => {
    call += 1
    if (call === 3) throw new Error('Servicio no disponible')
    return jsonResponse([{ loctimestamp: '2026-07-01T06:00:00Z', valueedit: 4 }])
  }

  try {
    const result = await loadOverview('month', '2026-07-01')
    assert.equal(result.failures, 1)
    assert.equal(result.readings.length, plants.length - 1)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('loadPlantTelemetry usa la ventana UTC de un día para caudal, cota y unidades', { concurrency: false }, async () => {
  const requests = []
  globalThis.fetch = async (url) => {
    requests.push(new URL(url))
    return jsonResponse([{ loctimestamp: '2026-07-15T06:00:00Z', valueedit: 3 }])
  }

  try {
    const result = await loadPlantTelemetry(plants[0], 'day', '2026-07-15')
    assert.equal(requests.length, 3)
    assert.equal(result.flow[0].value, 3)
    assert.equal(requests[0].pathname, '/ords/csr/sardomcsr/pointValues')
    assert.equal(requests[0].searchParams.get('fechaInicio'), '2026-07-15T06:00:00.000Z')
    assert.equal(requests[0].searchParams.get('fechaFin'), '2026-07-16T05:59:59.000Z')
    assert.equal(requests[0].searchParams.get('fecha'), '15/07/2026 00:00:00')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('loadPlantTelemetry mensual no envía una ventana horaria', { concurrency: false }, async () => {
  const requests = []
  globalThis.fetch = async (url) => {
    requests.push(new URL(url))
    return jsonResponse([])
  }

  try {
    await loadPlantTelemetry(plants[0], 'month', '2026-07-01')
    assert.equal(requests[0].pathname, '/ords/csr/sardomcsr/pointValuesMesAvg')
    assert.equal(requests[0].searchParams.get('fecha'), '01/07/2026 00:00:00')
    assert.equal(requests[0].searchParams.has('fechaInicio'), false)
    assert.equal(requests[0].searchParams.has('fechaFin'), false)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('loadPlantHistory consulta únicamente los días dentro del rango seleccionado', { concurrency: false }, async () => {
  const requests = []
  globalThis.fetch = async (url) => {
    const request = new URL(url); requests.push(request)
    return jsonResponse([{ loctimestamp: '2026-07-01T05:00:00Z', valueedit: request.pathname.includes('EnerDia') ? 10 : 4 }])
  }
  try {
    const result = await loadPlantHistory(plants[0], '2026-07-10', '2026-07-15')
    assert.equal(requests.length, 12)
    assert.equal(result.energy.length, 6)
    assert.equal(result.flow.length, 6)
    assert.equal(result.energy.at(-1).value, 10)
    assert.equal(result.flow.at(-1).value, 4)
    assert.deepEqual([...new Set(requests.map((request) => request.searchParams.get('fecha')))], [
      '10/07/2026 00:00:00', '11/07/2026 00:00:00', '12/07/2026 00:00:00',
      '13/07/2026 00:00:00', '14/07/2026 00:00:00', '15/07/2026 00:00:00',
    ])
    assert.ok(requests.some((request) => request.pathname.endsWith('/mazEnerDia')))
    assert.ok(requests.some((request) => request.pathname.endsWith('/pointValues')))
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('parseGeoglowsCsv prioriza alta resolución y trata los timestamps como UTC', () => {
  const points = parseGeoglowsCsv('datetime,flow_avg,high_res\n2026-07-15 12:00:00,20.5,21.75\n2026-07-15 13:00:00,22.5,')
  assert.deepEqual(points, [
    { at: '2026-07-15T12:00:00Z', value: 21.75 },
    { at: '2026-07-15T13:00:00Z', value: 22.5 },
  ])
})

test('parseGeoglowsScenarios conserva cuartiles y extremos publicados por GEOGLOWS', () => {
  const scenarios = parseGeoglowsScenarios('datetime,flow_max,flow_75,flow_avg,flow_25,flow_min,high_res\n2026-07-15 12:00:00,30,25,20,15,10,21')
  assert.equal(scenarios.p10[0].value, 10)
  assert.equal(scenarios.p25[0].value, 15)
  assert.equal(scenarios.p50[0].value, 21)
  assert.equal(scenarios.p75[0].value, 25)
  assert.equal(scenarios.p90[0].value, 30)
})

test('calculateCcsThreeHour aplica la ecuación publicada con los rezagos correctos', () => {
  const issuedAt = '2026-07-15T12:00:00.000Z'
  const map = (entries) => new Map(entries)
  const prediction = calculateCcsThreeHour({
    issuedAt,
    quijos: map([[issuedAt, 2]]),
    salado: map([[issuedAt, 1.5]]),
    sierrazul: map([['2026-07-15T03:00:00.000Z', 4]]),
    papallacta: map([['2026-07-15T06:00:00.000Z', 3]]),
    campoAlegre: map([['2026-07-15T06:00:00.000Z', 8]]),
  })
  assert.equal(prediction, 666.005)
})

test('calculateCcsThreeHour no fabrica una predicción si falta un insumo', () => {
  const issuedAt = '2026-07-15T12:00:00.000Z'
  const inputs = { issuedAt, quijos: new Map([[issuedAt, 2]]), salado: new Map(), sierrazul: new Map(), papallacta: new Map(), campoAlegre: new Map() }
  assert.equal(calculateCcsThreeHour(inputs), null)
})
