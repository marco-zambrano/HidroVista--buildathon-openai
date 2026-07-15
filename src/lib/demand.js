const fallback = { total: 5138, previous: 5138, cnel: 3761, companies: 1377, date: 'Última instantánea disponible', live: false }

export async function loadNationalDemand(signal) {
  try {
    const response = await fetch('/api/cenace-demand', { signal })
    if (!response.ok) throw new Error('CENACE no respondió')
    const result = await response.json()
    if (![result.total, result.previous, result.cnel, result.companies].every(Number.isFinite)) throw new Error('Respuesta CENACE incompleta')
    return { ...result, live: true }
  } catch (error) {
    if (error.name === 'AbortError') throw error
    return fallback
  }
}
