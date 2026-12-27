import { useEffect, useState } from 'react'
import { enablePush, disablePush, isPushOn, testNotification } from './push.js'

export default function Notifications() {
  const [on, setOn] = useState(false)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')

  async function run(task) {
    setBusy(true)
    setError('')
    try { await task() } catch (e) { setError(e.message) }
    setBusy(false)
  }

  useEffect(() => { run(async () => setOn(await isPushOn())) }, [])

  return (
    <>
      <label className="pick">
        <input type="checkbox" role="switch" checked={on} disabled={busy}
          onChange={() => run(async () => {
            await (on ? disablePush() : enablePush())
            setOn(!on)
          })} />
        Notifications on this device: {on ? 'On' : 'Off'}
      </label>
      {on && <button type="button" className="quiet"
        onClick={() => run(testNotification)}>Show a test notification</button>}
      {error && <p role="alert">{error}</p>}
    </>
  )
}
