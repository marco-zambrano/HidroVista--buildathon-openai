const percentile = (values, fraction) => {
  if (!values.length) return null
  const ordered = [...values].sort((a, b) => a - b)
  return ordered[Math.round((ordered.length - 1) * fraction)]
}

const round = (value) => value === null ? null : Math.round(value * 10) / 10

// Regla explícita para el MVP: no ejecuta una decisión de despacho ni sustituye a CENACE.
// Convierte las señales disponibles en una recomendación auditable para el operador.
export function buildOperationalAdvice({ plant, forecast, ccsForecast }) {
  const now = Date.now()
  const nextThreeHours = (forecast?.points || []).filter((point) => {
    const time = new Date(point.at).getTime()
    return time >= now && time <= now + 3 * 60 * 60 * 1000
  })
  const values = nextThreeHours.map((point) => point.value).filter(Number.isFinite)
  const observed = plant.flow?.at(-1)?.value ?? null
  const modelValue = ccsForecast?.value ?? percentile(values, .5)
  const lower = percentile(values, .1)
  const upper = percentile(values, .9)
  const spread = lower !== null && upper !== null && modelValue ? (upper - lower) / Math.max(modelValue, 1) : .35
  const source = ccsForecast ? 'modelo CCS validado a 3 h' : forecast?.source || 'sin fuente validada'
  const confidence = Math.max(20, Math.min(90, Math.round((ccsForecast ? 86 : 67) - spread * 35 - (values.length < 2 ? 18 : 0))))
  const change = observed && modelValue ? (modelValue - observed) / Math.max(observed, 1) : null
  const strongIncrease = change !== null && change >= .15 && confidence >= 60

  let recommendation = 'Mantener el despacho actual y observar la siguiente actualización antes de redistribuir carga.'
  let priority = 'Seguimiento'
  if (plant.id === 'ccs' && strongIncrease) {
    priority = 'Oportunidad de caudal'
    recommendation = 'Evaluar dar mayor carga a Coca Codo Sinclair durante las próximas 3 horas y conservar agua en los embalses regulables. Confirma restricciones de red, unidades disponibles y órdenes de CENACE antes de actuar.'
  } else if (change !== null && change <= -.15) {
    priority = 'Cobertura preventiva'
    recommendation = `El caudal estimado de ${plant.name} cae frente a la última lectura. Evaluar cubrir parcialmente su aporte con centrales regulables, sin comprometer niveles mínimos de embalse.`
  } else if (confidence < 55) {
    priority = 'Incertidumbre alta'
    recommendation = 'No recomendar un cambio de despacho todavía: el intervalo del modelo es amplio. Esperar una lectura adicional y contrastar con CELEC.'
  }

  return {
    available: modelValue !== null,
    priority,
    recommendation,
    confidence,
    source,
    horizon: '3 horas',
    current: round(observed),
    p10: round(lower),
    p50: round(modelValue),
    p90: round(upper),
    change: change === null ? null : Math.round(change * 100),
    caveat: 'Recomendación orientativa para el MVP; no es una instrucción de despacho ni reemplaza a CENACE.'
  }
}
