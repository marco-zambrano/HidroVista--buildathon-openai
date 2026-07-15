import { loadCocaCodoLive } from './cenace-production.js'

const API_BASE = 'https://generacioncsr.celec.gob.ec:8443/ords/csr'

export const plants = [
  { id: 'maz', name: 'Mazar', river: 'Río Paute', color: '#46d7c4', capacityMw: 170, turbineType: 'Francis', turbineCount: 2, api: 'sardommaz/maz', units: '30503', flow: '30538', level: '30031', photo: 'https://www.celec.gob.ec/hidroagoyan/wp-content/uploads/2026/01/image-12-1024x633.png', photoSource: 'https://www.celec.gob.ec/hidroagoyan/wp-content/uploads/2026/01/image-12-1024x633.png', photoCredit: 'CELEC EP' },
  { id: 'mol', name: 'Paute-Molino', river: 'Río Paute', color: '#7da7ff', capacityMw: 1100, turbineType: 'Pelton', turbineCount: 10, api: 'sardommol/mol', units: '44822', flow: '24811', level: '24019', photo: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQ_IriZqy_fP4p23lQTY6HGBYl1GPxisMvjaL_vyGIPkH1AonoBPh483CZM&s=10', photoSource: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQ_IriZqy_fP4p23lQTY6HGBYl1GPxisMvjaL_vyGIPkH1AonoBPh483CZM&s=10', photoCredit: 'Imagen proporcionada' },
  { id: 'sop', name: 'Sopladora', river: 'Río Paute', color: '#a98cff', capacityMw: 487, turbineType: 'Francis', turbineCount: 3, api: 'sardomsop/sop', units: '90503', flow: '90537', level: '90919', photo: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRlPcbexNYhWWLJGYZNR_i9u5s5pcnZnCTaRdtvwVR1rg&s=10', photoSource: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRlPcbexNYhWWLJGYZNR_i9u5s5pcnZnCTaRdtvwVR1rg&s=10', photoCredit: 'Imagen proporcionada' },
  { id: 'msf', name: 'Minas San Francisco', river: 'Río Jubones', color: '#f8b85a', capacityMw: 270, turbineType: 'Pelton', turbineCount: 3, api: 'sardommsf/msf', units: '650503', flow: '650538', level: '650919', photo: 'https://www.celec.gob.ec/hidroagoyan/wp-content/uploads/2021/03/MinasSF_DEsalojo.jpg', photoSource: 'https://www.celec.gob.ec/hidroagoyan/wp-content/uploads/2021/03/MinasSF_DEsalojo.jpg', photoCredit: 'CELEC EP' },
  { id: 'ago', name: 'Agoyán', river: 'Río Pastaza', color: '#f2778a', capacityMw: 156, turbineType: 'Francis', turbineCount: 2, api: 'sardomago/ago', units: '140503', flow: '140537', level: '140031', photo: 'https://www.celec.gob.ec/hidroagoyan/wp-content/uploads/2023/09/36-anos-Agoyan.jpg', photoSource: 'https://www.celec.gob.ec/hidroagoyan/noticias-noticias/la-central-hidroelectrica-agoyan-cumple-36-anos-de-suministro-energetico/', photoCredit: 'CELEC EP' },
  { id: 'ccs', name: 'Coca Codo Sinclair', river: 'Río Coca', color: '#45b3e7', capacityMw: 1500, turbineType: 'Pelton', turbineCount: 8, api: 'sardomccs/ccs', units: '100503', flow: '100037', level: '100540', photo: 'https://www.eltelegrafo.com.ec/media/k2/items/cache/f280a15290c40cef409838a83162253e_XL.jpg', photoSource: 'https://www.eltelegrafo.com.ec/media/k2/items/cache/f280a15290c40cef409838a83162253e_XL.jpg', photoCredit: 'El Telégrafo' },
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
  const responses = await Promise.allSettled(plants.map(async (plant) => {
    if (plant.id === 'ccs' && period === 'day') {
      const ccs = await loadCocaCodoLive(signal)
      return { ...plant, energy: ccs.energy, generationSource: ccs.source, generationLive: ccs.live }
    }
    return { ...plant, energy: await getItems(`${plant.api}${config.energy}`, { fecha: apiDate }, signal), generationSource: 'CELEC · telemetría publicada', generationLive: true }
  }))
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

function dayRange(startingDate, endingDate) {
  const start = new Date(`${startingDate}T12:00:00Z`)
  const end = new Date(`${endingDate}T12:00:00Z`)
  if (start > end) throw new Error('La fecha inicial debe ser anterior o igual a la fecha final')
  const dates = []
  while (start <= end) {
    dates.push(start.toISOString().slice(0, 10))
    start.setUTCDate(start.getUTCDate() + 1)
  }
  if (dates.length > 31) throw new Error('El rango diario máximo es de 31 días')
  return dates
}

const average = (series) => series.length ? series.reduce((sum, item) => sum + item.value, 0) / series.length : null

// CELEC publica series horarias por día. Cada fecha se agrega sin interpolar
// para construir el rango diario solicitado por el usuario.
export async function loadPlantHistory(plant, startingDate, endingDate, signal) {
  const requests = dayRange(startingDate, endingDate).map(async (date) => {
    const fecha = asApiDate(date)
    const { start, end } = utcWindow(date)
    const [energyDaily, flowDaily] = await Promise.all([
      getItems(`${plant.api}${periods.day.energy}`, { fecha }, signal),
      getItems('sardomcsr/pointValues', { mrid: plant.flow, fechaInicio: start, fechaFin: end, fecha }, signal),
    ])
    return {
      at: date,
      energy: sumSeries(energyDaily),
      flow: average(flowDaily),
    }
  })
  const monthsData = await Promise.all(requests)
  return {
    energy: monthsData.filter((item) => Number.isFinite(item.energy)).map((item) => ({ at: item.at, value: item.energy })),
    flow: monthsData.filter((item) => Number.isFinite(item.flow)).map((item) => ({ at: item.at, value: item.flow })),
  }
}

export function latestValue(series = []) { return series.length ? series[series.length - 1].value : null }
export function sumSeries(series = []) { return series.reduce((total, item) => total + item.value, 0) }
