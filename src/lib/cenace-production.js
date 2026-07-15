const fallback = {
  date: '2026-07-15',
  coca24hMwh: 16651,
  hydro: Array.from({ length: 48 }, (_, index) => ({ time: `${String(Math.floor(index / 2)).padStart(2, '0')}:${index % 2 ? '30' : '00'}`, mw: 2500 + Math.sin(index / 48 * Math.PI * 2 - 1.2) * 680 })),
}

export function normalizeCocaCodo({ date, coca24hMwh, hydro }) {
  const values = hydro.map((point) => Math.max(0, point.mw)).filter(Number.isFinite)
  const totalShape = values.reduce((sum, value) => sum + value, 0)
  if (!totalShape || !Number.isFinite(coca24hMwh)) return []
  const halfHourly = hydro.map((point) => Math.max(0, point.mw) / totalShape * coca24hMwh)
  return Array.from({ length: Math.ceil(halfHourly.length / 2) }, (_, index) => {
    const hour = Math.floor(index)
    const energy = Math.min(1500, (halfHourly[index * 2] || 0) + (halfHourly[index * 2 + 1] || 0))
    return { at: `${date}T${String(hour).padStart(2, '0')}:00:00-05:00`, value: energy }
  })
}

export async function loadCocaCodoLive(signal) {
  try {
    const endpoint = typeof window === 'undefined' ? 'https://hidrovista.local/api/cenace-production' : '/api/cenace-production'
    const response = await fetch(endpoint, { signal })
    if (!response.ok) throw new Error('CENACE no respondió')
    const payload = await response.json()
    const energy = normalizeCocaCodo(payload)
    if (!energy.length) throw new Error('CENACE no publicó una forma utilizable')
    return { energy, source: 'CENACE · acumulado 24 h normalizado con curva hidráulica', live: true }
  } catch (error) {
    if (error.name === 'AbortError') throw error
    return { energy: normalizeCocaCodo(fallback), source: 'CENACE · snapshot de respaldo (no en vivo)', live: false }
  }
}
