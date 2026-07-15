const API_BASE = 'https://generacioncsr.celec.gob.ec:8443/ords/csr'

export const plants = [
  { id: 'maz', name: 'Mazar', river: 'Río Paute', color: '#46d7c4', api: 'sardommaz/maz', units: '30503', flow: '30538', level: '30031', photo: 'https://www.elamazonico.com/portal/wp-content/uploads/2026/07/6a3b00bf8bc90.r_d.939-959-4063.jpeg', photoSource: 'https://www.elamazonico.com/portal/embalse-de-mazar-alcanzo-su-cota-maxima-2-153-metros/', photoCredit: 'El Amazónico' },
  { id: 'mol', name: 'Paute-Molino', river: 'Río Paute', color: '#7da7ff', api: 'sardommol/mol', units: '44822', flow: '24811', level: '24019', photo: 'https://www.celec.gob.ec/wp-content/uploads/2026/04/WhatsApp-Image-2026-04-22-at-09.13.53-1024x566.jpeg', photoSource: 'https://www.celec.gob.ec/noticias/la-unidad-4-de-la-central-hidroelectrica-molino-volvio-a-operacion-comercial-al-completar-un-mantenimiento-mayor-tras-20-anos-de-operacion-continua/', photoCredit: 'CELEC EP' },
  { id: 'sop', name: 'Sopladora', river: 'Río Paute', color: '#a98cff', api: 'sardomsop/sop', units: '90503', flow: '90537', level: '90919', photo: 'https://www.celec.gob.ec/cocacodo/wp-content/uploads/2026/07/2.jpg', photoSource: 'https://www.celec.gob.ec/cocacodo/noticias/el-gobierno-nacional-a-traves-de-la-celec-ep-restablecio-la-operacion-de-la-central-sopladora-al-100-de-su-capacidad/', photoCredit: 'CELEC EP' },
  { id: 'msf', name: 'Minas San Francisco', river: 'Río Jubones', color: '#f8b85a', api: 'sardommsf/msf', units: '650503', flow: '650538', level: '650919', photo: 'https://www.celec.gob.ec/celecsur/wp-content/uploads/2023/01/presa-vista-aguas-abajo-celec-enerjubones.jpeg', photoSource: 'https://www.celec.gob.ec/celecsur/informacion-tecnica/central-hidroelectrica-minas-san-francisco/', photoCredit: 'CELEC EP' },
  { id: 'ago', name: 'Agoyán', river: 'Río Pastaza', color: '#f2778a', api: 'sardomago/ago', units: '140503', flow: '140537', level: '140031', photo: 'https://www.celec.gob.ec/hidroagoyan/wp-content/uploads/2023/09/36-anos-Agoyan.jpg', photoSource: 'https://www.celec.gob.ec/hidroagoyan/noticias-noticias/la-central-hidroelectrica-agoyan-cumple-36-anos-de-suministro-energetico/', photoCredit: 'CELEC EP' },
  { id: 'man', name: 'Manduriacu', river: 'Río Guayllabamba', color: '#86cf6d', api: 'sardomman/man', units: '110503', flow: '110537', level: '110031', photo: 'https://www.celec.gob.ec/hidroagoyan/wp-content/uploads/2026/01/image-3-1024x682.png', photoSource: 'https://www.celec.gob.ec/hidroagoyan/uncategorized/el-gobierno-de-el-nuevo-ecuador-recupera-los-65-mw-de-la-central-hidroelectrica-manduriacu/', photoCredit: 'CELEC EP' },
  { id: 'ccs', name: 'Coca Codo Sinclair', river: 'Río Coca', color: '#45b3e7', api: 'sardomccs/ccs', units: '100503', flow: '100037', level: '100540', photo: 'https://upload.wikimedia.org/wikipedia/commons/e/e2/COCACODO_SINCLAIR_006.jpg', photoSource: 'https://commons.wikimedia.org/wiki/File:COCACODO_SINCLAIR_006.jpg', photoCredit: 'Wikimedia Commons' },
]

export const periods = {
  day: { label: 'Día', energy: 'EnerDia', points: 'pointValues', unit: 'MWh', telemetry: 'horaria' },
  month: { label: 'Mes', energy: 'EnerMes', points: 'pointValuesMesAvg', unit: 'MWh', telemetry: 'promedio mensual' },
  year: { label: 'Año', energy: 'EnerAnio', points: 'pointValuesAnioAvg', unit: 'MWh', telemetry: 'promedio anual' },
  history: { label: 'Histórico', energy: 'EnerAnios', points: 'pointValuesAniosAvg', unit: 'MWh', telemetry: 'promedio multianual' },
}

const asApiDate = (date) => {
  const [year, month, day] = date.split('-')
  return `${day || '01'}/${month}/${year} 00:00:00`
}

function utcWindow(date) {
  const start = new Date(`${date}T06:00:00.000Z`)
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1000)
  return { start: start.toISOString(), end: end.toISOString() }
}

async function getItems(path, params, signal) {
  const url = new URL(`${API_BASE}/${path}`)
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value))
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`CELEC respondió ${response.status}`)
  const data = await response.json()
  return (data.items || []).filter(({ valueedit }) => valueedit !== null).map(({ loctimestamp, valueedit }) => ({ at: loctimestamp, value: Number(valueedit) }))
}

export async function loadOverview(period, date, signal) {
  const config = periods[period]
  const apiDate = asApiDate(date)
  const responses = await Promise.allSettled(plants.map(async (plant) => ({ ...plant, energy: await getItems(`${plant.api}${config.energy}`, { fecha: apiDate }, signal) })))
  const readings = responses.flatMap((result) => result.status === 'fulfilled' ? [result.value] : [])
  const failures = responses.filter((result) => result.status === 'rejected' && result.reason?.name !== 'AbortError').length
  return { readings, failures }
}

export async function loadPlantTelemetry(plant, period, date, signal) {
  const config = periods[period]
  const apiDate = asApiDate(date)
  const { start, end } = utcWindow(date)
  const params = period === 'day' ? { fechaInicio: start, fechaFin: end, fecha: apiDate } : { fecha: apiDate }
  const point = (mrid) => getItems(`sardomcsr/${config.points}`, { mrid, ...params }, signal)
  const [units, flow, level] = await Promise.all([point(plant.units), point(plant.flow), point(plant.level)])
  return { units, flow, level }
}

const monthDate = (date, offset) => {
  const value = new Date(`${date.slice(0, 7)}-01T12:00:00Z`)
  value.setUTCMonth(value.getUTCMonth() - offset)
  return value.toISOString().slice(0, 10)
}

const average = (series) => series.length ? series.reduce((sum, item) => sum + item.value, 0) / series.length : null

// CELEC publica energía diaria por mes y, cuando existe, telemetría promediada por mes.
// Se conserva la ausencia de caudal en vez de interpolarla.
export async function loadPlantHistory(plant, endingDate, months = 6, signal) {
  const requests = Array.from({ length: months }, async (_, index) => {
    const date = monthDate(endingDate, index)
    const fecha = asApiDate(date)
    const [energyDaily, flowDaily] = await Promise.all([
      getItems(`${plant.api}${periods.month.energy}`, { fecha }, signal),
      getItems(`sardomcsr/${periods.month.points}`, { mrid: plant.flow, fecha }, signal),
    ])
    return {
      at: date,
      energy: sumSeries(energyDaily),
      flow: average(flowDaily),
    }
  })
  const monthsData = (await Promise.all(requests)).reverse()
  return {
    energy: monthsData.filter((item) => Number.isFinite(item.energy)).map((item) => ({ at: item.at, value: item.energy })),
    flow: monthsData.filter((item) => Number.isFinite(item.flow)).map((item) => ({ at: item.at, value: item.flow })),
  }
}

export function latestValue(series = []) { return series.length ? series[series.length - 1].value : null }
export function sumSeries(series = []) { return series.reduce((total, item) => total + item.value, 0) }
