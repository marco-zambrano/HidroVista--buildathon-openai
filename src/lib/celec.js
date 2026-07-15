const API_BASE = 'https://generacioncsr.celec.gob.ec:8443/ords/csr'

export const plants = [
  { id: 'maz', name: 'Mazar', river: 'Río Paute', color: '#46d7c4', energyPath: 'sardommaz/mazEnerDia', units: '30503', flow: '30538', level: '30031' },
  { id: 'mol', name: 'Paute-Molino', river: 'Río Paute', color: '#7da7ff', energyPath: 'sardommol/molEnerDia', units: '44822', flow: '24811', level: '24019' },
  { id: 'sop', name: 'Sopladora', river: 'Río Paute', color: '#a98cff', energyPath: 'sardomsop/sopEnerDia', units: '90503', flow: '90537', level: '90919' },
  { id: 'msf', name: 'Minas San Francisco', river: 'Río Jubones', color: '#f8b85a', energyPath: 'sardommsf/msfEnerDia', units: '650503', flow: '650538', level: '650919' },
  { id: 'ago', name: 'Agoyán', river: 'Río Pastaza', color: '#f2778a', energyPath: 'sardomago/agoEnerDia', units: '140503', flow: '140537', level: '140031' },
  { id: 'man', name: 'Manduriacu', river: 'Río Guayllabamba', color: '#86cf6d', energyPath: 'sardomman/manEnerDia', units: '110503', flow: '110537', level: '110031' },
  { id: 'ccs', name: 'Coca Codo Sinclair', river: 'Río Coca', color: '#45b3e7', energyPath: 'sardomccs/ccsEnerDia', units: '100503', flow: '100037', level: '100540' },
]

const asApiDate = (date) => {
  const [year, month, day] = date.split('-')
  return `${day}/${month}/${year} 00:00:00`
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
  return (data.items || []).filter(({ valueedit }) => valueedit !== null).map(({ loctimestamp, valueedit }) => ({
    at: loctimestamp,
    value: Number(valueedit),
  }))
}

export async function loadPlantReadings(plant, date, signal) {
  const apiDate = asApiDate(date)
  const { start, end } = utcWindow(date)
  const points = (mrid) => getItems('sardomcsr/pointValues', { mrid, fechaInicio: start, fechaFin: end, fecha: apiDate }, signal)
  const [energy, units, flow, level] = await Promise.all([
    getItems(plant.energyPath, { fecha: apiDate }, signal),
    points(plant.units),
    points(plant.flow),
    points(plant.level),
  ])
  return { ...plant, energy, units, flow, level }
}

export async function loadDashboard(date, signal) {
  const responses = await Promise.allSettled(plants.map((plant) => loadPlantReadings(plant, date, signal)))
  const readings = responses.flatMap((response) => response.status === 'fulfilled' ? [response.value] : [])
  const failures = responses.filter((response) => response.status === 'rejected' && response.reason?.name !== 'AbortError').length
  return { readings, failures }
}

export function latestValue(series) {
  return series.length ? series[series.length - 1].value : null
}

export function sumSeries(series) {
  return series.reduce((total, item) => total + item.value, 0)
}
