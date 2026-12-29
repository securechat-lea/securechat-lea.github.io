import { useEffect, useState } from 'react'
import { supabase } from './supabase.js'
import { toPhone, call, Field } from './shared.jsx'
import Members from './Members.jsx'
import ProfileSettings from './ProfileSettings.jsx'
import Appearance from './Theme.jsx'
import AutoDelete from './AutoDelete.jsx'
import Notifications from './Notifications.jsx'
import { disablePush } from './push.js'
import { clearDrafts } from './Extras.jsx'

// Runs a server request and shows the code it returns
function useCode() {
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  async function request(body, label) {
    setError('')
    setResult(null)
    try {
      const data = await call(body)
      setResult({ label, code: data.code ?? data.recovery })
    } catch (e) { setError(e.message) }
  }
  const view = <>
    {result && <><p>{result.label}</p><output>{result.code}</output></>}
    {error && <p role="alert">{error}</p>}
  </>
  return { request, view, setError }
}

export function MembersPanel({ userId }) {
  const [owner, setOwner] = useState(false)
  const [phone, setPhone] = useState('')
  const { request, view, setError } = useCode()

  useEffect(() => {
    supabase.from('profiles').select('is_owner').eq('id', userId).maybeSingle()
      .then(({ data }) => setOwner(!!data?.is_owner))
  }, [userId])

  function invite(kind, label) {
    const number = toPhone(phone)
    if (!number) return setError('Enter a 10-digit phone number.')
    request({ action: 'invite', kind, phone: number }, label)
  }

  return (
    <section>
      <h1 className="heading">Members</h1>
      <Field label="Member’s phone number" type="tel" value={phone}
        onChange={(e) => setPhone(e.target.value)} />
      <button onClick={() => invite('join',
        `Text this invite code and ${window.location.origin} to them. It lasts 7 days.`)}>
        Create invite
      </button>
      {owner && <button className="quiet" onClick={() => invite('recovery',
        'Give them this reset code. They choose “Reset password”.')}>
        Create password reset code
      </button>}
      {view}
      <Members userId={userId} isOwner={owner} />
    </section>
  )
}

export function SettingsPanel({ userId }) {
  const [note, setNote] = useState('')
  const { request, view } = useCode()

  async function addPasskey() {
    const { error } = await supabase.auth.registerPasskey()
    setNote(error ? error.message : 'Passkey saved.')
  }

  return (
    <section>
      <h1 className="heading">Settings</h1>
      <details>
        <summary>Profile</summary>
        <section><ProfileSettings userId={userId} part="profile" /></section>
      </details>
      <details>
        <summary>Appearance</summary>
        <section><Appearance /></section>
      </details>
      <details>
        <summary>Privacy and security</summary>
        <section>
          <ProfileSettings userId={userId} part="privacy" />
          <AutoDelete userId={userId} />
          <button onClick={addPasskey}>Set up a passkey</button>
          {note && <small role="status">{note}</small>}
          <button className="quiet" onClick={() => request({ action: 'recovery_code' },
            'Save this new recovery code now. Older ones no longer work.')}>
            Get my recovery code
          </button>
          {view}
        </section>
      </details>
      <details>
        <summary>Notifications</summary>
        <section><Notifications /></section>
      </details>
      <button className="quiet" onClick={async () => {
        await disablePush().catch(() => {})
        clearDrafts()
        await supabase.auth.signOut({ scope: 'local' })
      }}>Sign out</button>
    </section>
  )
}
