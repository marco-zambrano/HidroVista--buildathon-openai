import { useEffect, useState } from 'react'
import { isSupabaseConfigured, supabase } from './lib/supabase'

const initialForm = { email: '', password: '' }

export default function App() {
  const [mode, setMode] = useState('login')
  const [form, setForm] = useState(initialForm)
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(isSupabaseConfigured)
  const [submitting, setSubmitting] = useState(false)
  const [message, setMessage] = useState(null)

  useEffect(() => {
    if (!supabase) return undefined

    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setLoading(false)
    })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
      setLoading(false)
    })

    return () => listener.subscription.unsubscribe()
  }, [])

  function switchMode(nextMode) {
    setMode(nextMode)
    setMessage(null)
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setMessage(null)

    if (!supabase) {
      setMessage({ type: 'error', text: 'Configura las variables de entorno de Supabase antes de continuar.' })
      return
    }

    setSubmitting(true)
    const email = form.email.trim()
    const password = form.password
    const result = mode === 'login'
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin },
        })

    setSubmitting(false)

    if (result.error) {
      setMessage({ type: 'error', text: result.error.message })
      return
    }

    if (mode === 'register' && !result.data.session) {
      setMessage({ type: 'success', text: 'Revisa tu correo para confirmar la cuenta antes de iniciar sesión.' })
      return
    }

    setForm(initialForm)
  }

  async function handleSignOut() {
    setSubmitting(true)
    const { error } = await supabase.auth.signOut()
    setSubmitting(false)
    if (error) setMessage({ type: 'error', text: error.message })
  }

  if (!isSupabaseConfigured) {
    return <ConfigurationNotice />
  }

  if (loading) {
    return <main className="page"><p className="loading">Comprobando sesión…</p></main>
  }

  if (session) {
    return (
      <main className="page">
        <section className="card signed-in">
          <span className="eyebrow">Sesión activa</span>
          <h1>¡Bienvenido!</h1>
          <p>Has iniciado sesión como <strong>{session.user.email}</strong>.</p>
          <button className="button" onClick={handleSignOut} disabled={submitting}>
            {submitting ? 'Cerrando sesión…' : 'Cerrar sesión'}
          </button>
        </section>
      </main>
    )
  }

  const isLogin = mode === 'login'
  return (
    <main className="page">
      <section className="card">
        <span className="eyebrow">Supabase Auth</span>
        <h1>{isLogin ? 'Bienvenido de vuelta' : 'Crea tu cuenta'}</h1>
        <p className="intro">{isLogin ? 'Inicia sesión para continuar.' : 'Regístrate con tu correo electrónico.'}</p>

        <div className="tabs" role="tablist" aria-label="Autenticación">
          <button className={isLogin ? 'tab active' : 'tab'} onClick={() => switchMode('login')} type="button">Iniciar sesión</button>
          <button className={!isLogin ? 'tab active' : 'tab'} onClick={() => switchMode('register')} type="button">Crear cuenta</button>
        </div>

        <form onSubmit={handleSubmit}>
          <label htmlFor="email">Correo electrónico</label>
          <input id="email" type="email" autoComplete="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required placeholder="tu@correo.com" />
          <label htmlFor="password">Contraseña</label>
          <input id="password" type="password" autoComplete={isLogin ? 'current-password' : 'new-password'} minLength="6" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required placeholder="Mínimo 6 caracteres" />
          {message && <p className={`message ${message.type}`} role="status">{message.text}</p>}
          <button className="button" type="submit" disabled={submitting}>
            {submitting ? 'Un momento…' : isLogin ? 'Iniciar sesión' : 'Crear cuenta'}
          </button>
        </form>
      </section>
    </main>
  )
}

function ConfigurationNotice() {
  return (
    <main className="page">
      <section className="card configuration">
        <span className="eyebrow">Falta configuración</span>
        <h1>Conecta Supabase</h1>
        <p>Copia <code>.env.example</code> como <code>.env.local</code> y añade la URL y la clave publicable de tu proyecto.</p>
        <p className="hint">Encuéntralas en Supabase Dashboard → Project Settings → API. No uses una clave <code>service_role</code> en esta app.</p>
      </section>
    </main>
  )
}
