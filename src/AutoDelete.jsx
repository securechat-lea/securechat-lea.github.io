import { useEffect, useState } from 'react'
import { supabase } from './supabase.js'

// Removes your expired files, then their messages
export async function cleanUp() {
  const { data, error } = await supabase.rpc('my_expired_files')
  if (error) return
  if (data.length) {
    const result = await supabase.storage.from('attachments').remove(data)
    if (result.error) return
  }
  await supabase.rpc('purge_expired', { removed: data })
}

export default function AutoDelete({ userId }) {
  const [days, setDays] = useState('')
  const [note, setNote] = useState('')

  useEffect(() => {
    supabase.from('profiles').select('auto_delete_days').eq('id', userId).single()
      .then(({ data }) => setDays(data?.auto_delete_days ?? ''))
  }, [userId])

  async function change(value) {
    const { error } = await supabase.from('profiles')
      .update({ auto_delete_days: value ? Number(value) : null }).eq('id', userId)
    if (error) return setNote(error.message)
    setDays(value)
    setNote('Saved. This applies to messages you send from now on.')
  }

  return (
    <label>
      Auto-delete my messages
      <select value={days} onChange={(e) => change(e.target.value)}>
        <option value="">Keep forever</option>
        <option value="1">After 1 day</option>
        <option value="7">After 7 days</option>
        <option value="30">After 30 days</option>
      </select>
      {note && <small>{note}</small>}
    </label>
  )
}
