import { useEffect, useState } from 'react'
import { supabase } from './supabase.js'
import './auth.css'
import './Theme.jsx'
import Icon from './Icons.jsx'
import { toPhone, call, Field } from './shared.jsx'
import { MembersPanel, SettingsPanel } from './Panels.jsx'
import './design.css'
import { useHeartbeat } from './status.js'
import Chats from './Chat.jsx'
import { cleanUp } from './AutoDelete.jsx'

const titles = { signin: 'Sign in', join: 'Join with invite', recover: 'Reset password' }

function SignIn() {
  const [mode, setMode] = useState('signin')
  const [values, setValues] = useState({ phone: '', name: '', code: '', password: '' })
  const [recovery, setRecovery] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const bind = (key) => ({
    value: values[key],
    onChange: (e) => setValues({ ...values, [key]: e.target.value }),
  })

  async function signIn() {
    const { error } = await supabase.auth.signInWithPassword(
      { phone: toPhone(values.phone), password: values.password })
    if (error) throw error
  }

  async function run(task) {
    setBusy(true)
    setError('')
    try { await task() } catch (e) { setError(e.message) }
    setBusy(false)
  }

  function submit(event) {
    event.preventDefault()
    const phone = toPhone(values.phone)
    if (!phone) return setError('Enter a 10-digit phone number.')
    run(async () => {
      if (mode === 'signin') return signIn()
      const data = await call({ ...values, action: mode, phone })
      setRecovery(data.recovery)
    })
  }

  if (recovery) {
    return (
      <section>
        <p>Save this recovery code somewhere safe. It’s shown only once.</p>
        <output>{recovery}</output>
        {error && <p role="alert">{error}</p>}
        <button disabled={busy} onClick={() => run(signIn)}>I saved it, sign me in</button>
      </section>
    )
  }

  return (
    <form onSubmit={submit}>
      <Field label="Phone number" type="tel" autoComplete="username" {...bind('phone')} />
      {mode !== 'signin' &&
        <Field label={mode === 'join' ? 'Invite code' : 'Recovery code'} {...bind('code')} />}
      {mode === 'join' && <Field label="Your name" maxLength={40} {...bind('name')} />}
      <Field label={mode === 'signin' ? 'Password' : 'New password (12+ characters)'}
        type="password" minLength={mode === 'signin' ? undefined : 12}
        autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
        {...bind('password')} />
      {error && <p role="alert">{error}</p>}
      <button disabled={busy}>{busy ? 'Please wait…' : titles[mode]}</button>
      {mode === 'signin' && <button type="button" className="quiet" disabled={busy}
        onClick={() => run(async () => {
          const { error } = await supabase.auth.signInWithPasskey()
          if (error) throw error
        })}>
        Sign in with passkey
      </button>}
      {Object.keys(titles).filter((m) => m !== mode).map((m) => (
        <button key={m} type="button" className="quiet"
          onClick={() => { setMode(m); setError('') }}>
          {titles[m]}
        </button>
      ))}
    </form>
  )
}

function Main({ userId }) {
  const [view, setView] = useState('chats')
  useEffect(() => { cleanUp() }, [])
  useHeartbeat()
  const tabs = (
    <nav>
      {[['chats', 'chat', 'Chats'], ['members', 'users', 'Members'], ['settings', 'gear', 'Settings']]
        .map(([id, icon, label]) => (
          <button key={id} className={view === id ? 'on' : ''} onClick={() => setView(id)}>
            <Icon name={icon} />{label}
          </button>
        ))}
    </nav>
  )
  const panel = view === 'members' ? <MembersPanel userId={userId} />
    : view === 'settings' ? <SettingsPanel userId={userId} /> : null
  return <Chats userId={userId} tabs={tabs} account={panel} />
}

export default function App() {
  const [session, setSession] = useState(undefined)

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => data.subscription.unsubscribe()
  }, [])

  return (
    <main className={session ? 'screen wide' : 'screen'}>
      {!session && <header>
        <div className="logo"><Icon name="lock" size={44} /></div>
        <h1>Secure Chat</h1>
        <p>Just your people.</p>
      </header>}
      {session === undefined ? <p>Loading…</p>
        : session ? <Main key={session.user.id} userId={session.user.id} />
        : <SignIn />}
    </main>
  )
}
