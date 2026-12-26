import { useEffect, useState } from 'react'
import { supabase } from './supabase.js'
import './auth.css'

function toPhone(input) {
  let digits = input.replace(/\D/g, '')
  if (digits.length === 11 && digits.startsWith('1')) digits = digits.slice(1)
  return digits.length === 10 ? `+1${digits}` : null
}

function SignIn() {
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    const number = toPhone(phone)
    if (!number) return setError('Enter a 10-digit phone number.')
    setBusy(true)
    setError('')
    const { error } = await supabase.auth.signInWithPassword({ phone: number, password })
    if (error) setError(error.message)
    setBusy(false)
  }

  return (
    <form onSubmit={submit}>
      <label>
        Phone number
        <input type="tel" autoComplete="username" value={phone}
          onChange={(e) => setPhone(e.target.value)} required />
      </label>
      <label>
        Password
        <input type="password" autoComplete="current-password" value={password}
          onChange={(e) => setPassword(e.target.value)} required />
      </label>
      {error && <p role="alert">{error}</p>}
      <button disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
  )
}

function Home({ userId }) {
  const [status, setStatus] = useState('Loading…')

  useEffect(() => {
    supabase.from('profiles').select('display_name, is_owner').eq('id', userId).maybeSingle()
      .then(({ data, error }) => {
        if (error) setStatus(`Couldn’t load your profile: ${error.message}`)
        else if (!data) setStatus('This account doesn’t have access.')
        else setStatus(`Signed in as ${data.display_name}${data.is_owner ? ' (owner)' : ''}.`)
      })
  }, [userId])

  return (
    <section>
      <p>{status}</p>
      <button onClick={() => supabase.auth.signOut({ scope: 'local' })}>Sign out</button>
    </section>
  )
}

export default function App() {
  const [session, setSession] = useState(undefined)

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => data.subscription.unsubscribe()
  }, [])

  return (
    <main className="screen">
      <header>
        <h1>Secure Chat</h1>
        <p>A private chat for invited people.</p>
      </header>
      {session === undefined ? <p>Loading…</p>
        : session ? <Home userId={session.user.id} />
        : <SignIn />}
    </main>
  )
}
