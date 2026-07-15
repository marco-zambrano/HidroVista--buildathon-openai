const ranges = {
  maz: { generation: [.42, .82], flow: [70, 165], level: [2144, 2151] },
  mol: { generation: [.48, .88], flow: [130, 270], level: [1974, 1983] },
  sop: { generation: [.45, .86], flow: [90, 215], level: [1320, 1329] },
  msf: { generation: [.38, .78], flow: [35, 100], level: [977, 985] },
  ago: { generation: [.42, .8], flow: [45, 140], level: [1649, 1656] },
  ccs: { generation: [.5, .9], flow: [160, 420], level: [1230, 1240] },
}

const round = (value) => Math.round(value * 10) / 10
const seedFor = (plant, date = '') => [...`${plant.id}${date}`].reduce((total, char) => total + char.charCodeAt(0), 0)
const interpolate = ([low, high], wave) => round(low + (high - low) * wave)
const iso = (date, hour = 0) => `${date}T${String(hour).padStart(2, '0')}:00:00-05:00`
const days = (start, end) => {
  const date = new Date(`${start}T12:00:00Z`); const last = new Date(`${end}T12:00:00Z`); const result = []
  while (date <= last) { result.push(date.toISOString().slice(0, 10)); date.setUTCDate(date.getUTCDate() + 1) }
  return result
}
const waveform = (index, seed, floor = .12) => Math.max(floor, Math.min(.96, .58 + Math.sin(index * .42 + seed) * .2 + Math.cos(index * .17 + seed / 3) * .1))

export function mockOverview(plants, period, date) {
  const points = period === 'day' ? 24 : period === 'month' ? 30 : period === 'year' ? 12 : 8
  const hours = period === 'day' ? 1 : period === 'month' ? 24 : period === 'year' ? 24 * 30 : 24 * 365
  return {
    mock: true,
    failures: 0,
    readings: plants.map((plant) => {
      const range = ranges[plant.id] || ranges.maz; const seed = seedFor(plant, date)
      const energy = Array.from({ length: points }, (_, index) => ({ at: iso(date, period === 'day' ? index : 0), value: round(plant.capacityMw * interpolate(range.generation, waveform(index, seed) / 1) * hours) }))
      return { ...plant, energy, generationSource: 'Datos simulados · respaldo tras 5 s sin fuente', generationLive: false, mock: true }
    }),
  }
}

export function mockTelemetry(plant, _period, date) {
  const range = ranges[plant.id] || ranges.maz; const seed = seedFor(plant, date)
  const samples = Array.from({ length: 24 }, (_, index) => ({ index, at: iso(date, index), wave: waveform(index, seed) }))
  return {
    mock: true,
    units: samples.map(({ at, wave }) => ({ at, value: Math.max(1, Math.min(plant.turbineCount, Math.round(plant.turbineCount * (.35 + wave * .6)))) })),
    flow: samples.map(({ at, wave }) => ({ at, value: interpolate(range.flow, wave) })),
    level: samples.map(({ at, wave }) => ({ at, value: interpolate(range.level, .35 + wave * .3) })),
  }
}

export function mockHistory(plant, start, end) {
  const range = ranges[plant.id] || ranges.maz
  return {
    mock: true,
    energy: days(start, end).map((date, index) => ({ at: date, value: round(plant.capacityMw * 24 * interpolate(range.generation, waveform(index, seedFor(plant, date)))) })),
    flow: days(start, end).map((date, index) => ({ at: date, value: interpolate(range.flow, waveform(index, seedFor(plant, date))) })),
  }
}

export function mockForecast(plant, date) {
  const range = ranges[plant.id] || ranges.maz; const seed = seedFor(plant, date); const now = new Date(); now.setMinutes(0, 0, 0)
  const p50 = Array.from({ length: 12 }, (_, index) => ({ at: new Date(now.getTime() + (index + 1) * 3600000).toISOString(), value: interpolate(range.flow, waveform(index, seed)) }))
  const scenario = (offset) => p50.map((point) => ({ ...point, value: round(Math.max(0, point.value * offset)) }))
  return { source: 'Simulación operativa · respaldo tras 5 s sin modelo', points: p50, scenarios: { p10: scenario(.72), p25: scenario(.86), p50, p75: scenario(1.13), p90: scenario(1.28) }, mock: true }
}
