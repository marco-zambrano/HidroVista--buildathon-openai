import { useEffect, useMemo, useState } from 'react'
import { isSupabaseConfigured, supabase } from './lib/supabase'
import { latestValue, loadOverview, loadPlantTelemetry, periods, sumSeries } from './lib/celec'
import { loadCcsEquationForecast, loadGeoglowsForecast } from './lib/predictions'

const initialForm = { email: '', password: '' }
const formatNumber = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 1 })
const energyForPeriod = (series, period) => period === 'history' ? (latestValue(series) || 0) : sumSeries(series)

function ecuadorDate() {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts()
  const get = (type) => parts.find((part) => part.type === type)?.value
  return `${get('year')}-${get('month')}-${get('day')}`
}

export default function App() {
  const [mode, setMode] = useState('login')
  const [form, setForm] = useState(initialForm)
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(isSupabaseConfigured)
  const [submitting, setSubmitting] = useState(false)
  const [message, setMessage] = useState(null)

  useEffect(() => {
    if (!supabase) return undefined
    supabase.auth.getSession().then(({ data: { session } }) => { setSession(session); setLoading(false) })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => { setSession(nextSession); setLoading(false) })
    return () => listener.subscription.unsubscribe()
  }, [])

  async function handleSubmit(event) {
    event.preventDefault(); setMessage(null)
    if (!supabase) return setMessage({ type: 'error', text: 'Configura las variables de entorno de Supabase antes de continuar.' })
    setSubmitting(true)
    const result = mode === 'login'
      ? await supabase.auth.signInWithPassword({ email: form.email.trim(), password: form.password })
      : await supabase.auth.signUp({ email: form.email.trim(), password: form.password, options: { emailRedirectTo: window.location.origin } })
    setSubmitting(false)
    if (result.error) return setMessage({ type: 'error', text: result.error.message })
    if (mode === 'register' && !result.data.session) return setMessage({ type: 'success', text: 'Revisa tu correo para confirmar la cuenta antes de iniciar sesión.' })
    setForm(initialForm)
  }

  if (!isSupabaseConfigured) return <ConfigurationNotice />
  if (loading) return <main className="page"><p className="loading">Comprobando sesión…</p></main>
  if (session) return <HydroDashboard session={session} onSignOut={async () => { setSubmitting(true); await supabase.auth.signOut(); setSubmitting(false) }} signingOut={submitting} />

  const isLogin = mode === 'login'
  return <main className="page"><section className="card">
    <span className="eyebrow">Monitor hidroeléctrico</span><h1>{isLogin ? 'Bienvenido de vuelta' : 'Crea tu cuenta'}</h1>
    <p className="intro">{isLogin ? 'Inicia sesión para consultar el estado de las centrales.' : 'Regístrate con tu correo electrónico.'}</p>
    <div className="tabs" role="tablist" aria-label="Autenticación"><button className={isLogin ? 'tab active' : 'tab'} onClick={() => { setMode('login'); setMessage(null) }} type="button">Iniciar sesión</button><button className={!isLogin ? 'tab active' : 'tab'} onClick={() => { setMode('register'); setMessage(null) }} type="button">Crear cuenta</button></div>
    <form onSubmit={handleSubmit}><label htmlFor="email">Correo electrónico</label><input id="email" type="email" autoComplete="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required placeholder="tu@correo.com" /><label htmlFor="password">Contraseña</label><input id="password" type="password" autoComplete={isLogin ? 'current-password' : 'new-password'} minLength="6" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required placeholder="Mínimo 6 caracteres" />{message && <p className={`message ${message.type}`} role="status">{message.text}</p>}<button className="button" type="submit" disabled={submitting}>{submitting ? 'Un momento…' : isLogin ? 'Iniciar sesión' : 'Crear cuenta'}</button></form>
  </section></main>
}

function HydroDashboard({ session, onSignOut, signingOut }) {
  const [date, setDate] = useState(ecuadorDate)
  const [period, setPeriod] = useState('day')
  const [data, setData] = useState({ readings: [], failures: 0 })
  const [status, setStatus] = useState('loading')
  const [selectedId, setSelectedId] = useState(null)
  const [metric, setMetric] = useState('energy')
  const [refreshKey, setRefreshKey] = useState(0)
  const [telemetry, setTelemetry] = useState({})
  const [telemetryStatus, setTelemetryStatus] = useState('idle')
  const [forecast, setForecast] = useState(null)
  const [ccsForecast, setCcsForecast] = useState(null)
  const [forecastStatus, setForecastStatus] = useState('idle')
  const queryDate = period === 'month' ? `${date.slice(0, 7)}-01` : period === 'year' ? `${date.slice(0, 4)}-01-01` : date

  useEffect(() => {
    const controller = new AbortController(); setStatus('loading')
    loadOverview(period, queryDate, controller.signal).then((result) => { setData(result); setSelectedId((current) => current || result.readings[0]?.id || null); setStatus('ready') }).catch((error) => { if (error.name !== 'AbortError') setStatus('error') })
    return () => controller.abort()
  }, [period, queryDate, refreshKey])

  const selected = data.readings.find((plant) => plant.id === selectedId) || data.readings[0]
  useEffect(() => {
    if (!selected) return undefined
    const controller = new AbortController(); setTelemetry({}); setTelemetryStatus('loading')
    loadPlantTelemetry(selected, period, queryDate, controller.signal).then((result) => { setTelemetry(result); setTelemetryStatus('ready') }).catch((error) => { if (error.name !== 'AbortError') setTelemetryStatus('error') })
    return () => controller.abort()
  }, [selected?.id, period, queryDate, refreshKey])
  useEffect(() => {
    if (!selected) return undefined
    const controller = new AbortController(); setForecast(null); setCcsForecast(null); setForecastStatus('loading')
    const ccsModel = selected.id === 'ccs' ? loadCcsEquationForecast(controller.signal).catch(() => null) : Promise.resolve(null)
    Promise.all([loadGeoglowsForecast(selected.id, ecuadorDate(), controller.signal), ccsModel]).then(([nextForecast, nextCcs]) => { setForecast(nextForecast); setCcsForecast(nextCcs); setForecastStatus('ready') }).catch((error) => { if (error.name !== 'AbortError') setForecastStatus('error') })
    return () => controller.abort()
  }, [selected?.id, refreshKey])
  const totalEnergy = useMemo(() => data.readings.reduce((sum, plant) => sum + energyForPeriod(plant.energy, period), 0), [data, period])
  const displayPlant = selected ? { ...selected, ...telemetry } : null

  return <main className="dashboard">
    <header className="topbar"><div className="brand"><span className="brand-mark">≈</span><div><span className="eyebrow">Ecuador · información operativa</span><strong>HidroVista</strong></div></div><div className="account"><span>{session.user.email}</span><button className="text-button" onClick={onSignOut} disabled={signingOut}>{signingOut ? 'Saliendo…' : 'Cerrar sesión'}</button></div></header>
    <section className="hero"><div><p className="eyebrow">Red hidroeléctrica CELEC</p><h1>El pulso del agua,<br /><em>en cada período.</em></h1><p>Consulta lecturas horarias, promedios mensuales, anuales e históricos sin pedir más datos de los necesarios.</p></div><div className="date-control"><label htmlFor="report-date">Período de consulta</label><div className="period-tabs">{Object.entries(periods).map(([key, item]) => <button key={key} className={period === key ? 'active' : ''} onClick={() => setPeriod(key)}>{item.label}</button>)}</div>{period !== 'history' && <input id="report-date" type={period === 'month' ? 'month' : period === 'year' ? 'number' : 'date'} min={period === 'year' ? '1983' : undefined} max={period === 'year' ? ecuadorDate().slice(0, 4) : period === 'month' ? ecuadorDate().slice(0, 7) : ecuadorDate()} value={period === 'month' ? date.slice(0, 7) : period === 'year' ? date.slice(0, 4) : date} onChange={(event) => setDate(period === 'month' ? `${event.target.value}-01` : period === 'year' ? `${event.target.value}-01-01` : event.target.value)} />}{period === 'history' && <span>Serie anual disponible desde 1983 según central</span>}<span>{periods[period].telemetry} · horario Ecuador continental</span></div></section>
    <section className="source-line"><span className={`status-dot ${status}`} />{status === 'loading' ? 'Consultando el resumen de generación de CELEC…' : status === 'error' ? 'No fue posible consultar CELEC. Intenta actualizar.' : `Resumen CELEC · ${data.readings.length} de 7 centrales con lectura`}{data.failures > 0 && ` · ${data.failures} sin respuesta`}<button className="refresh" onClick={() => setRefreshKey((value) => value + 1)}>Actualizar</button></section>
    <section className="summary-grid"><Summary label="Energía del período" value={totalEnergy} unit={periods[period].unit} note={`Agregado de ${periods[period].label.toLowerCase()}`} /><Summary label="Telemetría detallada" value={selected ? 1 : 0} unit="central" note={telemetryStatus === 'loading' ? 'Consultando central seleccionada' : selected?.name || 'Sin selección'} /><Summary label="Centrales visibles" value={data.readings.length} unit="de 7" note="Operación CELEC" /></section>
    {status === 'error' ? <section className="empty-state"><h2>No pudimos cargar los datos</h2><p>Verifica tu conexión e inténtalo de nuevo. La fuente se consulta directamente desde tu navegador.</p></section> : <section className="content-grid">
      <div className="plant-panel"><div className="section-heading"><div><p className="eyebrow">Centrales</p><h2>Estado de generación</h2></div><span>Selecciona una central</span></div><div className="plant-list">{data.readings.map((plant) => <button key={plant.id} className={`plant-row ${selected?.id === plant.id ? 'selected' : ''}`} onClick={() => setSelectedId(plant.id)}><img className="plant-thumb" src={plant.photo} alt={`Vista de ${plant.name}`} loading="lazy" referrerPolicy="no-referrer" /><span className="plant-color" style={{ background: plant.color }} /><span className="plant-name"><strong>{plant.name}</strong><small>{plant.river}</small></span><span className="plant-energy">{formatNumber.format(energyForPeriod(plant.energy, period))}<small>MWh</small></span><span className="chevron">›</span></button>)}</div></div>
      <div className="detail-panel">{displayPlant ? <PlantDetail plant={displayPlant} metric={metric} onMetric={setMetric} date={queryDate} period={period} loading={telemetryStatus === 'loading'} forecast={forecast} ccsForecast={ccsForecast} forecastStatus={forecastStatus} /> : <div className="chart-loading">{status === 'loading' ? 'Cargando lecturas…' : 'No hay datos para la fecha seleccionada.'}</div>}</div>
    </section>}
    <footer>Fuente primaria: CELEC · Valores obtenidos desde endpoints públicos JSON. CENACE publica un tablero HTML de contexto nacional, no una API consultable por central.</footer>
  </main>
}

function Summary({ label, value, unit, note }) { return <article className="summary-card"><span>{label}</span><strong>{formatNumber.format(value)} <small>{unit}</small></strong><p>{note}</p></article> }

function PlantDetail({ plant, metric, onMetric, date, period, loading, forecast, ccsForecast, forecastStatus }) {
  const metrics = { energy: { label: `Producción ${periods[period].telemetry}`, unit: periods[period].unit, series: plant.energy || [] }, flow: { label: 'Caudal', unit: 'm³/s', series: plant.flow || [] }, level: { label: 'Cota del embalse', unit: 'm s. n. m.', series: plant.level || [] } }
  const current = metrics[metric]
  return <><div className="detail-head"><div><p className="eyebrow">{plant.river}</p><h2>{plant.name}</h2><span>{period === 'history' ? 'Último año de la serie histórica' : new Intl.DateTimeFormat('es-EC', { dateStyle: 'full', timeZone: 'America/Guayaquil' }).format(new Date(`${date}T12:00:00Z`))}</span></div><a className="plant-photo" href={plant.photoSource} target="_blank" rel="noreferrer" title={`Fotografía: ${plant.photoCredit}`}><img src={plant.photo} alt={`Fotografía real de la central ${plant.name}`} referrerPolicy="no-referrer" /><span>Foto: {plant.photoCredit} ↗</span></a></div><div className="reading-grid"><Reading label="Energía del período" value={energyForPeriod(plant.energy, period)} unit={periods[period].unit} /><Reading label="Unidades activas" value={latestValue(plant.units)} unit="turbinas" /><Reading label="Caudal" value={latestValue(plant.flow)} unit="m³/s" /><Reading label="Cota" value={latestValue(plant.level)} unit="m s. n. m." /></div><div className="chart-card"><div className="chart-heading"><div><p className="eyebrow">{loading ? 'Actualizando telemetría' : `Serie ${periods[period].telemetry}`}</p><h3>{current.label}</h3></div><div className="metric-tabs">{Object.entries(metrics).map(([key, item]) => <button key={key} className={metric === key ? 'active' : ''} onClick={() => onMetric(key)}>{item.label.split(' ')[0]}</button>)}</div></div><LineChart series={current.series} color={plant.color} unit={current.unit} /></div><PredictionPanel plant={plant} forecast={forecast} ccsForecast={ccsForecast} status={forecastStatus} /></>
}

function Reading({ label, value, unit }) { return <div className="reading"><span>{label}</span><strong>{value === null || value === undefined ? '—' : formatNumber.format(value)}</strong><small>{unit}</small></div> }

function LineChart({ series, color, unit }) {
  if (!series.length) return <div className="chart-loading">No hay muestras publicadas para esta serie.</div>
  const values = series.map((item) => item.value); const low = Math.min(...values); const high = Math.max(...values); const range = high - low || 1
  const points = series.map((item, index) => `${(index / Math.max(series.length - 1, 1)) * 100},${88 - ((item.value - low) / range) * 70}`).join(' ')
  const latest = series[series.length - 1]
  return <div className="chart"><div className="chart-value"><strong>{formatNumber.format(latest.value)}</strong><span>{unit} · última lectura</span></div><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-label={`Gráfico de ${unit}`} role="img"><line x1="0" y1="18" x2="100" y2="18" /><line x1="0" y1="53" x2="100" y2="53" /><line x1="0" y1="88" x2="100" y2="88" /><polyline points={points} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg><div className="chart-axis"><span>{new Date(series[0].at).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Guayaquil' })}</span><span>{new Date(latest.at).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Guayaquil' })}</span></div></div>
}

function PredictionPanel({ plant, forecast, ccsForecast, status }) {
  if (status === 'loading') return <section className="prediction-panel loading-prediction">Preparando pronóstico hidrológico…</section>
  if (status === 'error') return <section className="prediction-panel"><p className="eyebrow">Predicción</p><h3>Pronóstico no disponible</h3><p>La fuente externa no respondió. La telemetría observada se mantiene separada del pronóstico.</p></section>
  if (!forecast?.source) return <section className="prediction-panel"><p className="eyebrow">Predicción</p><h3>Sin modelo documentado</h3><p>{forecast?.reason || 'No hay un endpoint de predicción validado para esta central.'}</p></section>
  const future = forecast.points.filter((point) => new Date(point.at).getTime() >= Date.now()).slice(0, 24)
  const lead = future[0]
  return <section className="prediction-panel"><div className="prediction-heading"><div><p className="eyebrow">Predicción de caudal</p><h3>Próximas horas</h3></div><span>Pronóstico · no telemetría</span></div>{lead ? <div className="prediction-main"><strong>{formatNumber.format(lead.value)}</strong><span>m³/s estimados</span><small>{new Date(lead.at).toLocaleString('es-EC', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Guayaquil' })}</small></div> : <p>No hay puntos futuros publicados en la respuesta.</p>}{future.length > 1 && <LineChart series={future} color={plant.color} unit="m³/s" />}<p className="prediction-source">Fuente: {forecast.source}. GEOGLOWS se representa como tendencia y requiere validación contra CELEC.</p>{ccsForecast && <div className="ccs-model"><span>Modelo CCS validado · horizonte 3 h</span><strong>{formatNumber.format(ccsForecast.value)} m³/s</strong><small>Emitido {new Date(ccsForecast.issuedAt).toLocaleString('es-EC', { timeStyle: 'short', timeZone: 'America/Guayaquil' })} · objetivo {new Date(ccsForecast.targetAt).toLocaleTimeString('es-EC', { timeStyle: 'short', timeZone: 'America/Guayaquil' })}</small><p>219.53·H0719 + 115.85·H0728 − 7.86·M1124(t−9) + 42.80·M5247(t−6) + 0.50·M5124(t−6) − 47.79</p></div>}</section>
}

function ConfigurationNotice() { return <main className="page"><section className="card configuration"><span className="eyebrow">Falta configuración</span><h1>Conecta Supabase</h1><p>Copia <code>.env.example</code> como <code>.env.local</code> y añade la URL y la clave publicable de tu proyecto.</p><p className="hint">Encuéntralas en Supabase Dashboard → Project Settings → API. No uses una clave <code>service_role</code> en esta app.</p></section></main> }
