import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase.js'
import { useLive } from './live.js'
import { Attachment, VoiceButton, sendFile } from './Media.jsx'
import Camera from './Camera.jsx'
import { notify } from './push.js'

const check = ({ error }) => { if (error) throw error }
const emojis = ['👍', '❤️', '😂', '😮', '😢', '🙏']
const tally = (reactions) => Object.values(reactions)
  .reduce((all, e) => ({ ...all, [e]: (all[e] ?? 0) + 1 }), {})

function Preview({ file, onRemove, disabled }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const next = URL.createObjectURL(file)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [file])

  return (
    <div className="thumb">
      {file.type.startsWith('image/') ? <img src={url} alt={file.name} />
        : file.type.startsWith('video/') ? <video src={url} muted playsInline preload="metadata" />
        : <span>{file.name}</span>}
      <button type="button" aria-label={`Remove ${file.name}`}
        disabled={disabled} onClick={onRemove}>×</button>
    </div>
  )
}

export default function Thread({ chat, title, userId, nameOf, onBack }) {
  const [messages, setMessages] = useState([])
  const [readers, setReaders] = useState([])
  const [text, setText] = useState('')
  const [drafts, setDrafts] = useState([])
  const [camera, setCamera] = useState(false)
  const [menu, setMenu] = useState(null)
  const [editing, setEditing] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const end = useRef(null)
  const picker = useRef(null)

  const load = useCallback(async () => {
    const [m, r] = await Promise.all([
      supabase.from('messages')
        .select('id, sender_id, body, created_at, deleted_at, edited_at, reactions, file_path, file_name, file_type, hidden_messages(user_id)')
        .eq('conversation_id', chat.id)
        .order('created_at', { ascending: false }).limit(100),
      supabase.from('conversation_members')
        .select('user_id, last_read_at, profiles(removed_at)').eq('conversation_id', chat.id),
    ])
    const failed = m.error || r.error
    if (failed) return setError(failed.message)
    setReaders(r.data.filter(
      (x) => x.user_id !== userId && !x.profiles?.removed_at))
    setMessages(m.data.filter((x) => !x.hidden_messages.length).reverse())
    if (m.data.length && !document.hidden) {
      await supabase.rpc('mark_read', { chat: chat.id, up_to: m.data[0].created_at })
    }
  }, [chat.id, userId])
  useLive('messages', `conversation_id=eq.${chat.id}`, load)
  useLive('conversation_members', `conversation_id=eq.${chat.id}`, load)

  // Refresh each minute so expired messages disappear
  useEffect(() => {
    const timer = setInterval(load, 60000)
    return () => clearInterval(timer)
  }, [load])

  const lastId = messages.at(-1)?.id
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [lastId])

  const pick = useCallback((files) => {
    const fits = files.filter(
      (f) => f.type.startsWith('image/') || f.size <= 50 * 1024 * 1024)
    setError(fits.length < files.length ? 'Files over 50 MB were left out.' : '')
    setEditing(null)
    setDrafts((all) => [...all, ...fits])
  }, [])

  useEffect(() => {
    const paste = (e) => {
      const files = [...(e.clipboardData?.files ?? [])]
      if (!files.length) return
      e.preventDefault()
      pick(files)
    }
    document.addEventListener('paste', paste)
    return () => document.removeEventListener('paste', paste)
  }, [pick])

  async function run(task) {
    setBusy(true)
    setError('')
    try {
      await task()
      await load()
    } catch (e) {
      setError(e.message)
    }
    setBusy(false)
  }

  function send(event) {
    event.preventDefault()
    const body = text.trim()
    if (editing) {
      if (!body && !editing.file_path) return
      return run(async () => {
        check(await supabase.from('messages').update({ body }).eq('id', editing.id))
        setEditing(null)
        setText('')
      })
    }
    if (!drafts.length && !body) return
    run(async () => {
      if (!drafts.length) {
        check(await supabase.from('messages').insert({ conversation_id: chat.id, body }))
      }
      // The caption goes with the first file; anything unsent stays selected
      let caption = body
      for (const file of drafts) {
        await sendFile(chat.id, file, caption)
        caption = ''
        setText('')
        setDrafts((all) => all.filter((f) => f !== file))
      }
      notify(chat.id)
      setText('')
    })
  }

  function react(m, emoji) {
    setMenu(null)
    run(async () => check(await supabase.rpc('react',
      { message: m.id, emoji: m.reactions[userId] === emoji ? null : emoji })))
  }

  function remove(m, everyone) {
    setMenu(null)
    run(async () => {
      if (!everyone) {
        return check(await supabase.from('hidden_messages').insert({ message_id: m.id }))
      }
      if (m.file_path) check(await supabase.storage.from('attachments').remove([m.file_path]))
      check(await supabase.rpc('delete_for_everyone', { message: m.id }))
    })
  }

  const isRead = (m) => readers.length > 0 && readers.every(
    (r) => r.last_read_at && new Date(r.last_read_at) >= new Date(m.created_at))

  return (
    <div className="chat">
      <div className="top">
        <button className="quiet back" aria-label="Back" onClick={onBack}>‹</button>
        <h2>{title}</h2>
      </div>
      <ul className="thread">
        {messages.map((m) => {
          const mine = m.sender_id === userId
          return (
            <li key={m.id} className={`bubble ${mine ? 'me' : 'them'}`}>
              {chat.is_group && !mine && <small>{nameOf(m.sender_id)}</small>}
              {m.file_path && <Attachment message={m} />}
              {m.deleted_at ? <em>This message was deleted</em> : m.body}
              {!m.deleted_at && <div className="meta">
                {Object.entries(tally(m.reactions)).map(([emoji, count]) => (
                  <button key={emoji} type="button" onClick={() => react(m, emoji)}>
                    {emoji} {count}
                  </button>
                ))}
              </div>}
              <div className="meta">
                {m.edited_at && !m.deleted_at && <span>edited</span>}
                <time>
                  {new Date(m.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                </time>
                {mine && !m.deleted_at && <span title={isRead(m) ? 'Read' : 'Sent'}>
                  {isRead(m) ? '✓✓' : '✓'}
                </span>}
                <button type="button" aria-label="Message options"
                  onClick={() => setMenu(menu === m.id ? null : m.id)}>⋯</button>
              </div>
              {menu === m.id && <div className="actions">
                {!m.deleted_at && emojis.map((emoji) => (
                  <button key={emoji} type="button" onClick={() => react(m, emoji)}>{emoji}</button>
                ))}
                {mine && !m.deleted_at && <button type="button" onClick={() => {
                  setMenu(null)
                  setDrafts([])
                  setEditing(m)
                  setText(m.body)
                }}>Edit</button>}
                <button type="button" onClick={() => remove(m, false)}>Delete for me</button>
                {mine && !m.deleted_at &&
                  <button type="button" onClick={() => remove(m, true)}>Delete for everyone</button>}
              </div>}
            </li>
          )
        })}
      </ul>
      {!messages.length && <p>No messages yet. Say hello.</p>}
      <div ref={end} />
      <form className="composer" onSubmit={send}>
        {editing && <div className="draft">
          <span>Editing message</span>
          <button type="button" className="quiet"
            onClick={() => { setEditing(null); setText('') }}>Cancel</button>
        </div>}
        {drafts.length > 0 && <div className="draft">
          {drafts.map((file, i) => <Preview key={`${file.name}-${file.lastModified}-${i}`}
            file={file} disabled={busy}
            onRemove={() => setDrafts((all) => all.filter((f) => f !== file))} />)}
        </div>}
        <input type="file" multiple hidden ref={picker} onChange={(e) => {
          const files = [...e.target.files]
          e.target.value = ''
          if (files.length) pick(files)
        }} />
        <button type="button" className="quiet" aria-label="Add photo or file"
          disabled={busy || !!editing} onClick={() => picker.current.click()}>+</button>
        <button type="button" className="quiet" aria-label="Take a photo"
          disabled={busy || !!editing} onClick={() => setCamera(true)}>📷</button>
        <input aria-label="Message" placeholder={drafts.length ? 'Add a caption' : 'Message'}
          maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} />
        {!drafts.length && !editing && !text.trim()
          ? <VoiceButton disabled={busy} onError={setError}
              onRecorded={(file) => run(async () => {
                await sendFile(chat.id, file)
                notify(chat.id)
              })} />
          : <button disabled={busy}>{busy ? '…' : editing ? 'Save' : 'Send'}</button>}
        {error && <p role="alert">{error}</p>}
      </form>
      {camera && <Camera onPhoto={(file) => pick([file])} onClose={() => setCamera(false)} />}
    </div>
  )
}
