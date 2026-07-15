import { useEffect, useMemo, useState } from 'react'
import { isSupabaseConfigured, supabase } from './lib/supabase'
import { latestValue, loadOverview, loadPlantHistory, loadPlantTelemetry, periods, plants, sumSeries } from './lib/celec'
import { loadCcsEquationForecast, loadGeoglowsForecast } from './lib/predictions'
import { buildOperationalAdvice } from './lib/advisor'
import { askHidroManager } from './lib/hydromanager'
import { mockForecast, mockHistory, mockOverview, mockTelemetry } from './lib/mock-data'
import { loadNationalDemand } from './lib/demand'
import cenaceProvinceMap from './assets/cenace-demand-map.svg?raw'
import francisTurbine from './assets/Turbina_Francis.png'
import peltonTurbine from './assets/Turbina_Pelton.png'

const initialForm = { email: '', password: '' }
const formatNumber = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 1 })
const energyForPeriod = (series, period) => period === 'history' ? (latestValue(series) || 0) : sumSeries(series)
const designs = [
  { id: 'editorial', label: 'Editorial pública' },
  { id: 'civic', label: 'Boletín cívico' },
  { id: 'territory', label: 'Mapa de cuencas' },
  { id: 'console', label: 'Sala operativa' },
  { id: 'bento', label: 'Bento tecnológico' }
]

function ecuadorDate() {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts()
  const get = (type) => parts.find((part) => part.type === type)?.value
  return `${get('year')}-${get('month')}-${get('day')}`
}

function daysBefore(date, offset) {
  const value = new Date(`${date}T12:00:00Z`)
  value.setUTCDate(value.getUTCDate() - offset)
  return value.toISOString().slice(0, 10)
}

function loadWithFallback(promise, fallback, signal) {
  return new Promise((resolve, reject) => {
    let settled = false
    const finish = (callback, value) => { if (settled) return; settled = true; clearTimeout(timer); signal?.removeEventListener('abort', abort); callback(value) }
    const abort = () => finish(reject, new DOMException('La solicitud fue cancelada', 'AbortError'))
    const timer = setTimeout(() => finish(resolve, fallback()), 5000)
    signal?.addEventListener('abort', abort, { once: true })
    promise.then((value) => finish(resolve, value)).catch((error) => error?.name === 'AbortError' ? finish(reject, error) : finish(resolve, fallback()))
  })
}

export default function App() {
  const [mode, setMode] = useState('login')
  const [form, setForm] = useState(initialForm)
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(isSupabaseConfigured)
  const [submitting, setSubmitting] = useState(false)
  const [message, setMessage] = useState(null)
  const [design, setDesign] = useState('editorial')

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

  if (!isSupabaseConfigured) return <ConfigurationNotice design={design} onDesign={setDesign} />
  if (loading) return <main className={`page design-${design}`}><DesignPicker value={design} onChange={setDesign} /><p className="loading">Comprobando sesión…</p></main>
  if (session) return <HydroDashboard design={design} onDesign={setDesign} session={session} onSignOut={async () => { setSubmitting(true); await supabase.auth.signOut(); setSubmitting(false) }} signingOut={submitting} />

  const isLogin = mode === 'login'
  return <main className={`page landing-page design-${design}`}><DesignPicker value={design} onChange={setDesign} /><div className="landing-layout"><section className="landing-presentation"><div className="landing-identity"><EcuadorPowerMark /><span className="eyebrow">Ecuador · datos públicos</span></div><div className="landing-hero-title"><h1>El pulso del agua,<br /><em>en cada período.</em></h1><HangingBulb /></div><p>Producción, caudal, embalses y escenarios de las centrales hidroeléctricas del Ecuador en una sola vista.</p><div className="landing-facts"><span>6 centrales</span><span>Telemetría CELEC</span><span>Pronósticos de caudal</span></div></section><section className="card auth-card"><span className="eyebrow">Acceso al tablero</span><h2>{isLogin ? 'Bienvenido de vuelta' : 'Crea tu cuenta'}</h2><p className="auth-prompt">{isLogin ? 'Inicia sesión para explorar la red operativa.' : 'Regístrate para consultar la información operativa.'}</p><div className="tabs" role="tablist" aria-label="Autenticación"><button className={isLogin ? 'tab active' : 'tab'} onClick={() => { setMode('login'); setMessage(null) }} type="button">Iniciar sesión</button><button className={!isLogin ? 'tab active' : 'tab'} onClick={() => { setMode('register'); setMessage(null) }} type="button">Crear cuenta</button></div><form onSubmit={handleSubmit}><label htmlFor="email">Correo electrónico</label><input id="email" type="email" autoComplete="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required placeholder="tu@correo.com" /><label htmlFor="password">Contraseña</label><input id="password" type="password" autoComplete={isLogin ? 'current-password' : 'new-password'} minLength="6" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required placeholder="Mínimo 6 caracteres" />{message && <p className={`message ${message.type}`} role="status">{message.text}</p>}<button className="button" type="submit" disabled={submitting}>{submitting ? 'Un momento…' : isLogin ? 'Iniciar sesión' : 'Crear cuenta'}</button></form></section></div></main>
}

function EcuadorPowerMark() { return <svg className="ecuador-mark" viewBox="0 0 80 100" role="img" aria-label="Ecuador con símbolo de electricidad"><path d="M35 4 49 8l5 11 10 7-2 12 8 9-6 9 3 13-9 7-1 13-10 5-8 8-9-8-12-2-4-13-8-9 4-14-4-12 9-9 2-13 12-4Z" /><path className="bolt" d="m43 22-17 29h12l-5 26 20-33H41Z" /></svg> }

function HangingBulb() {
  return <div className="hanging-bulb" aria-hidden="true"><span className="bulb-cord" /><span className="bulb-glow" /><span className="bulb-glass"><i>ϟ</i></span></div>
}

function HydroDashboard({ design, onDesign, session, onSignOut, signingOut }) {
  const [date, setDate] = useState(ecuadorDate)
  const [period, setPeriod] = useState('day')
  const [view, setView] = useState('live')
  const [data, setData] = useState({ readings: [], failures: 0 })
  const [status, setStatus] = useState('loading')
  const [selectedId, setSelectedId] = useState(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [telemetry, setTelemetry] = useState({})
  const [telemetryStatus, setTelemetryStatus] = useState('idle')
  const [forecast, setForecast] = useState(null)
  const [ccsForecast, setCcsForecast] = useState(null)
  const [forecastStatus, setForecastStatus] = useState('idle')
  const [history, setHistory] = useState({ energy: [], flow: [] })
  const [historyStatus, setHistoryStatus] = useState('idle')
  const [historyStart, setHistoryStart] = useState(() => daysBefore(ecuadorDate(), 13))
  const [historyEnd, setHistoryEnd] = useState(ecuadorDate)
  const [nationalDemand, setNationalDemand] = useState(null)
  const [demandStatus, setDemandStatus] = useState('idle')
  const queryDate = period === 'month' ? `${date.slice(0, 7)}-01` : period === 'year' ? `${date.slice(0, 4)}-01-01` : date

  useEffect(() => {
    const controller = new AbortController(); setStatus('loading')
    loadWithFallback(loadOverview(period, queryDate, controller.signal), () => mockOverview(plants, period, queryDate), controller.signal).then((result) => { setData(result); setSelectedId((current) => current || result.readings[0]?.id || null); setStatus('ready') }).catch((error) => { if (error.name !== 'AbortError') setStatus('error') })
    return () => controller.abort()
  }, [period, queryDate, refreshKey])

  const selected = data.readings.find((plant) => plant.id === selectedId) || data.readings[0]
  useEffect(() => {
    if (!selected) return undefined
    const controller = new AbortController(); setTelemetry({}); setTelemetryStatus('loading')
    loadWithFallback(loadPlantTelemetry(selected, period, queryDate, controller.signal), () => mockTelemetry(selected, period, queryDate), controller.signal).then((result) => { setTelemetry(result); setTelemetryStatus('ready') }).catch((error) => { if (error.name !== 'AbortError') setTelemetryStatus('error') })
    return () => controller.abort()
  }, [selected?.id, period, queryDate, refreshKey])
  useEffect(() => {
    if (!selected) return undefined
    const controller = new AbortController(); setForecast(null); setCcsForecast(null); setForecastStatus('loading')
    const ccsModel = selected.id === 'ccs' ? loadCcsEquationForecast(controller.signal).catch(() => null) : Promise.resolve(null)
    loadWithFallback(Promise.all([loadGeoglowsForecast(selected.id, ecuadorDate(), controller.signal), ccsModel]), () => [mockForecast(selected, ecuadorDate()), null], controller.signal).then(([nextForecast, nextCcs]) => { setForecast(nextForecast); setCcsForecast(nextCcs); setForecastStatus('ready') }).catch((error) => { if (error.name !== 'AbortError') setForecastStatus('error') })
    return () => controller.abort()
  }, [selected?.id, refreshKey])
  useEffect(() => {
    if (view !== 'history' || !selected) return undefined
    const controller = new AbortController(); setHistoryStatus('loading')
    loadWithFallback(loadPlantHistory(selected, historyStart, historyEnd, controller.signal), () => mockHistory(selected, historyStart, historyEnd), controller.signal).then((result) => { setHistory(result); setHistoryStatus('ready') }).catch((error) => { if (error.name !== 'AbortError') setHistoryStatus('error') })
    return () => controller.abort()
  }, [view, selected?.id, historyStart, historyEnd, refreshKey])
  useEffect(() => {
    if (view !== 'demand') return undefined
    const controller = new AbortController(); setDemandStatus('loading')
    loadWithFallback(loadNationalDemand(controller.signal), () => ({ total: 5138, previous: 5138, cnel: 3761, companies: 1377, date: 'Datos simulados · respaldo tras 5 s sin fuente', live: false, mock: true }), controller.signal).then((result) => { setNationalDemand(result); setDemandStatus('ready') }).catch((error) => { if (error.name !== 'AbortError') setDemandStatus('error') })
    return () => controller.abort()
  }, [view, refreshKey])
  const totalEnergy = useMemo(() => data.readings.reduce((sum, plant) => sum + energyForPeriod(plant.energy, period), 0), [data, period])
  const displayPlant = selected ? { ...selected, ...telemetry } : null
  const selectView = (nextView) => {
    setView(nextView)
    if (nextView === 'live') { setDate(ecuadorDate()); setPeriod('day') }
    if (nextView === 'history') { setPeriod('month'); setDate(historyEnd) }
    if (nextView === 'predictions') { setDate(ecuadorDate()); setPeriod('day') }
  }

  return <main className={`dashboard design-${design}`}>
    <header className="topbar"><div className="brand"><span className="brand-mark">≈</span><div><span className="eyebrow">Ecuador · información operativa</span><strong>HidroVista</strong></div></div><div className="account"><DesignPicker value={design} onChange={onDesign} compact /><span>{session.user.email}</span><button className="text-button" onClick={onSignOut} disabled={signingOut}>{signingOut ? 'Saliendo…' : 'Cerrar sesión'}</button></div></header>
    <section className="dashboard-header"><div><p className="eyebrow">Centro de operaciones · CELEC</p><h1>Información operativa</h1></div><div className="date-control">{view === 'live' ? <><label>Producción en vivo</label><strong>Hoy, desde medianoche</strong><b className="period-total">{formatNumber.format(totalEnergy)} <small>MWh</small></b><span>Energía acumulada · lecturas horarias</span></> : view === 'demand' ? <><label>Demanda nacional</label><strong>Fuente CENACE</strong><span>SCADA preliminar · actualización cada 30 minutos</span></> : view === 'history' ? <><label>Historial diario</label><strong>Rango personalizado</strong><span>Selecciona las fechas dentro de la ventana histórica</span></> : <><label>Escenarios de caudal</label><strong>Próximas 24 horas</strong><span>Observado CELEC + percentiles GEOGLOWS</span></>}</div></section>
    <nav className="view-tabs" aria-label="Secciones del visualizador"><button className={view === 'live' ? 'active' : ''} onClick={() => selectView('live')}>Producción en vivo</button><button className={view === 'history' ? 'active' : ''} onClick={() => selectView('history')}>Historial</button><button className={view === 'predictions' ? 'active' : ''} onClick={() => selectView('predictions')}>Modelos y agente</button><button className={view === 'demand' ? 'active' : ''} onClick={() => selectView('demand')}>Demanda nacional</button><button className={view === 'sources' ? 'active' : ''} onClick={() => selectView('sources')}>Datos y fuentes</button></nav>
    {view === 'sources' ? <SourcesPanel /> : view === 'demand' ? <DemandPanelReal demand={nationalDemand} status={demandStatus} /> : <><section className="source-line"><span className={`status-dot ${status}`} />{status === 'loading' ? 'Consultando el resumen de generación de CELEC…' : status === 'error' ? 'No fue posible consultar CELEC. Intenta actualizar.' : `Resumen CELEC · ${data.readings.length} de 6 centrales con lectura`}{data.failures > 0 && ` · ${data.failures} sin respuesta`}<button className="refresh" onClick={() => setRefreshKey((value) => value + 1)}>Actualizar</button></section>
    {status === 'loading' ? <DashboardSkeleton /> : status === 'error' ? <section className="empty-state"><h2>No pudimos cargar los datos</h2><p>Verifica tu conexión e inténtalo de nuevo. La fuente se consulta directamente desde tu navegador.</p></section> : <section className="content-grid">
      <div className="plant-panel"><div className="section-heading"><div><p className="eyebrow">Centrales</p><h2>Estado de generación</h2></div><span>Pasa el cursor para ver el resumen</span></div><div className="plant-list">{data.readings.map((plant) => <button key={plant.id} className={`plant-row plant-card plant-${plant.id} ${selected?.id === plant.id ? 'selected' : ''}`} onClick={() => setSelectedId(plant.id)}><img src={plant.photo} alt={`Vista de la central ${plant.name}`} loading="lazy" referrerPolicy="no-referrer" /><span className="card-tint" /><span className="plant-color" style={{ background: plant.color }} /><span className="plant-name"><strong>{plant.name}</strong><small>{plant.river}</small></span><span className="plant-reveal"><span><small>Energía del período</small><strong>{formatNumber.format(energyForPeriod(plant.energy, period))} <em>MWh</em></strong></span><span><small>Ver telemetría y pronóstico</small><b>Explorar →</b></span></span></button>)}</div></div>
      <div className="detail-panel">{status === 'loading' ? <DetailSkeleton /> : displayPlant ? view === 'predictions' ? <PredictionWorkbench plant={displayPlant} forecast={forecast} ccsForecast={ccsForecast} status={forecastStatus} fleet={data.readings} /> : view === 'history' ? <HistoryDetail plant={displayPlant} history={history} status={historyStatus} start={historyStart} end={historyEnd} maxDate={ecuadorDate()} onRangeChange={(start, end) => { setHistoryStart(start); setHistoryEnd(end); setDate(end) }} /> : <PlantDetail plant={displayPlant} date={queryDate} loading={telemetryStatus === 'loading'} /> : <div className="chart-loading">No hay datos para la fecha seleccionada.</div>}</div>
    </section>}</>}
    <footer>Fuentes: CELEC · endpoints públicos JSON; CENACE · demanda nacional desde su tablero operativo, consultada mediante proxy de la aplicación.</footer>
  </main>
}

function DateRangePicker({ start, end, maxDate, onChange }) {
  const [visibleMonth, setVisibleMonth] = useState(() => { const month = new Date(`${end.slice(0, 7)}-01T12:00:00Z`); month.setUTCMonth(month.getUTCMonth() - 1); return month })
  const [anchor, setAnchor] = useState(null)
  const [hovered, setHovered] = useState(null)
  const [open, setOpen] = useState(false)
  const max = new Date(`${maxDate}T12:00:00Z`)
  const moveMonth = (offset) => setVisibleMonth((current) => { const next = new Date(current); next.setUTCMonth(next.getUTCMonth() + offset); return next })
  const previewStart = anchor || start
  const previewEnd = anchor && hovered ? hovered : end
  const lower = previewStart <= previewEnd ? previewStart : previewEnd
  const upper = previewStart <= previewEnd ? previewEnd : previewStart
  const format = (date) => new Intl.DateTimeFormat('es-EC', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'America/Guayaquil' }).format(new Date(`${date}T12:00:00Z`))
  const chooseDay = (date) => {
    if (date > maxDate) return
    if (!anchor) { setAnchor(date); setHovered(date); return }
    const days = Math.round(Math.abs(new Date(`${date}T12:00:00Z`) - new Date(`${anchor}T12:00:00Z`)) / 86400000) + 1
    if (date < anchor || days > 31) { setAnchor(date); setHovered(date); return }
    onChange(anchor, date); setAnchor(null); setHovered(null); setOpen(false)
  }
  const rangeDays = Math.round((new Date(`${upper}T12:00:00Z`) - new Date(`${lower}T12:00:00Z`)) / 86400000) + 1
  return <div className={`range-picker ${open ? 'open' : ''}`}><button className="range-preview" type="button" aria-expanded={open} onClick={() => { setOpen((value) => !value); setAnchor(null); setHovered(null) }}><span><small>Rango diario del historial</small><strong>{format(start)} — {format(end)}</strong></span><span className="range-preview-meta">{rangeDays} día{rangeDays === 1 ? '' : 's'}<b>{open ? '↑' : '↓'}</b></span></button>{open && <div className="range-picker-popover"><div className="range-picker-top"><div><label>Selecciona el rango</label><strong>{format(lower)} — {format(upper)}</strong></div><span>{anchor ? 'Elige la fecha final' : 'Elige la fecha inicial'}</span></div><div className="calendar-toolbar"><button type="button" aria-label="Mes anterior" onClick={() => moveMonth(-1)}>←</button><span>Selecciona inicio y final</span><button type="button" aria-label="Mes siguiente" disabled={visibleMonth >= new Date(Date.UTC(max.getUTCFullYear(), max.getUTCMonth(), 1))} onClick={() => moveMonth(1)}>→</button></div><div className="calendar-months"><CalendarMonth month={visibleMonth} maxDate={maxDate} start={lower} end={upper} previewing={Boolean(anchor)} hovered={hovered} onHover={setHovered} onChoose={chooseDay} /><CalendarMonth month={new Date(Date.UTC(visibleMonth.getUTCFullYear(), visibleMonth.getUTCMonth() + 1, 1))} maxDate={maxDate} start={lower} end={upper} previewing={Boolean(anchor)} hovered={hovered} onHover={setHovered} onChoose={chooseDay} /></div><p>Máximo 31 días · al pasar el cursor se previsualiza el recorrido antes de confirmar.</p></div>}</div>
}

function CalendarMonth({ month, maxDate, start, end, previewing, hovered, onHover, onChoose }) {
  const first = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), 1)); const offset = (first.getUTCDay() + 6) % 7
  const days = Array.from({ length: 42 }, (_, index) => new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), index - offset + 1)))
  const label = new Intl.DateTimeFormat('es-EC', { month: 'long', year: 'numeric', timeZone: 'America/Guayaquil' }).format(month)
  const key = (date) => date.toISOString().slice(0, 10)
  const hover = hovered || start; const low = start <= hover ? start : hover; const high = start <= hover ? hover : start
  return <div className="calendar-month"><h3>{label}</h3><div className="calendar-week">{['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sa', 'Do'].map((day) => <span key={day}>{day}</span>)}</div><div className="calendar-days">{days.map((date) => { const value = key(date); const disabled = value > maxDate; const inMonth = date.getUTCMonth() === month.getUTCMonth(); const between = previewing ? value >= low && value <= high : value >= start && value <= end; return <button key={value} type="button" disabled={disabled} className={`${inMonth ? '' : 'outside'} ${between ? 'in-range' : ''} ${value === start || (!previewing && value === end) ? 'range-edge' : ''} ${previewing && value === hovered ? 'hover-edge' : ''}`} onMouseEnter={() => { if (!disabled) onHover(value) }} onFocus={() => { if (!disabled) onHover(value) }} onClick={() => onChoose(value)}>{date.getUTCDate()}</button> })}</div></div>
}

function Skeleton({ className = '' }) { return <span className={`skeleton ${className}`} aria-hidden="true" /> }

function DetailSkeleton({ compact = false }) {
  return <section className={`detail-skeleton ${compact ? 'compact' : ''}`} aria-label="Cargando datos"><div className="skeleton-heading"><Skeleton className="skeleton-line short" /><Skeleton className="skeleton-line title" /><Skeleton className="skeleton-line medium" /></div><div className="skeleton-metrics"><Skeleton /><Skeleton /><Skeleton /><Skeleton /></div><div className="skeleton-chart"><Skeleton className="skeleton-line medium" /><Skeleton className="skeleton-graph" /></div></section>
}

function DashboardSkeleton() { return <section className="content-grid loading-grid" aria-label="Cargando información de centrales"><div className="plant-panel plant-skeleton"><div className="section-heading"><div><Skeleton className="skeleton-line short" /><Skeleton className="skeleton-line title" /></div></div><div className="skeleton-plant-list">{Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="skeleton-plant" />)}</div></div><div className="detail-panel"><DetailSkeleton /></div></section> }

function PlantDetail({ plant, date, loading }) {
  if (loading) return <DetailSkeleton />
  const series = (value) => Array.isArray(value) ? value : []
  const energy = series(plant.energy); const flow = series(plant.flow); const level = series(plant.level); const units = series(plant.units)
  const lastEnergy = latestValue(energy)
  const activeUnits = Math.max(0, Math.min(plant.turbineCount || 0, Math.round(latestValue(units) || 0)))
  const productionRatio = plant.capacityMw && Number.isFinite(lastEnergy) ? Math.round(Math.max(0, Math.min(1, lastEnergy / plant.capacityMw)) * 100) : null
  const dateLabel = new Intl.DateTimeFormat('es-EC', { dateStyle: 'full', timeZone: 'America/Guayaquil' }).format(new Date(`${date}T12:00:00Z`))
  return <><div className="detail-head live-detail-head"><div><p className="eyebrow">{plant.river}</p><h2>{plant.name}</h2><span>{loading ? 'Actualizando telemetría…' : `Lecturas horarias · ${dateLabel}`}</span>{plant.id === 'ccs' && <small className="cenace-method">{plant.generationSource} · serie reconstruida, limitada a 1.500 MWh/h; no es telemetría horaria de CELEC.</small>}</div><BatteryMeter ratio={productionRatio} value={lastEnergy} capacity={plant.capacityMw} /></div><TurbineBank plant={plant} activeUnits={activeUnits} /><LiveOperationsChart energy={energy} flow={flow} units={units} level={latestValue(level)} showTurbines={plant.id !== 'ccs'} /></>
}

function BatteryMeter({ ratio, value, capacity }) {
  const safeRatio = ratio ?? 0
  return <div className="battery-meter" aria-label={ratio === null ? 'Producción sin lectura para calcular carga' : `${ratio}% de capacidad instalada`}><div className="battery-icon"><i style={{ height: `${safeRatio}%` }} /></div><div><span>Producción / capacidad</span><strong>{ratio === null ? '—' : `${ratio}%`}</strong><small>{value === null || value === undefined ? 'Sin lectura' : `${formatNumber.format(value)} MWh última hora`} · {formatNumber.format(capacity)} MW instalados</small></div></div>
}

function TurbineBank({ plant, activeUnits }) {
  const image = plant.turbineType === 'Pelton' ? peltonTurbine : francisTurbine
  return <section className="turbine-bank"><div><p className="eyebrow">Casa de máquinas</p><strong>{activeUnits} de {plant.turbineCount} turbinas activas</strong><span>{plant.turbineType} · las unidades activas giran con la lectura publicada</span></div><div className={`turbine-icons turbines-${plant.turbineCount}`}>{Array.from({ length: plant.turbineCount || 0 }, (_, index) => <img key={index} className={index < activeUnits ? 'spinning' : ''} src={image} alt="" aria-hidden="true" />)}</div></section>
}

function LiveOperationsChart({ energy, flow, units, level, showTurbines = true }) {
  const normalize = (series) => {
    if (!series.length) return ''
    const values = series.map((item) => item.value); const low = Math.min(...values); const range = Math.max(Math.max(...values) - low, 1)
    return series.map((item, index) => `${(index / Math.max(series.length - 1, 1)) * 100},${88 - ((item.value - low) / range) * 68}`).join(' ')
  }
  const stepped = (series) => {
    if (!series.length) return ''
    const ceiling = Math.max(...series.map((item) => item.value), 1)
    const point = (item, index) => ({ x: (index / Math.max(series.length - 1, 1)) * 100, y: 88 - (Math.max(0, item.value) / ceiling) * 68 })
    return series.reduce((points, item, index) => { const current = point(item, index); if (!index) return [`${current.x},${current.y}`]; const previous = point(series[index - 1], index - 1); return [...points, `${current.x},${previous.y}`, `${current.x},${current.y}`] }, []).join(' ')
  }
  const timeline = energy.length ? energy : flow.length ? flow : units
  const formatTime = (item) => new Date(item.at).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Guayaquil' })
  const metric = (series) => latestValue(series) === null ? '—' : formatNumber.format(latestValue(series))
  if (!timeline.length) return <section className="live-operations-chart chart-loading">Sin muestras publicadas para las series operativas.</section>
  return <section className="live-operations-chart" aria-label={showTurbines ? 'Gráfica combinada de producción, turbinas y caudal' : 'Gráfica combinada de producción y caudal'}><div className="operations-heading"><div><p className="eyebrow">Operación en vivo</p><h3>{showTurbines ? 'Generación, turbinas y caudal' : 'Generación y caudal'}</h3></div><div className="operations-cota"><span>Cota</span><strong>{level === null ? '—' : formatNumber.format(level)} <small>m s. n. m.</small></strong></div></div><div className="operations-values"><span className="energy"><b>{metric(energy)} MWh</b> generación</span>{showTurbines && <span className="turbines"><b>{metric(units)}</b> turbinas activas</span>}<span className="flow"><b>{metric(flow)} m³/s</b> caudal</span></div><div className="operations-legend"><span className="energy"><i />Generación</span>{showTurbines && <span className="turbines"><i />Turbinas</span>}<span className="flow"><i />Caudal</span><small>Cada línea usa su propio rango horario; no mezcla unidades.</small></div><svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={showTurbines ? 'Tendencias horarias normalizadas de generación, turbinas activas y caudal' : 'Tendencias horarias normalizadas de generación y caudal'}><line className="ops-grid" x1="0" y1="20" x2="100" y2="20" /><line className="ops-grid" x1="0" y1="54" x2="100" y2="54" /><line className="ops-grid" x1="0" y1="88" x2="100" y2="88" />{energy.length > 1 && <polyline className="operations-line energy" points={normalize(energy)} />}{showTurbines && units.length > 1 && <polyline className="operations-line turbines" points={stepped(units)} />}{flow.length > 1 && <polyline className="operations-line flow" points={normalize(flow)} />}</svg><div className="operations-axis"><span>{formatTime(timeline[0])}</span><span>{formatTime(timeline.at(-1))}</span></div></section>
}

function Reading({ label, value, unit }) { return <div className="reading"><span>{label}</span><strong>{value === null || value === undefined ? '—' : formatNumber.format(value)}</strong><small>{unit}</small></div> }

function LineChart({ series, color, unit, axis = 'time' }) {
  if (!series.length) return <div className="chart-loading">No hay muestras publicadas para esta serie.</div>
  const values = series.map((item) => item.value); const low = Math.min(...values); const high = Math.max(...values); const range = high - low || 1
  const points = series.map((item, index) => `${(index / Math.max(series.length - 1, 1)) * 100},${88 - ((item.value - low) / range) * 70}`).join(' ')
  const latest = series[series.length - 1]
  const label = (item) => axis === 'month' ? new Intl.DateTimeFormat('es-EC', { month: 'short', year: 'numeric', timeZone: 'America/Guayaquil' }).format(new Date(`${item.at}T12:00:00Z`)) : axis === 'day' ? new Intl.DateTimeFormat('es-EC', { day: '2-digit', month: 'short', timeZone: 'America/Guayaquil' }).format(new Date(`${item.at}T12:00:00Z`)) : new Date(item.at).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Guayaquil' })
  return <div className="chart"><div className="chart-value"><strong>{formatNumber.format(latest.value)}</strong><span>{unit} · última lectura</span></div><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-label={`Gráfico de ${unit}`} role="img"><line x1="0" y1="18" x2="100" y2="18" /><line x1="0" y1="53" x2="100" y2="53" /><line x1="0" y1="88" x2="100" y2="88" /><polyline points={points} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg><div className="chart-axis"><span>{label(series[0])}</span><span>{label(latest)}</span></div></div>
}

function HistoryDetail({ plant, history, status, start, end, maxDate, onRangeChange }) {
  const formatDay = (date) => new Intl.DateTimeFormat('es-EC', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'America/Guayaquil' }).format(new Date(`${date}T12:00:00Z`))
  return <><div className="detail-head history-detail-head"><div><p className="eyebrow">Ventana histórica diaria</p><h2>{plant.name}</h2><span>Del {formatDay(start)} al {formatDay(end)} · datos publicados por CELEC</span></div><div className="history-detail-actions"><DateRangePicker start={start} end={end} maxDate={maxDate} onChange={onRangeChange} /></div></div>{status === 'loading' ? <DetailSkeleton compact /> : status === 'error' ? <div className="chart-loading">No se pudo cargar el historial de CELEC para este rango.</div> : <HistoryOperationsChart energy={history.energy} flow={history.flow} start={start} end={end} simulated={history.mock} />}</>
}

function HistoryOperationsChart({ energy = [], flow = [], start, end, simulated }) {
  const values = [...energy, ...flow].map((point) => point.value).filter(Number.isFinite)
  if (!values.length) return <div className="chart-loading">No hay muestras publicadas para el rango seleccionado.</div>
  const startTime = new Date(`${start}T12:00:00Z`).getTime(); const endTime = Math.max(new Date(`${end}T12:00:00Z`).getTime(), startTime + 1)
  const position = (point) => Math.max(0, Math.min(100, (new Date(`${point.at}T12:00:00Z`).getTime() - startTime) / (endTime - startTime) * 100))
  const line = (series) => {
    const seriesValues = series.map((point) => point.value).filter(Number.isFinite); const low = Math.min(...seriesValues); const range = Math.max(Math.max(...seriesValues) - low, 1)
    return series.filter((point) => Number.isFinite(point.value)).map((point) => `${position(point)},${88 - (point.value - low) / range * 68}`).join(' ')
  }
  const formatAxis = (date) => new Intl.DateTimeFormat('es-EC', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'America/Guayaquil' }).format(new Date(`${date}T12:00:00Z`))
  const averageFlow = flow.length ? flow.reduce((total, point) => total + point.value, 0) / flow.length : null
  const rangeDays = Math.round((endTime - startTime) / 86400000) + 1
  return <section className="history-operations-chart"><div className="operations-heading"><div><p className="eyebrow">Rango seleccionado · {rangeDays} días</p><h3>Generación y caudal</h3></div><div className="history-range-total"><span>Generación acumulada</span><strong>{formatNumber.format(sumSeries(energy))} <small>MWh</small></strong></div></div><div className="operations-values"><span className="energy"><b>{formatNumber.format(sumSeries(energy))} MWh</b> generado en el período</span><span className="flow"><b>{averageFlow === null ? '—' : `${formatNumber.format(averageFlow)} m³/s`}</b> caudal diario promedio</span></div><div className="operations-legend"><span className="energy"><i />Generación diaria</span><span className="flow"><i />Caudal promedio diario</span><small>Cada línea usa su propia escala vertical; el eje X es el rango elegido.</small></div><svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Historial combinado de generación y caudal"><line className="ops-grid" x1="0" y1="20" x2="100" y2="20" /><line className="ops-grid" x1="0" y1="54" x2="100" y2="54" /><line className="ops-grid" x1="0" y1="88" x2="100" y2="88" />{energy.length > 1 && <polyline className="operations-line energy" points={line(energy)} />}{flow.length > 1 && <polyline className="operations-line flow" points={line(flow)} />}</svg><div className="operations-axis"><span>{formatAxis(start)}</span><span>{formatAxis(end)}</span></div>{!flow.length && <p className="history-empty">CELEC no publicó caudal para esta central y rango; no se estiman valores faltantes.</p>}{simulated && <p className="history-simulated">Datos simulados como respaldo después de 5 segundos sin respuesta de CELEC.</p>}</section>
}

function ForecastChart({ observed = [], forecast, color }) {
  const now = Date.now()
  const chronologic = (series) => [...series].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime())
  const future = chronologic((forecast?.scenarios?.p50 || forecast?.points || []).filter((point) => new Date(point.at).getTime() >= now)).slice(0, 24)
  const scenarios = forecast?.scenarios || { p10: [], p25: [], p50: future, p75: [], p90: [] }
  const selectFuture = (series) => chronologic(series.filter((point) => new Date(point.at).getTime() >= now)).slice(0, future.length)
  const p10 = selectFuture(scenarios.p10); const p25 = selectFuture(scenarios.p25); const p50 = selectFuture(scenarios.p50); const p75 = selectFuture(scenarios.p75); const p90 = selectFuture(scenarios.p90)
  if (!future.length) return <p className="history-empty">No hay puntos futuros publicados por el modelo.</p>
  const actual = chronologic(observed.filter((point) => new Date(point.at).getTime() <= now)).slice(-24)
  const connectedP50 = actual.length && p50.length ? [actual.at(-1), ...p50] : p50
  const allSeries = [actual, p10, p25, connectedP50, p75, p90].flat()
  const values = allSeries.map((point) => point.value).filter(Number.isFinite); const low = Math.min(...values); const high = Math.max(...values); const range = high - low || 1
  const first = actual[0] || future[0]; const last = future.at(-1); const start = new Date(first.at).getTime(); const end = Math.max(new Date(last.at).getTime(), start + 1)
  const coordinate = (point) => `${Math.max(0, Math.min(100, ((new Date(point.at).getTime() - start) / (end - start)) * 100))},${Math.max(8, Math.min(96, 88 - ((point.value - low) / range) * 70))}`
  const points = (series) => series.map(coordinate).join(' ')
  const byTime = (series) => new Map(series.map((point) => [point.at, point]))
  const lowBand = byTime(p10); const highBand = byTime(p90)
  const matched = p50.filter((point) => lowBand.has(point.at) && highBand.has(point.at))
  const band = matched.length > 1 ? `${matched.map((point) => coordinate(highBand.get(point.at))).join(' ')} ${[...matched].reverse().map((point) => coordinate(lowBand.get(point.at))).join(' ')}` : ''
  const label = (point) => new Date(point.at).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Guayaquil' })
  return <div className="forecast-chart"><div className="forecast-legend"><span><i className="actual" />observado</span><span><i className="median" style={{ background: color }} />P50 conectado</span><span><i className="quartile" />P25–P75</span><span><i className="band" />P10–P90</span></div><svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Escenarios de caudal observado y pronosticado"><line x1="0" y1="18" x2="100" y2="18" /><line x1="0" y1="53" x2="100" y2="53" /><line x1="0" y1="88" x2="100" y2="88" />{band && <polygon points={band} className="forecast-band" />}{p25.length > 1 && <polyline points={points(p25)} className="forecast-quartile" />}{p75.length > 1 && <polyline points={points(p75)} className="forecast-quartile" />}{actual.length > 1 && <polyline points={points(actual)} className="forecast-actual" />}{connectedP50.length > 1 && <polyline points={points(connectedP50)} fill="none" stroke={color} strokeWidth="2.2" vectorEffect="non-scaling-stroke" />}</svg><div className="chart-axis"><span>{label(first)}</span><span>ahora → {label(last)}</span></div></div>
}

function PredictionPanel({ plant, forecast, ccsForecast, status }) {
  if (status === 'loading') return <section className="prediction-panel"><DetailSkeleton compact /></section>
  if (status === 'error') return <section className="prediction-panel"><p className="eyebrow">Predicción</p><h3>Pronóstico no disponible</h3><p>La fuente externa no respondió. La telemetría observada se mantiene separada del pronóstico.</p></section>
  if (!forecast?.source) return <section className="prediction-panel"><p className="eyebrow">Predicción</p><h3>Sin modelo documentado</h3><p>{forecast?.reason || 'No hay un endpoint de predicción validado para esta central.'}</p></section>
  const future = forecast.points.filter((point) => new Date(point.at).getTime() >= Date.now()).slice(0, 24)
  const lead = future[0]
  return <section className="prediction-panel"><div className="prediction-heading"><div><p className="eyebrow">Predicción de caudal</p><h3>Observado + escenarios futuros</h3></div><span>Pronóstico · no telemetría</span></div>{lead ? <div className="prediction-main"><strong>{formatNumber.format(lead.value)}</strong><span>m³/s estimados · P50</span><small>{new Date(lead.at).toLocaleString('es-EC', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Guayaquil' })}</small></div> : <p>No hay puntos futuros publicados en la respuesta.</p>}<ForecastChart observed={Array.isArray(plant.flow) ? plant.flow : []} forecast={forecast} color={plant.color} /><p className="prediction-source">Fuente: {forecast.source}. La banda representa percentiles publicados por GEOGLOWS; requiere validación contra CELEC.</p>{ccsForecast && <div className="ccs-model"><span>Modelo CCS validado · horizonte 3 h</span><strong>{formatNumber.format(ccsForecast.value)} m³/s</strong><small>Emitido {new Date(ccsForecast.issuedAt).toLocaleString('es-EC', { timeStyle: 'short', timeZone: 'America/Guayaquil' })} · objetivo {new Date(ccsForecast.targetAt).toLocaleTimeString('es-EC', { timeStyle: 'short', timeZone: 'America/Guayaquil' })}</small><p>219.53·H0719 + 115.85·H0728 − 7.86·M1124(t−9) + 42.80·M5247(t−6) + 0.50·M5124(t−6) − 47.79</p></div>}</section>
}

function PredictionWorkbench({ plant, forecast, ccsForecast, status, fleet }) { const advice = buildOperationalAdvice({ plant, forecast, ccsForecast }); return <section className="models-workbench"><div className="detail-head"><div><p className="eyebrow">Laboratorio de escenarios</p><h2>{plant.name}</h2><span>Pronóstico separado de la telemetría observada</span></div><span className="plant-orb" style={{ background: plant.color }} /></div><PredictionPanel plant={plant} forecast={forecast} ccsForecast={ccsForecast} status={status} /><OperationalAgent advice={advice} fleet={fleet} /></section> }

function SourcesPanel() {
  return <section className="sources-panel">
    <p className="eyebrow">Transparencia de datos</p>
    <h2>Qué muestra cada fuente</h2>
    <div>
      <article><h3>CELEC · telemetría por central</h3><p>Fuente primaria para energía (MWh), unidades en línea, caudal (m³/s) y cota (m s. n. m.). Sus respuestas JSON/ORDS entregan series horarias con <code>valueedit</code>; un valor no publicado no se interpreta como cero.</p></article>
      <article><h3>CENACE · tablero nacional</h3><p>Contexto del SNI: demanda, distribuidoras, generación por tecnología e intercambios. El tablero entrega curvas de potencia en MW y producción en MWh/GWh; esta vista se actualiza aproximadamente cada 30 minutos y sus datos SCADA son preliminares.</p></article>
      <article><h3>GEOGLOWS e INAMHI · escenarios</h3><p>GEOGLOWS aporta un escenario hidrológico externo. INAMHI aporta los insumos hidrometeorológicos de los modelos. Ambos se presentan como pronóstico o entrada de cálculo, nunca como lectura observada de una central.</p></article>
      <article><h3>Predicción CCS · validación</h3><p>La ecuación de Coca Codo Sinclair a 3 horas combina niveles y lluvias con rezagos. Su backtest independiente (215 pares) obtuvo MAE de 38,63 m³/s y mejoró 28,6% frente a persistencia; sirve para tendencia de corto plazo, no para una cifra exacta.</p></article>
      <article><h3>Método y trazabilidad</h3><p>Los endpoints fueron identificados mediante ingeniería inversa del tráfico de las páginas oficiales con Chrome MCP. No son una API pública con contrato de desarrollador: se conserva siempre fuente, fecha de corte, unidad y limitación de cobertura.</p></article>
      <article><h3>Regla de lectura</h3><p>No se mezclan métricas de CELEC y CENACE sin etiquetarlas: MW mide potencia instantánea; MWh/GWh, energía acumulada. Las fechas, agregaciones y horarios de actualización son distintos entre fuentes.</p></article>
    </div>
    <p className="hint">Documentación y evidencia: <code>information/CELEC_ENDPOINTS.md</code>, <code>CENACE_ENDPOINTS.md</code>, <code>HIDROELECTRICAS_ECUADOR.md</code> y <code>PREDICTION_VALIDATION.md</code>.</p>
  </section>
}

const demandZones = [
  { id: 'eme', label: 'EMELNORTE', value: 120, type: 'company', points: '98,16 135,8 154,34 137,61 103,54 89,35' },
  { id: 'suc', label: 'CNEL SUCUMBÍOS', value: 110, type: 'cnel', points: '154,34 214,46 232,90 178,106 137,61' },
  { id: 'esm', label: 'CNEL ESMERALDAS', value: 122, type: 'cnel', points: '61,68 89,35 103,54 89,92 54,105 42,88' },
  { id: 'qui', label: 'E.E. QUITO', value: 591, type: 'company', points: '103,54 137,61 132,104 103,126 82,101 89,92' },
  { id: 'man', label: 'CNEL MANABÍ', value: 473, type: 'cnel', points: '42,88 54,105 82,101 72,142 39,153 26,118' },
  { id: 'sdo', label: 'CNEL SANTO DOMINGO', value: 155, type: 'cnel', points: '82,101 103,126 96,155 72,142' },
  { id: 'amb', label: 'E.E. AMBATO', value: 105, type: 'company', points: '103,126 132,104 145,145 120,172 96,155' },
  { id: 'lri', label: 'CNEL LOS RÍOS', value: 110, type: 'cnel', points: '39,153 72,142 96,155 86,198 51,207 33,181' },
  { id: 'gye', label: 'CNEL GUAYAQUIL', value: 1260, type: 'cnel', points: '51,207 86,198 105,220 94,246 61,242 43,225' },
  { id: 'glr', label: 'CNEL GUAYAS LOS RÍOS', value: 669, type: 'cnel', points: '86,198 120,172 143,205 130,241 105,220' },
  { id: 'rsu', label: 'E.E. REGIONAL SUR', value: 162, type: 'company', points: '105,220 130,241 121,289 82,307 61,272 61,242 94,246' },
  { id: 'oro', label: 'CNEL EL ORO', value: 331, type: 'cnel', points: '43,225 61,242 61,272 39,282 28,252' },
  { id: 'bol', label: 'CNEL BOLÍVAR', value: 15, type: 'cnel' },
  { id: 'cot', label: 'ELEPCO', value: 106, type: 'company' },
  { id: 'rio', label: 'E.E. RIOBAMBA', value: 60, type: 'company' },
  { id: 'sel', label: 'CNEL SANTA ELENA', value: 100, type: 'cnel' },
  { id: 'mil', label: 'CNEL MILAGRO', value: 251, type: 'cnel' },
  { id: 'csu', label: 'E.E. CENTRO SUR', value: 190, type: 'company' },
  { id: 'azo', label: 'E.E. AZOGUES', value: 22, type: 'company' },
]

function DemandPanel({ demand, status }) {
  const [selected, setSelected] = useState('gye')
  const zone = demandZones.find((item) => item.id === selected) || demandZones[0]
  const total = demand?.total || 0
  return <section className="demand-panel"><div className="demand-header"><div><p className="eyebrow">CENACE · demanda tiempo real</p><h2>Demanda nacional por distribuidora</h2><p>{demand?.date || 'Consultando CENACE…'} · actualización de la fuente cada 30 minutos</p></div><span className={`demand-status ${demand?.live ? 'live' : ''}`}>{status === 'loading' ? 'actualizando' : demand?.live ? 'CENACE en vivo' : 'última instantánea'}</span></div>{!demand && status === 'loading' ? <div className="chart-loading">Consultando demanda nacional…</div> : <div className="demand-layout"><aside className="demand-summary"><DemandMetric label="Demanda total" value={total} tone="total" /><DemandMetric label="Anterior" value={demand?.previous || 0} tone="previous" /><DemandMetric label="Demanda CNEL" value={demand?.cnel || 0} tone="cnel" /><DemandMetric label="Empresas eléctricas" value={demand?.companies || 0} tone="companies" /></aside><div className="ecuador-selector"><div className="map-caption"><strong>Demandas SNI (MW)</strong><span>Selecciona un área</span></div><svg viewBox="0 0 255 320" role="img" aria-label="Mapa interactivo del Ecuador por área de distribución"><g className="galapagos"><circle cx="22" cy="40" r="4" /><circle cx="35" cy="50" r="3" /><circle cx="18" cy="58" r="2" /></g>{demandZones.map((item) => <g key={item.id} className={`demand-zone ${item.type} ${selected === item.id ? 'selected' : ''}`} role="button" tabIndex="0" aria-label={`${item.label}, ${item.value} MW`} onClick={() => setSelected(item.id)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') setSelected(item.id) }}><polygon points={item.points} /><text x={item.points.split(' ')[0].split(',')[0]} y={Number(item.points.split(' ')[0].split(',')[1]) + 14}>{item.value}</text></g>)}</svg><div className="zone-detail"><span className={zone.type}>{zone.type === 'cnel' ? 'CNEL' : 'Empresa eléctrica'}</span><strong>{zone.label}</strong><b>{formatNumber.format(zone.value)} MW</b><small>{total ? `${formatNumber.format(zone.value / total * 100)}% de la demanda nacional` : '—'}</small></div><div className="demand-key"><span><i className="cnel" />CNEL</span><span><i className="company" />Empresas eléctricas</span></div></div><div className="demand-bars"><h3>Distribuidoras con mayor demanda</h3>{[...demandZones].sort((a, b) => b.value - a.value).slice(0, 7).map((item) => <button key={item.id} className={selected === item.id ? 'selected' : ''} onClick={() => setSelected(item.id)}><span>{item.label}</span><i><b style={{ width: `${Math.max(8, item.value / 1260 * 100)}%` }} /></i><strong>{formatNumber.format(item.value)} MW</strong></button>)}<p>Datos preliminares de SCADA, sujetos a revisión y validación por CENACE.</p></div></div>}</section>
}

function DemandMetric({ label, value, tone, note }) {
  return <article className={`demand-metric ${tone}`}>
    <span>{label}</span><strong>{formatNumber.format(value)} <small>MW</small></strong>{note && <em>{note}</em>}
  </article>
}

function CenaceProvinceMap({ onSelect }) {
  const selectProvince = (event) => {
    const group = event.target.closest?.('g[id]')
    const id = group?.id?.toLowerCase()
    if (demandZones.some((zone) => zone.id === id)) onSelect(id)
  }
  return <div className="cenace-map-host" onClick={selectProvince} dangerouslySetInnerHTML={{ __html: cenaceProvinceMap }} />
}

function DemandPanelReal({ demand, status }) {
  const [selected, setSelected] = useState('gye')
  const zone = demandZones.find((item) => item.id === selected) || demandZones[0]
  const total = demand?.total || 0
  const metricTabs = [
    { id: 'total', label: 'Demanda total', value: total, tone: 'total', note: 'Sistema Nacional Interconectado' },
    { id: 'cnel', label: 'Demanda CNEL', value: demand?.cnel || 0, tone: 'cnel', note: 'Áreas atendidas por CNEL EP' },
    { id: 'companies', label: 'Empresas eléctricas', value: demand?.companies || 0, tone: 'companies', note: 'Distribuidoras municipales y regionales' },
  ]
  return <section className="demand-panel"><div className="demand-header"><div><p className="eyebrow">CENACE · demanda tiempo real</p><h2>Demanda nacional por distribuidora</h2><p>{demand?.date || 'Consultando CENACE…'} · actualización de la fuente cada 30 minutos</p></div><span className={`demand-status ${demand?.live ? 'live' : ''}`}>{status === 'loading' ? 'actualizando' : demand?.live ? 'CENACE en vivo' : 'última instantánea'}</span></div>{!demand && status === 'loading' ? <div className="chart-loading">Consultando demanda nacional…</div> : <div className="demand-layout"><div className="demand-main"><div className="demand-summary demand-tabs" aria-label="Indicadores de demanda">{metricTabs.map((item) => <DemandMetric key={item.id} {...item} />)}</div><div className="ecuador-selector official-map"><div className="map-caption"><strong>Demanda nacional · {formatNumber.format(total)} MW</strong><span>Desglose por áreas oficiales de distribución</span></div><CenaceProvinceMap onSelect={setSelected} /><div className="zone-detail"><span className={zone.type}>{zone.type === 'cnel' ? 'CNEL' : 'Empresa eléctrica'}</span><strong>{zone.label}</strong><b>{formatNumber.format(zone.value)} MW</b><small>{total ? `${formatNumber.format(zone.value / total * 100)}% de la demanda nacional` : '—'}</small></div><div className="demand-key"><span><i className="cnel" />CNEL</span><span><i className="company" />Empresas eléctricas</span></div></div></div><div className="demand-bars"><h3>Distribuidoras con mayor demanda</h3>{[...demandZones].sort((a, b) => b.value - a.value).slice(0, 7).map((item) => <button key={item.id} className={selected === item.id ? 'selected' : ''} onClick={() => setSelected(item.id)}><span>{item.label}</span><i><b style={{ width: `${Math.max(8, item.value / 1260 * 100)}%` }} /></i><strong>{formatNumber.format(item.value)} MW</strong></button>)}<p>Mapa: geometría SVG oficial de CENACE. Datos preliminares de SCADA, sujetos a revisión y validación.</p></div></div>}</section>
  return <section className="demand-panel"><div className="demand-header"><div><p className="eyebrow">CENACE · demanda tiempo real</p><h2>Demanda nacional por distribuidora</h2><p>{demand?.date || 'Consultando CENACE…'} · actualización de la fuente cada 30 minutos</p></div><span className={`demand-status ${demand?.live ? 'live' : ''}`}>{status === 'loading' ? 'actualizando' : demand?.live ? 'CENACE en vivo' : 'última instantánea'}</span></div>{!demand && status === 'loading' ? <div className="chart-loading">Consultando demanda nacional…</div> : <div className="demand-layout"><aside className="demand-summary"><DemandMetric label="Demanda total" value={total} tone="total" /><DemandMetric label="Anterior" value={demand?.previous || 0} tone="previous" /><DemandMetric label="Demanda CNEL" value={demand?.cnel || 0} tone="cnel" /><DemandMetric label="Empresas eléctricas" value={demand?.companies || 0} tone="companies" /></aside><div className="ecuador-selector official-map"><div className="map-caption"><strong>Demandas SNI (MW)</strong><span>Áreas oficiales de distribución</span></div><CenaceProvinceMap onSelect={setSelected} /><div className="zone-detail"><span className={zone.type}>{zone.type === 'cnel' ? 'CNEL' : 'Empresa eléctrica'}</span><strong>{zone.label}</strong><b>{formatNumber.format(zone.value)} MW</b><small>{total ? `${formatNumber.format(zone.value / total * 100)}% de la demanda nacional` : '—'}</small></div><div className="demand-key"><span><i className="cnel" />CNEL</span><span><i className="company" />Empresas eléctricas</span></div></div><div className="demand-bars"><h3>Distribuidoras con mayor demanda</h3>{[...demandZones].sort((a, b) => b.value - a.value).slice(0, 7).map((item) => <button key={item.id} className={selected === item.id ? 'selected' : ''} onClick={() => setSelected(item.id)}><span>{item.label}</span><i><b style={{ width: `${Math.max(8, item.value / 1260 * 100)}%` }} /></i><strong>{formatNumber.format(item.value)} MW</strong></button>)}<p>Mapa: geometría SVG oficial de CENACE. Datos preliminares de SCADA, sujetos a revisión y validación.</p></div></div>}</section>
}

const hidroManagerDemoQuestion = 'En un escenario de El Niño con lluvias intensas y caudales altos durante varios días, ¿cómo debería cambiar el manejo coordinado de Coca Codo Sinclair, Mazar, Molino y Sopladora? Explica cuándo convendría conservar agua en embalses, cuándo priorizar centrales de pasada y qué riesgos de vertimiento, cota y red se deben validar.'
const hidroManagerDemoReply = 'En este escenario hipotético, aumenta la vigilancia de caudales y cotas para anticipar vertimientos. Mantén margen de regulación en Mazar y Molino mientras las condiciones sean inciertas; si los caudales altos se confirman y la red lo permite, prioriza el aporte de las centrales de pasada —incluida Coca Codo Sinclair— sin superar sus límites operativos. Revisa disponibilidad de unidades, restricciones de transmisión, cotas mínimas y máximas, y protocolos aguas abajo antes de cambiar el despacho. CENACE y los protocolos de seguridad deben validar cualquier decisión.'

function OperationalAgent({ advice, fleet = [] }) {
  const [question, setQuestion] = useState(hidroManagerDemoQuestion)
  const [conversation, setConversation] = useState([])
  const [asking, setAsking] = useState(false)
  const leaders = [...fleet].sort((a, b) => energyForPeriod(b.energy || [], 'day') - energyForPeriod(a.energy || [], 'day')).slice(0, 3)
  const fleetText = leaders.length ? leaders.map((plant) => `${plant.name}: ${formatNumber.format(energyForPeriod(plant.energy || [], 'day'))} MWh`).join(' · ') : 'Sin lecturas consolidadas todavía'
  const answerScenario = async (event) => {
    event.preventDefault()
    const prompt = question.trim()
    if (!prompt) return
    setAsking(true); setQuestion(''); setConversation((current) => [...current, { role: 'user', text: prompt }])
    try {
      const answer = await askHidroManager({ question: prompt, advice, fleet: fleet.map((plant) => ({ name: plant.name, energyMwh: energyForPeriod(plant.energy || [], 'day'), capacityMw: plant.capacityMw })) })
      setConversation((current) => [...current, { role: 'assistant', text: answer }])
    } catch (error) {
      await new Promise((resolve) => setTimeout(resolve, 1800))
      setConversation((current) => [...current, { role: 'assistant', text: hidroManagerDemoReply, demo: true }])
    } finally {
      setAsking(false)
    }
  }
  return <section className="agent-panel agent-chat"><div className="agent-heading"><div><p className="eyebrow">HidroManager · seguimiento con IA</p><h3>{advice.available ? advice.priority : 'Esperando señales del modelo'}</h3></div>{advice.available && <span>{advice.confidence}% confianza</span>}</div><div className="chat-thread"><div className="chat-message system"><b>Estado del parque</b><p>{fleetText}</p></div>{advice.available && <div className="chat-message assistant"><b>Recomendación operativa</b><p>{advice.recommendation}</p><small>Horizonte {advice.horizon} · {advice.source}{advice.change !== null && ` · ${advice.change > 0 ? '+' : ''}${advice.change}% estimado`}</small></div>}{conversation.map((message, index) => <div key={`${message.role}-${index}-${message.text.slice(0, 18)}`} className={`chat-message ${message.role}`}><b>{message.role === 'user' ? 'Operador' : 'HidroManager · escenario exploratorio'}</b><p>{message.text}</p></div>)}{asking && <div className="chat-message assistant agent-typing" aria-live="polite"><b>HidroManager está analizando</b><p><i /><i /><i /></p></div>}</div>{advice.available && <div className="scenario-grid"><span><small>Peor caso P10</small><strong>{formatNumber.format(advice.p10)} m³/s</strong></span><span><small>Central P50</small><strong>{formatNumber.format(advice.p50)} m³/s</strong></span><span><small>Mejor caso P90</small><strong>{formatNumber.format(advice.p90)} m³/s</strong></span></div>}<form className="scenario-question" onSubmit={answerScenario}><textarea rows="3" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Pregunta un escenario hidrológico" aria-label="Pregunta a HidroManager sobre un escenario hidrológico" /><button type="submit" disabled={asking}>{asking ? 'Consultando…' : 'Preguntar a HidroManager'}</button></form><p className="agent-caveat">Escenarios y recomendaciones orientativos: no son pronósticos climáticos ni instrucciones de despacho; confirma con CENACE y protocolos de embalse.</p></section>
}

function DesignPicker({ value, onChange, compact = false }) { return <label className={`design-picker ${compact ? 'compact' : ''}`}><span>{compact ? 'Diseño' : 'Explorar diseño'}</span><select id={compact ? 'dashboard-design' : 'page-design'} name="design" value={value} onChange={(event) => onChange(event.target.value)} aria-label="Selector de diseño">{designs.map((design) => <option key={design.id} value={design.id}>{design.label}</option>)}</select></label> }

function ConfigurationNotice({ design, onDesign }) { return <main className={`page design-${design}`}><DesignPicker value={design} onChange={onDesign} /><section className="card configuration"><span className="eyebrow">Falta configuración</span><h1>Conecta Supabase</h1><p>Copia <code>.env.example</code> como <code>.env.local</code> y añade la URL y la clave publicable de tu proyecto.</p><p className="hint">Encuéntralas en Supabase Dashboard → Project Settings → API. No uses una clave <code>service_role</code> en esta app.</p></section></main> }
