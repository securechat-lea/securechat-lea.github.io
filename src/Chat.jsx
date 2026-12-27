import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase.js'
import './chat.css'
import { Attachment, VoiceButton, sendFile } from './Media.jsx'

// Loads now, on every change, on reconnect and when the app is reopened
function useLive(table, filter, load) {
  useEffect(() => {
    load()
    const channel = supabase.channel(`${table}-${crypto.randomUUID()}`)
      .on('postgres_changes',
        { event: '*', schema: 'public', table, ...(filter && { filter }) }, load)
      .subscribe((status) => { if (status === 'SUBSCRIBED') load() })
    const wake = () => { if (!document.hidden) load() }
    document.addEventListener('visibilitychange', wake)
    return () => {
      supabase.removeChannel(channel)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [table, filter, load])
}

function Thread({ chat, title, userId, nameOf, onBack }) {
  const [messages, setMessages] = useState([])
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const end = useRef(null)
  const picker = useRef(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('messages')
      .select('id, sender_id, body, created_at, file_path, file_name, file_type')
      .eq('conversation_id', chat.id)
      .order('created_at', { ascending: false }).limit(100)
    if (error) return setError(error.message)
    setMessages(data.reverse())
  }, [chat.id])
  useLive('messages', `conversation_id=eq.${chat.id}`, load)

  const lastId = messages.at(-1)?.id
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [lastId])

  async function send(event) {
    event.preventDefault()
    const body = text.trim()
    if (!body) return
    setBusy(true)
    setError('')
    const { error } = await supabase.from('messages')
      .insert({ conversation_id: chat.id, body })
    if (error) setError(`Not sent: ${error.message}`)
    else {
      setText('')
      await load()
    }
    setBusy(false)
  }

  async function attach(file) {
    setBusy(true)
    setError('')
    try {
      await sendFile(chat.id, file)
      await load()
    } catch (e) {
      setError(`Not sent: ${e.message}`)
    }
    setBusy(false)
  }

  return (
    <div className="chat">
      <div className="top">
        <button className="quiet" onClick={onBack}>Back</button>
        <h2>{title}</h2>
      </div>
      <ul className="thread">
        {messages.map((m) => (
          <li key={m.id} className={`bubble ${m.sender_id === userId ? 'me' : 'them'}`}>
            {chat.is_group && m.sender_id !== userId && <small>{nameOf(m.sender_id)}</small>}
            {m.file_path && <Attachment message={m} />}
            {m.body}
            <time>
              {new Date(m.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
            </time>
          </li>
        ))}
      </ul>
      {!messages.length && <p>No messages yet. Say hello.</p>}
      <div ref={end} />
      <form className="composer" onSubmit={send}>
        <input type="file" hidden ref={picker} onChange={(e) => {
          const file = e.target.files[0]
          e.target.value = ''
          if (file) attach(file)
        }} />
        <button type="button" className="quiet" aria-label="Add photo or file"
          disabled={busy} onClick={() => picker.current.click()}>+</button>
        <input aria-label="Message" placeholder="Message" maxLength={4000}
          value={text} onChange={(e) => setText(e.target.value)} />
        <VoiceButton disabled={busy} onRecorded={attach} onError={setError} />
        <button disabled={busy}>Send</button>
        {error && <p role="alert">{error}</p>}
      </form>
    </div>
  )
}

export default function Chats({ userId }) {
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
  if (open) {
    return <Thread key={open.id} chat={open} title={chatName(open)} userId={userId}
      nameOf={nameOf} onBack={() => setOpenId(null)} />
  }

  return (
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
        <button key={c.id} className="quiet" onClick={() => setOpenId(c.id)}>
          {chatName(c)}
        </button>
      ))}
      {!picked && !chats.length && <p>No chats yet. Tap “New chat” to start one.</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
