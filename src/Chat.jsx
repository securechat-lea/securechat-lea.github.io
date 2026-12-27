import { useCallback, useState } from 'react'
import { supabase } from './supabase.js'
import './chat.css'
import './layout.css'
import { useLive } from './live.js'
import Thread from './Thread.jsx'

export default function Chats({ userId, tabs, account }) {
  const [people, setPeople] = useState([])
  const [chats, setChats] = useState([])
  const [openId, setOpenId] = useState(null)
  const [picked, setPicked] = useState(null) // null means the picker is closed
  const [title, setTitle] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const [p, c] = await Promise.all([
      supabase.from('profiles').select('id, display_name, removed_at').order('display_name'),
      supabase.from('conversations')
        .select('id, is_group, title, conversation_members(user_id)')
        .order('created_at', { ascending: false }),
    ])
    const failed = p.error || c.error
    if (failed) return setError(failed.message)
    setPeople(p.data)
    setChats(c.data)
  }, [])
  useLive('conversation_members', null, load)

  const nameOf = (id) => people.find((p) => p.id === id)?.display_name ?? 'Member'
  const chatName = (chat) => chat.title || chat.conversation_members
    .filter((m) => m.user_id !== userId).map((m) => nameOf(m.user_id)).join(', ')

  async function start() {
    setError('')
    const { data, error } = await supabase.rpc('start_chat',
      { others: picked, chat_title: picked.length > 1 ? title.trim() || null : null })
    if (error) return setError(error.message)
    await load()
    setPicked(null)
    setTitle('')
    setOpenId(data)
  }

  const open = chats.find((c) => c.id === openId)
  const list = (
    <section>
      <button onClick={() => { load(); setPicked(picked ? null : []) }}>
        {picked ? 'Cancel' : 'New chat'}
      </button>
      {picked && <>
        {people.filter((p) => p.id !== userId && !p.removed_at).map((p) => (
          <label key={p.id} className="pick">
            <input type="checkbox" checked={picked.includes(p.id)}
              onChange={(e) => setPicked(e.target.checked
                ? [...picked, p.id] : picked.filter((id) => id !== p.id))} />
            {p.display_name}
          </label>
        ))}
        {picked.length > 1 && <input aria-label="Group name" placeholder="Group name (optional)"
          maxLength={60} value={title} onChange={(e) => setTitle(e.target.value)} />}
        <button disabled={!picked.length} onClick={start}>Start chat</button>
      </>}
      {!picked && chats.map((c) => (
        <button key={c.id} className={c.id === openId ? 'row' : 'row quiet'}
          onClick={() => setOpenId(c.id)}>
          {chatName(c)}
        </button>
      ))}
      {!picked && !chats.length && <p>No chats yet. Tap “New chat” to start one.</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  )

  return (
    <div className={open ? 'app has-chat' : 'app'}>
      <aside>
        {tabs}
        {account ?? list}
      </aside>
      <div className="pane">
        {open ? <Thread key={open.id} chat={open} title={chatName(open)} userId={userId}
          nameOf={nameOf} onBack={() => setOpenId(null)} />
          : <p className="empty">Select a chat to start messaging.</p>}
      </div>
    </div>
  )
}
