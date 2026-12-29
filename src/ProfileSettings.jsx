import { useEffect, useState } from 'react'
import { supabase } from './supabase.js'
import Avatar from './Avatar.jsx'

const check = ({ error }) => { if (error) throw error }

// Crops the middle square and shrinks it
async function square(file) {
  const image = await createImageBitmap(file)
  const side = Math.min(image.width, image.height)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  canvas.getContext('2d').drawImage(image, (image.width - side) / 2,
    (image.height - side) / 2, side, side, 0, 0, 256, 256)
  return new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.85))
}

export default function ProfileSettings({ userId, part }) {
  const [name, setName] = useState('')
  const [path, setPath] = useState(null)
  const [sharing, setSharing] = useState(true)
  const [note, setNote] = useState('')

  useEffect(() => {
    supabase.from('profiles').select('display_name, avatar_path').eq('id', userId).single()
      .then(({ data }) => {
        setName(data?.display_name ?? '')
        setPath(data?.avatar_path ?? null)
      })
    supabase.from('user_status').select('sharing').eq('user_id', userId).maybeSingle()
      .then(({ data }) => setSharing(data?.sharing ?? true))
  }, [userId])

  async function run(task) {
    setNote('')
    try {
      await task()
      setNote('Saved.')
    } catch (e) {
      setNote(e.message)
    }
  }

  const save = async (values) => check(
    await supabase.from('profiles').update(values).eq('id', userId))

  async function setPhoto(file) {
    const next = file ? `${userId}/${crypto.randomUUID()}.jpg` : null
    if (next) {
      check(await supabase.storage.from('avatars')
        .upload(next, await square(file), { contentType: 'image/jpeg' }))
    }
    await save({ avatar_path: next })
    if (path) await supabase.storage.from('avatars').remove([path])
    setPath(next)
  }

  return (
    <>
      {part === 'profile' && <>
      <div className="profile">
        <Avatar path={path} name={name} />
        <label>
          Change photo
          <input type="file" accept="image/*" onChange={(e) => {
            const file = e.target.files[0]
            e.target.value = ''
            if (file) run(() => setPhoto(file))
          }} />
        </label>
      </div>
      {path && <button type="button" className="quiet"
        onClick={() => run(() => setPhoto(null))}>Remove photo</button>}
      <label>
        Your name
        <input maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <button type="button" disabled={!name.trim()}
        onClick={() => run(() => save({ display_name: name.trim() }))}>Save name</button>
      </>}
      {part === 'privacy' && <label className="pick">
        <input type="checkbox" role="switch" checked={sharing}
          onChange={(e) => {
            const enabled = e.target.checked
            run(async () => {
              check(await supabase.rpc('set_sharing', { enabled }))
              setSharing(enabled)
              window.dispatchEvent(new Event('sharing-changed'))
            })
          }} />
        Show online status and typing
      </label>}
      {note && <small role="status">{note}</small>}
    </>
  )
}
