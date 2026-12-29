import { useEffect, useState } from 'react'
import { supabase } from './supabase.js'
import { confirmDialog } from './dialog.js'

export default function GroupInfo({ chat, userId, people, onChanged }) {
  const [creator, setCreator] = useState(null)
  const [name, setName] = useState(chat.title ?? '')
  const [adding, setAdding] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    supabase.from('conversations').select('created_by').eq('id', chat.id).single()
      .then(({ data }) => setCreator(data?.created_by))
  }, [chat.id, chat.member_ids.length])

  const active = people.filter((p) => !p.removed_at)
  const members = active.filter((p) => chat.member_ids.includes(p.id))
  const others = active.filter((p) => !chat.member_ids.includes(p.id))

  async function manage(action, extra) {
    setError('')
    const { error } = await supabase.rpc('manage_group', { chat: chat.id, action, ...extra })
    if (error) return setError(error.message)
    onChanged()
  }

  async function deleteGroup() {
    if (!await confirmDialog('Delete this group and its files for everyone? This can’t be undone.')) return
    setError('')
    const { data, error } = await supabase.functions.invoke('accounts',
      { body: { action: 'delete_group', chat: chat.id } })
    if (error || data.error) return setError(data?.error ?? 'Couldn’t reach the server.')
    onChanged()
  }

  async function leave() {
    // The last person out deletes the group
    if (members.length === 1) return deleteGroup()
    if (await confirmDialog('Leave this group? You will lose access to its messages.')) manage('leave')
  }

  return (
    <div className="group-info">
      <input aria-label="Group name" placeholder="Group name" maxLength={60}
        value={name} onChange={(e) => setName(e.target.value)} />
      <button type="button" onClick={() => manage('rename', { new_title: name })}>Rename</button>
      {members.map((p) => (
        <div key={p.id} className="member">
          <span>{p.display_name}{p.id === creator && ' (creator)'}</span>
          {p.id !== userId && p.id !== creator &&
            <button type="button" className="quiet" onClick={async () => {
              if (await confirmDialog(`Remove ${p.display_name} from the group?`)) {
                manage('remove', { person: p.id })
              }
            }}>Remove</button>}
        </div>
      ))}
      {others.length > 0 && <>
        <select aria-label="Person to add" value={adding}
          onChange={(e) => setAdding(e.target.value)}>
          <option value="">Choose a person to add</option>
          {others.map((p) => <option key={p.id} value={p.id}>{p.display_name}</option>)}
        </select>
        <button type="button" disabled={!adding}
          onClick={() => { manage('add', { person: adding }); setAdding('') }}>Add</button>
      </>}
      <button type="button" className="quiet" onClick={leave}>Leave group</button>
      {creator === userId &&
        <button type="button" className="quiet" onClick={deleteGroup}>
          Delete group for everyone
        </button>}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
