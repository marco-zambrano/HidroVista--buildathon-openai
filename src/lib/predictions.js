const GEOGLOWS_HYDRO = 'https://services.geoglows.org/api/hydroviewer/get-forecast-csv'
const GEOGLOWS_POWER = 'https://services.geoglows.org/api/hydropowers/get-forecast-csv'
const INAMHI = 'https://inamhi.gob.ec/api_visor/station_data_automaticas'

export const forecastSources = {
  maz: { kind: 'hydroviewer', key: '620967750', label: 'GEOGLOWS · COMID 620967750' },
  mol: { kind: 'hydropower', key: 'Amaluza', label: 'GEOGLOWS · Amaluza' },
  sop: { kind: 'hydroviewer', key: '620976003', label: 'GEOGLOWS · COMID 620976003' },
  msf: { kind: 'hydroviewer', key: '670022995', label: 'GEOGLOWS · COMID 670022995' },
  ago: { kind: 'hydropower', key: 'Agoyán', label: 'GEOGLOWS · Agoyán' },
  ccs: { kind: 'hydroviewer', key: '620922213', label: 'GEOGLOWS · COMID 620922213' },
}

function csvRows(text) {
  return text.trim().split(/\r?\n/).map((line) => line.match(/(?:[^,"]+|"(?:[^"]|"")*")+/g)?.map((value) => value.replace(/^"|"$/g, '').replace(/""/g, '')) || [])
}

export function parseGeoglowsCsv(text) {
  const [headers = [], ...rows] = csvRows(text)
  const columns = Object.fromEntries(headers.map((header, index) => [header.trim().toLowerCase(), index]))
  const time = columns.datetime ?? columns.date
  const highRes = columns.high_res
  const average = columns.flow_avg
  if (time === undefined || (highRes === undefined && average === undefined)) throw new Error('Formato de pronóstico GEOGLOWS no reconocido')
  return rows.flatMap((row) => {
    const value = Number(row[highRes] || row[average])
    if (!row[time] || !Number.isFinite(value)) return []
    const rawTime = row[time].trim()
    const at = /(?:Z|[+-]\d\d:\d\d)$/.test(rawTime) ? rawTime : `${rawTime.replace(' ', 'T')}Z`
    return [{ at, value }]
  })
}

export function parseGeoglowsScenarios(text) {
  const [headers = [], ...rows] = csvRows(text)
  const columns = Object.fromEntries(headers.map((header, index) => [header.trim().toLowerCase(), index]))
  const time = columns.datetime ?? columns.date
  if (time === undefined) throw new Error('Formato de pronóstico GEOGLOWS no reconocido')
  const point = (row, column) => {
    const value = Number(row[columns[column]])
    if (!row[time] || columns[column] === undefined || !Number.isFinite(value)) return null
    const rawTime = row[time].trim()
    return { at: /(?:Z|[+-]\d\d:\d\d)$/.test(rawTime) ? rawTime : `${rawTime.replace(' ', 'T')}Z`, value }
  }
  const scenarios = { p10: [], p25: [], p50: [], p75: [], p90: [] }
  rows.forEach((row) => {
    const median = point(row, 'high_res') || point(row, 'flow_avg')
    const entries = { p10: point(row, 'flow_min'), p25: point(row, 'flow_25'), p50: median, p75: point(row, 'flow_75'), p90: point(row, 'flow_max') }
    Object.entries(entries).forEach(([key, value]) => { if (value) scenarios[key].push(value) })
  })
  if (!scenarios.p50.length) throw new Error('GEOGLOWS no publicó una trayectoria central')
  return scenarios
}

export async function loadGeoglowsForecast(plantId, date, signal) {
  const source = forecastSources[plantId]
  if (!source) return { source: null, points: [], reason: 'No hay un modelo GEOGLOWS documentado para esta central.' }
  const url = new URL(source.kind === 'hydropower' ? GEOGLOWS_POWER : GEOGLOWS_HYDRO)
  url.searchParams.set(source.kind === 'hydropower' ? 'hydropower' : 'comid', source.key)
  url.searchParams.set('date', date)
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`GEOGLOWS respondió ${response.status}`)
  const scenarios = parseGeoglowsScenarios(await response.text())
  return { source: source.label, points: scenarios.p50, scenarios, reason: null }
}

function utcHour(value) {
  const date = new Date(value)
  date.setUTCMinutes(0, 0, 0)
  return date.toISOString()
}

function indexedSeries(payload, code) {
  const series = payload.series?.find((item) => item.code === code) || payload.series?.[0]
  return new Map((series?.data || []).filter((item) => item.value !== null && item.value !== undefined).map((item) => [utcHour(item.date), Number(item.value)]))
}

async function inamhi(path, body, signal) {
  const response = await fetch(`${INAMHI}/${path}`, { method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  if (!response.ok) throw new Error(`INAMHI respondió ${response.status}`)
  return response.json()
}

export function calculateCcsThreeHour({ quijos, salado, sierrazul, papallacta, campoAlegre, issuedAt }) {
  const issued = new Date(issuedAt)
  const at = (hours) => new Date(issued.getTime() - hours * 3600000).toISOString()
  const values = [quijos.get(at(0)), salado.get(at(0)), sierrazul.get(at(9)), papallacta.get(at(6)), campoAlegre.get(at(6))]
  if (values.some((value) => !Number.isFinite(value))) return null
  const [h0719, h0728, m1124, m5247, m5124] = values
  return 219.53 * h0719 + 115.85 * h0728 - 7.86 * m1124 + 42.8 * m5247 + 0.5 * m5124 - 47.79
}

export async function loadCcsEquationForecast(signal) {
  const until = new Date()
  const from = new Date(until.getTime() - 48 * 3600000).toISOString().slice(0, 10)
  const to = until.toISOString().slice(0, 10)
  const [quijos, salado, sierrazul, papallacta, campoAlegre] = await Promise.all([
    inamhi('get_data_hour/', { id_estacion: 62023, table_names: ['014100101h', '014100201h', '014100401h', '014101601h'] }, signal),
    inamhi('get_data_hour/', { id_estacion: 65012, table_names: ['014100101h', '014100201h', '014100401h'] }, signal),
    inamhi('get_precipitation/', { id_estacion: 63781, fecha_desde: from, fecha_hasta: to }, signal),
    inamhi('get_precipitation/', { id_estacion: 66270, fecha_desde: from, fecha_hasta: to }, signal),
    inamhi('get_precipitation/', { id_estacion: 63821, fecha_desde: from, fecha_hasta: to }, signal),
  ])
  const inputs = { quijos: indexedSeries(quijos, '014100401h'), salado: indexedSeries(salado, '014100401h'), sierrazul: indexedSeries(sierrazul), papallacta: indexedSeries(papallacta), campoAlegre: indexedSeries(campoAlegre) }
  const candidateHours = [...inputs.quijos.keys()].sort().reverse()
  const issuedAt = candidateHours.find((hour) => calculateCcsThreeHour({ ...inputs, issuedAt: hour }) !== null)
  if (!issuedAt) return null
  const value = calculateCcsThreeHour({ ...inputs, issuedAt })
  return { issuedAt, targetAt: new Date(new Date(issuedAt).getTime() + 3 * 3600000).toISOString(), value }
}
