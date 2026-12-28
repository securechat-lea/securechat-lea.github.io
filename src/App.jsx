import { useEffect, useState } from 'react'
import { supabase } from './supabase.js'
import './auth.css'
import { disablePush } from './push.js'
import Notifications from './Notifications.jsx'
import ThemePicker from './Theme.jsx'
import Members from './Members.jsx'
import ProfileSettings from './ProfileSettings.jsx'
import { useHeartbeat } from './status.js'
import Chats from './Chat.jsx'
import AutoDelete, { cleanUp } from './AutoDelete.jsx'

function toPhone(input) {
  let digits = input.replace(/\D/g, '')
  if (digits.length === 11 && digits.startsWith('1')) digits = digits.slice(1)
  return digits.length === 10 ? `+1${digits}` : null
}

async function call(body) {
  const { data, error } = await supabase.functions.invoke('accounts', { body })
  if (error) throw new Error('Couldn’t reach the server. Try again.')
  if (data.error) throw new Error(data.error)
  return data
}

function Field({ label, ...props }) {
  return (
    <label>
      {label}
      <input required {...props} />
    </label>
  )
}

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

function Home({ userId }) {
  const [me, setMe] = useState(null)
  const [status, setStatus] = useState('Loading…')
  const [phone, setPhone] = useState('')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    supabase.from('profiles').select('display_name, is_owner').eq('id', userId).maybeSingle()
      .then(({ data, error }) => {
        setMe(data)
        if (error) setStatus(`Couldn’t load your profile: ${error.message}`)
        else if (!data) setStatus('This account doesn’t have access.')
        else setStatus(`Signed in as ${data.display_name}${data.is_owner ? ' (owner)' : ''}.`)
      })
  }, [userId])

  async function request(body, label) {
    setError('')
    setResult(null)
    if (body.action === 'invite' && !body.phone) return setError('Enter a 10-digit phone number.')
    try {
      const data = await call(body)
      setResult({ label, code: data.code ?? data.recovery })
    } catch (e) { setError(e.message) }
  }

  async function addPasskey() {
    setError('')
    setResult(null)
    const { error } = await supabase.auth.registerPasskey()
    if (error) setError(error.message)
    else setStatus('Passkey saved. You can use it the next time you sign in.')
  }

  const invite = (kind, label) =>
    request({ action: 'invite', kind, phone: toPhone(phone) }, label)

  return (
    <section>
      <p>{status}</p>
      {me && <>
        <ProfileSettings userId={userId} />
        <AutoDelete userId={userId} />
        <Notifications />
        <ThemePicker />
        <button onClick={addPasskey}>Set up a passkey</button>
        <Field label="Member’s phone number" type="tel" value={phone}
          onChange={(e) => setPhone(e.target.value)} />
        <button onClick={() => invite('join',
          `Text this invite code and ${window.location.origin} to them. It lasts 7 days.`)}>
          Create invite
        </button>
        {me.is_owner && <button className="quiet" onClick={() => invite('recovery',
          'Give them this reset code. They choose “Reset password”.')}>
          Create password reset code
        </button>}
        <button className="quiet" onClick={() => request({ action: 'recovery_code' },
          'Your new recovery code. Save it now; older ones no longer work.')}>
          Get my recovery code
        </button>
      </>}
      {result && <><p>{result.label}</p><output>{result.code}</output></>}
      {error && <p role="alert">{error}</p>}
      {me && <Members userId={userId} isOwner={me.is_owner} />}
      <button onClick={async () => {
        await disablePush().catch(() => {})
        await supabase.auth.signOut({ scope: 'local' })
      }}>Sign out</button>
    </section>
  )
}

function Main({ userId }) {
  const [view, setView] = useState('chats')
  useEffect(() => { cleanUp() }, [])
  useHeartbeat()
  const tabs = (
      <nav>
        <button className={view === 'chats' ? '' : 'quiet'}
          onClick={() => setView('chats')}>Chats</button>
        <button className={view === 'account' ? '' : 'quiet'}
          onClick={() => setView('account')}>Account</button>
      </nav>
  )
  return <Chats userId={userId} tabs={tabs}
    account={view === 'account' ? <Home userId={userId} /> : null} />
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
        <h1>Secure Chat</h1>
        <p>A private chat for invited people.</p>
      </header>}
      {session === undefined ? <p>Loading…</p>
        : session ? <Main key={session.user.id} userId={session.user.id} />
        : <SignIn />}
    </main>
  )
}
