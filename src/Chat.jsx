import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase.js'
import { useLive } from './live.js'
import Thread from './Thread.jsx'
import Search from './Search.jsx'
import './chat.css'
import './layout.css'
import './list.css'

function preview(chat) {
  if (!chat.last_sender) return 'No messages yet'
  if (chat.last_deleted) return 'Message deleted'
  if (chat.last_body) return chat.last_body
  const type = chat.last_file_type ?? ''
  if (type.startsWith('image/')) return '📷 Photo'
  if (type.startsWith('video/')) return '🎥 Video'
  if (type.startsWith('audio/')) return '🎤 Voice message'
  return `📎 ${chat.last_file_name}`
}

function when(value) {
  const date = new Date(value)
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : date.toLocaleDateString([], { month: 'short', day: 'numeric' })
}

export default function Chats({ userId, tabs, account }) {
  const [people, setPeople] = useState([])
  const [chats, setChats] = useState([])
  const [openId, setOpenId] = useState(null)
  const [focus, setFocus] = useState(null) // message picked from search
  const [picked, setPicked] = useState(null) // null means the picker is closed
  const [title, setTitle] = useState('')
  const [menu, setMenu] = useState(null)
  const [showArchived, setShowArchived] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const [p, c] = await Promise.all([
      supabase.from('profiles').select('id, display_name, removed_at').order('display_name'),
      supabase.rpc('chat_list'),
    ])
    const failed = p.error || c.error
    if (failed) return setError(failed.message)
    setPeople(p.data)
    setChats(c.data)
  }, [])
  useLive('messages,conversation_members,chat_settings,hidden_messages', null, load)

  // Keeps previews correct when messages expire
  useEffect(() => {
    const timer = setInterval(load, 60000)
    return () => clearInterval(timer)
  }, [load])

  const nameOf = (id) => people.find((p) => p.id === id)?.display_name ?? 'Member'
  const chatName = (chat) => chat.title || chat.member_ids
    .filter((id) => id !== userId).map(nameOf).join(', ')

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

  async function flag(chat, pin, archive) {
    setError('')
    setMenu(null)
    const { error } = await supabase.rpc('set_chat_flags', { chat: chat.id, pin, archive })
    if (error) return setError(error.message)
    load()
  }

  const open = chats.find((c) => c.id === openId)
  const archivedCount = chats.filter((c) => c.archived).length
  const visible = chats.filter((c) => c.archived === showArchived)
    .sort((a, b) => b.pinned - a.pinned || new Date(b.last_at) - new Date(a.last_at))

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
      {!picked && <>
        <Search label="Search all chats" onPick={(r) => {
          setFocus(r)
          setOpenId(r.conversation_id)
        }} describe={(r) => {
          const chat = chats.find((c) => c.id === r.conversation_id)
          return `${chat ? chatName(chat) : 'Chat'} · ${nameOf(r.sender_id)}`
        }} />
        {(showArchived || archivedCount > 0) && (
          <button className="quiet" onClick={() => setShowArchived(!showArchived)}>
            {showArchived ? '‹ Back to chats' : `Archived (${archivedCount})`}
          </button>
        )}
        {visible.map((c) => (
          <div key={c.id} className="chat-row">
            <button className={c.id === openId ? 'row' : 'row quiet'}
              onClick={() => { setFocus(null); setOpenId(c.id) }}>
              <span className="line">
                <span>{c.pinned && '📌 '}<strong>{chatName(c)}</strong></span>
                <small>{when(c.last_at)}</small>
              </span>
              <span className="line">
                <span>
                  {c.last_sender === userId && 'You: '}
                  {c.is_group && c.last_sender && c.last_sender !== userId &&
                    `${nameOf(c.last_sender)}: `}
                  {preview(c)}
                </span>
                {c.unread > 0 && <span className="badge">{c.unread}</span>}
              </span>
            </button>
            <button className="quiet" aria-label={`Options for ${chatName(c)}`}
              onClick={() => setMenu(menu === c.id ? null : c.id)}>⋯</button>
            {menu === c.id && <div className="actions">
              {!c.archived && <button onClick={() => flag(c, !c.pinned, false)}>
                {c.pinned ? 'Unpin' : 'Pin'}
              </button>}
              <button onClick={() => flag(c, false, !c.archived)}>
                {c.archived ? 'Unarchive' : 'Archive'}
              </button>
            </div>}
          </div>
        ))}
        {!visible.length && <p>{showArchived ? 'No archived chats.'
          : 'No chats yet. Tap “New chat” to start one.'}</p>}
      </>}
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
          nameOf={nameOf} focus={focus} onBack={() => setOpenId(null)} />
          : <p className="empty">Select a chat to start messaging.</p>}
      </div>
    </div>
  )
}
