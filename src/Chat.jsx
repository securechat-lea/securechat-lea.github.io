import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase.js'
import { useLive } from './live.js'
import Thread from './Thread.jsx'
import Search from './Search.jsx'
import GroupInfo from './GroupInfo.jsx'
import Avatar from './Avatar.jsx'
import Icon from './Icons.jsx'
import { Mute, readDraft } from './Extras.jsx'
import { gestures } from './gestures.js'
import { confirmDialog } from './dialog.js'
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
  // A tapped notification arrives as ?chat=... or as a message from the service worker
  const [openId, setOpenId] = useState(
    () => new URLSearchParams(window.location.search).get('chat'))
  const [muted, setMuted] = useState({})
  useEffect(() => {
    if (window.location.search) window.history.replaceState(null, '', window.location.pathname)
    const open = (e) => { if (e.data?.chat) { setFocus(null); setOpenId(e.data.chat) } }
    navigator.serviceWorker?.addEventListener('message', open)
    return () => navigator.serviceWorker?.removeEventListener('message', open)
  }, [])
  const [focus, setFocus] = useState(null) // message picked from search
  const [picked, setPicked] = useState(null) // null means the picker is closed
  const [title, setTitle] = useState('')
  const [menu, setMenu] = useState(null)
  const [view, setView] = useState('chats') // chats, archived or trash
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    supabase.from('chat_settings').select('conversation_id, muted_until').then(({ data }) =>
      setMuted(Object.fromEntries((data ?? []).map((s) => [s.conversation_id, s.muted_until]))))
    const [p, c] = await Promise.all([
      supabase.from('profiles').select('id, display_name, avatar_path, removed_at').order('display_name'),
      supabase.rpc('chat_list'),
    ])
    const failed = p.error || c.error
    if (failed) return setError(failed.message)
    setPeople(p.data)
    setChats(c.data)
  }, [])
  useLive('profiles,messages,conversations,conversation_members,chat_settings,hidden_messages', null, load)

  // Keeps previews correct when messages expire
  useEffect(() => {
    const timer = setInterval(load, 60000)
    return () => clearInterval(timer)
  }, [load])

  const nameOf = (id) => people.find((p) => p.id === id)?.display_name ?? 'Member'
  const chatName = (chat) => chat.title || chat.member_ids
    .filter((id) => id !== userId).map(nameOf).join(', ') || 'Empty group'

  const photo = (chat) => {
    const other = !chat.is_group &&
      people.find((p) => p.id !== userId && chat.member_ids.includes(p.id))
    return <Avatar path={other?.avatar_path} name={chatName(chat)} />
  }

  const isMuted = (id) => new Date(muted[id] ?? 0) > new Date()
  const mute = (id) => <Mute chatId={id} until={muted[id]} onChanged={load} />

  async function start() {
    setError('')
    const { data, error } = await supabase.rpc('start_chat',
      { others: picked, chat_title: title.trim() || null })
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

  async function removeChat(chat, action) {
    const question = action === 'delete' || action === 'purge'
      ? `Permanently delete your copy of “${chatName(chat)}”? This can’t be undone.`
      : null
    if (question && !await confirmDialog(question)) return
    setError('')
    const { error } = await supabase.rpc('chat_trash', { chat: chat.id, action })
    if (error) return setError(error.message)
    if (action === 'trash' || action === 'delete') setOpenId(null)
    load()
  }

  const open = chats.find((c) => c.id === openId)
  const listed = chats.filter((c) => !c.hidden)
  const archivedCount = listed.filter((c) => c.archived).length
  const trashed = chats.filter((c) => c.trashed)
  const visible = listed.filter((c) => c.archived === (view === 'archived'))
    .sort((a, b) => b.pinned - a.pinned || new Date(b.last_at) - new Date(a.last_at))

  const list = (
    <section>
      <h1 className="heading">Chats</h1>
      <button className={picked ? 'fab open' : 'fab'} aria-label={picked ? 'Cancel' : 'New chat'}
        onClick={() => { load(); setPicked(picked ? null : []) }}>
        <Icon name="plus" size={26} />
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
        {picked.length > 0 && <input aria-label="Group name" placeholder={picked.length > 1 ? 'Group name (optional)' : 'Group name (makes it a group)'}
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
        {view !== 'chats' &&
          <button className="quiet" onClick={() => setView('chats')}>‹ Back to chats</button>}
        {view === 'chats' && archivedCount > 0 &&
          <button className="quiet" onClick={() => setView('archived')}>
            Archived ({archivedCount})
          </button>}
        {view === 'chats' && trashed.length > 0 &&
          <button className="quiet" onClick={() => setView('trash')}>
            🗑 Trash ({trashed.length})
          </button>}
        {view === 'trash' && trashed.map((c) => (
          <div key={c.id} className="chat-row">
            <strong>{chatName(c)}</strong>
            <div className="actions">
              <button onClick={() => removeChat(c, 'restore')}>Restore</button>
              <button onClick={() => removeChat(c, 'purge')}>Delete permanently</button>
            </div>
          </div>
        ))}
        {view === 'trash' && !trashed.length && <p>Trash is empty.</p>}
        {view !== 'trash' && visible.map((c) => (
          <div key={c.id} className="chat-row"
            {...gestures(() => setMenu(c.id), () => setMenu(c.id), false, '.actions')}>
            {photo(c)}
            <button className={c.id === openId ? 'row' : 'row quiet'}
              onClick={() => { setFocus(null); setOpenId(c.id) }}>
              <span className="line">
                <span>{c.pinned && '📌 '}<strong>{chatName(c)}</strong>{isMuted(c.id) && ' · muted'}</span>
                <small>{when(c.last_at)}</small>
              </span>
              <span className="line">
                <span>
                  {c.last_sender === userId && 'You: '}
                  {c.is_group && c.last_sender && c.last_sender !== userId &&
                    `${nameOf(c.last_sender)}: `}
                  {c.id !== openId && readDraft(c.id) ? `Draft: ${readDraft(c.id)}` : preview(c)}
                </span>
                {c.unread > 0 && <span className="badge">{c.unread}</span>}
              </span>
            </button>
            {menu === c.id && <div className="actions">
              {mute(c.id)}
              <button onClick={() => setMenu(null)}>Close</button>
              {!c.archived && <button onClick={() => flag(c, !c.pinned, false)}>
                {c.pinned ? 'Unpin' : 'Pin'}
              </button>}
              <button onClick={() => flag(c, false, !c.archived)}>
                {c.archived ? 'Unarchive' : 'Archive'}
              </button>
            </div>}
          </div>
        ))}
        {view !== 'trash' && !visible.length && <p>{view === 'archived' ? 'No archived chats.'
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
        {open ? <Thread key={open.id} chat={open} title={chatName(open)} avatar={photo(open)} userId={userId}
          nameOf={nameOf} focus={focus} mute={mute(open.id)}
          members={people.filter((p) => !p.removed_at && open.member_ids.includes(p.id))}
          targets={listed.filter((c) => c.id !== open.id).map((c) => ({ id: c.id, name: chatName(c) }))}
          onRemove={(action) => removeChat(open, action)}
          info={open.is_group &&
            <GroupInfo chat={open} userId={userId} people={people} onChanged={load} />} onBack={() => setOpenId(null)} />
          : <p className="empty">Select a chat to start messaging.</p>}
      </div>
    </div>
  )
}
