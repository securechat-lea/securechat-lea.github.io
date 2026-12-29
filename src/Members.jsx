import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase.js'
import { confirmDialog } from './dialog.js'
import Avatar from './Avatar.jsx'

export default function Members({ userId, isOwner }) {
  const [people, setPeople] = useState([])
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('profiles')
      .select('id, display_name, avatar_path, invited_by, is_owner, removed_at').order('display_name')
    if (error) return setError(error.message)
    setPeople(data)
  }, [])
  useEffect(() => { load() }, [load])

  async function remove(person) {
    if (!await confirmDialog(`Remove ${person.display_name}? They will lose access.`)) return
    setError('')
    const { data, error } = await supabase.functions.invoke('accounts',
      { body: { action: 'remove', target: person.id } })
    if (error || data.error) return setError(data?.error ?? 'Couldn’t reach the server.')
    load()
  }

  const nameOf = (id) => people.find((p) => p.id === id)?.display_name

  return (
    <>
      <h2>Everyone here</h2>
      {people.filter((p) => !p.removed_at).map((p) => (
        <div key={p.id} className="member">
          <Avatar path={p.avatar_path} name={p.display_name} />
          <span>
            {p.display_name}
            <small>{p.is_owner ? 'Owner' : `Invited by ${nameOf(p.invited_by) ?? 'unknown'}`}</small>
          </span>
          {isOwner && p.id !== userId &&
            <button type="button" className="quiet" onClick={() => remove(p)}>Remove</button>}
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
    </>
  )
}
