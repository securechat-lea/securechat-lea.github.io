import { supabase } from './supabase.js'
import { notify } from './push.js'

export const draftKey = (id) => `draft:${id}`
export function readDraft(id) {
  try { return localStorage.getItem(draftKey(id)) ?? '' } catch { return '' }
}
export function saveDraft(id, text) {
  try {
    if (text) localStorage.setItem(draftKey(id), text)
    else localStorage.removeItem(draftKey(id))
  } catch { /* drafts are optional */ }
}
export function clearDrafts() {
  try {
    Object.keys(localStorage).filter((k) => k.startsWith('draft:'))
      .forEach((k) => localStorage.removeItem(k))
  } catch { /* nothing stored */ }
}

export const findMentions = (text, members) =>
  members.filter((p) => text.includes(`@${p.display_name}`)).map((p) => p.id)

// Highlights @names inside a message
export function withMentions(body, members) {
  const names = members.map((p) => `@${p.display_name}`)
    .sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  if (!names.length) return body
  return body.split(new RegExp(`(${names.join('|')})`))
    .map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))
}

async function forward(message, chatId) {
  let path = null
  if (message.file_path) {
    path = `${chatId}/${crypto.randomUUID()}`
    const copy = await supabase.storage.from('attachments').copy(message.file_path, path)
    if (copy.error) throw copy.error
  }
  const { error } = await supabase.from('messages').insert({
    conversation_id: chatId, body: message.body, forwarded: true,
    file_path: path, file_name: message.file_name, file_type: message.file_type,
  })
  if (error) throw error
  notify(chatId)
}

export function Forward({ message, targets, onDone, onError }) {
  return (
    <div className="actions forward">
      <strong>Forward to</strong>
      {targets.map((t) => (
        <button key={t.id} type="button" onClick={async (e) => {
          e.currentTarget.disabled = true
          try {
            await forward(message, t.id)
            onDone(t.name)
          } catch (error) { onError(`Not forwarded: ${error.message}`) }
        }}>{t.name}</button>
      ))}
      <button type="button" className="quiet" onClick={() => onDone()}>Cancel</button>
    </div>
  )
}

export function Mute({ chatId, until, onChanged }) {
  const muted = until && new Date(until) > new Date()
  return (
    <select aria-label="Notifications for this chat" value={muted ? 'muted' : ''}
      onChange={async (e) => {
        const hours = e.target.value === 'on' ? null : Number(e.target.value)
        await supabase.rpc('set_mute', { chat: chatId, hours })
        onChanged()
      }}>
      {muted ? <><option value="muted">Muted</option><option value="on">Unmute</option></>
        : <option value="">Notifications on</option>}
      <option value="8">Mute for 8 hours</option>
      <option value="168">Mute for 1 week</option>
      <option value="876000">Mute always</option>
    </select>
  )
}
