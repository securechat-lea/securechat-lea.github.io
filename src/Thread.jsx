import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase.js'
import { useLive } from './live.js'
import { Attachment, VoiceButton, sendFile } from './Media.jsx'
import Camera from './Camera.jsx'
import Search from './Search.jsx'
import Icon from './Icons.jsx'
import { gestures } from './gestures.js'
import { readDraft, saveDraft, findMentions, withMentions, Forward } from './Extras.jsx'
import { useStatus } from './status.js'
import { notify } from './push.js'

const check = ({ error }) => { if (error) throw error }
const snippet = (m) => !m ? 'Message unavailable'
  : m.deleted_at ? 'Message deleted' : m.body || m.file_name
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

const isPhoto = (m) => m && !m.deleted_at && m.file_type?.startsWith('image/')
// Photos sent together by one person share a grid
function group(list) {
  const sets = []
  list.forEach((m, i) => {
    const before = list[i - 1]
    if (isPhoto(m) && isPhoto(before) && before.sender_id === m.sender_id && !m.reply_to
      && new Date(m.created_at) - new Date(before.created_at) < 120000) sets.at(-1).push([m, i])
    else sets.push([[m, i]])
  })
  return sets
}

export default function Thread({ chat, title, userId, nameOf, focus, onBack, onRemove, info, avatar, members, targets, mute }) {
  const [messages, setMessages] = useState([])
  const [readers, setReaders] = useState([])
  const [text, setText] = useState(() => readDraft(chat.id))
  const [forwarding, setForwarding] = useState(null)
  const [away, setAway] = useState(false) // scrolled up from the newest message
  const [unseen, setUnseen] = useState(0)
  const [unread, setUnread] = useState(null)
  const firstLoad = useRef(true)
  const atBottom = useRef(true)
  const placed = useRef(false)
  const openedAt = useRef(new Date())
  const [drafts, setDrafts] = useState([])
  const [camera, setCamera] = useState(false)
  const [menu, setMenu] = useState(null)
  const [editing, setEditing] = useState(null)
  const [replyTo, setReplyTo] = useState(null)
  const [quotable, setQuotable] = useState(new Map())
  const [limit, setLimit] = useState(100)
  const [more, setMore] = useState(false)
  const [searching, setSearching] = useState(false)
  const [target, setTarget] = useState(focus)
  const jumped = useRef(null)
  const [chatMenu, setChatMenu] = useState(false)
  const [showInfo, setShowInfo] = useState(false)
  const [attachOpen, setAttachOpen] = useState(false)
  const [picking, setPicking] = useState(null) // message whose emoji bar is open

  // A click elsewhere or Escape closes the emoji bar
  useEffect(() => {
    if (!picking) return
    const close = (e) => {
      if (e.key === 'Escape' || (!e.key && !e.target.closest('.picker, .react'))) setPicking(null)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [picking])
  const box = useRef(null)
  const { line, sendTyping } = useStatus(chat, userId, nameOf)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const end = useRef(null)
  const picker = useRef(null)

  const load = useCallback(async () => {
    const [m, r] = await Promise.all([
      supabase.from('messages')
        .select('id, sender_id, body, created_at, deleted_at, edited_at, reactions, reply_to, forwarded, file_path, file_name, file_type, hidden_messages(user_id)')
        .eq('conversation_id', chat.id)
        .order('created_at', { ascending: false }).limit(limit),
      supabase.from('conversation_members')
        .select('user_id, last_read_at, joined_at, profiles(removed_at)').eq('conversation_id', chat.id),
    ])
    const failed = m.error || r.error
    if (failed) return setError(failed.message)
    // Remember where you had read up to, before marking anything as read
    if (firstLoad.current) {
      firstLoad.current = false
      setUnread(r.data.find((x) => x.user_id === userId)?.last_read_at ?? null)
    }
    setReaders(r.data.filter(
      (x) => x.user_id !== userId && !x.profiles?.removed_at))
    // Also fetch quoted messages that are older than the ones loaded
    const known = new Set(m.data.map((x) => x.id))
    const missing = [...new Set(m.data.map((x) => x.reply_to)
      .filter((id) => id && !known.has(id)))]
    const older = missing.length ? await supabase.from('messages')
      .select('id, sender_id, body, file_name, deleted_at, created_at, hidden_messages(user_id)')
      .in('id', missing) : { data: [] }
    setQuotable(new Map([...m.data, ...(older.data ?? [])]
      .filter((x) => !x.hidden_messages.length).map((x) => [x.id, x])))
    setMore(m.data.length === limit)
    setMessages(m.data.filter((x) => !x.hidden_messages.length).reverse())
    if (m.data.length && !document.hidden) {
      await supabase.rpc('mark_read', { chat: chat.id, up_to: m.data[0].created_at })
    }
  }, [chat.id, userId, limit])
  useLive('messages', `conversation_id=eq.${chat.id}`, load)
  useLive('conversation_members', `conversation_id=eq.${chat.id}`, load)

  // Refresh each minute so expired messages disappear
  useEffect(() => {
    const timer = setInterval(load, 60000)
    return () => clearInterval(timer)
  }, [load])

  const lastId = messages.at(-1)?.id
  const firstNew = unread && messages.find((m) => m.sender_id !== userId
    && new Date(m.created_at) > new Date(unread)
    && new Date(m.created_at) <= openedAt.current)?.id

  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) => {
      atBottom.current = entry.isIntersecting
      setAway(!entry.isIntersecting)
      if (entry.isIntersecting) setUnseen(0)
    }, { rootMargin: '0px 0px 80px 0px' })
    watcher.observe(end.current)
    return () => watcher.disconnect()
  }, [])

  // New messages only pull you down if you are already at the bottom
  useEffect(() => {
    if (!lastId) return
    const line = !placed.current && document.getElementById('new-line')
    if (line) line.scrollIntoView({ block: 'center' })
    else if (!placed.current || atBottom.current || messages.at(-1).sender_id === userId) {
      end.current.scrollIntoView({ block: 'end' })
    } else setUnseen((n) => n + 1)
    placed.current = true
  }, [lastId])

  useEffect(() => { if (!editing) saveDraft(chat.id, text) }, [text, editing, chat.id])

  // Suggest names after typing @ in a group
  const typed = chat.is_group ? /@([^@\n]*)$/.exec(text)?.[1] : undefined
  const suggestions = typed === undefined ? [] : members.filter((p) =>
    p.id !== userId && p.display_name.toLowerCase().startsWith(typed.toLowerCase()) && p.display_name !== typed.trim())

  useEffect(() => { if (focus) setTarget(focus) }, [focus])

  // Load far enough back to include the message we are jumping to
  useEffect(() => {
    if (!target) return
    supabase.from('messages').select('id', { count: 'exact', head: true })
      .eq('conversation_id', chat.id).gte('created_at', target.created_at)
      .then(({ count }) => setLimit((n) => Math.max(n, (count ?? 0) + 20)))
  }, [target, chat.id])

  useEffect(() => {
    if (!target || jumped.current === target) return
    const element = document.getElementById(`m-${target.id}`)
    if (!element) return
    jumped.current = target
    element.scrollIntoView({ block: 'center' })
  }, [target, messages])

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
      setBusy(false)
      return true
    } catch (e) {
      setError(e.message)
    }
    setBusy(false)
    return false
  }

  function send(event) {
    event.preventDefault()
    if (busy) return
    const body = text.trim()
    if (editing) {
      if (!body && !editing.file_path) return
      return run(async () => {
        check(await supabase.from('messages').update({ body }).eq('id', editing.id))
        setEditing(null)
        setText(readDraft(chat.id))
      })
    }
    if (!drafts.length && !body) return
    run(async () => {
      if (!drafts.length) {
        check(await supabase.from('messages')
          .insert({ conversation_id: chat.id, body, reply_to: replyTo?.id,
            mentions: findMentions(body, members) }))
      }
      // The caption goes with the first file; anything unsent stays selected
      let caption = body
      let reply = replyTo?.id
      for (const file of drafts) {
        await sendFile(chat.id, file, caption, reply)
        caption = ''
        reply = null
        setText('')
        setDrafts((all) => all.filter((f) => f !== file))
      }
      notify(chat.id)
      setText('')
      setReplyTo(null)
    })
  }

  function startReply(m) {
    setMenu(null)
    if (editing) setText(readDraft(chat.id))
    setEditing(null)
    setReplyTo(m)
    box.current?.focus()
  }

  const onControl = (e) => e.target.closest('button, audio, video, input')

  function choose(accept) {
    setAttachOpen(false)
    picker.current.accept = accept
    picker.current.click()
  }

  function react(m, emoji) {
    setMenu(null)
    setPicking(null)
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

  // Only people who were in the chat when it was sent count
  const isRead = (m) => {
    const sent = new Date(m.created_at)
    const audience = readers.filter((r) => !r.joined_at || new Date(r.joined_at) < sent)
    return audience.length > 0 && audience.every(
      (r) => r.last_read_at && new Date(r.last_read_at) >= sent)
  }

  return (
    <div className="chat">
      <div className="top">
        <button className="quiet back" aria-label="Back" onClick={onBack}><Icon name="back" /></button>
        {avatar}
        <div className="title">
          <h2>{title}</h2>
          <small>{line}</small>
        </div>
        <button type="button" className="quiet" aria-label="Search this chat"
          aria-pressed={searching} onClick={() => setSearching(!searching)}><Icon name="search" /></button>
        <button type="button" className="quiet" aria-label="Chat options"
          onClick={() => setChatMenu(!chatMenu)}><Icon name="more" /></button>
        {chatMenu && <div className="actions">
          {info && <button type="button"
            onClick={() => { setShowInfo(!showInfo); setChatMenu(false) }}>
            {showInfo ? 'Close group info' : 'Group info'}
          </button>}
          {mute}
          <button type="button" onClick={() => onRemove('trash')}>Move chat to Trash</button>
          <button type="button" onClick={() => onRemove('delete')}>Delete permanently</button>
        </div>}
        {showInfo && info}
        {searching && <Search chatId={chat.id} label="Search this chat"
          describe={(r) => nameOf(r.sender_id)}
          onPick={(r) => { setSearching(false); setTarget(r) }} />}
      </div>
      {more && <button type="button" className="quiet"
        onClick={() => setLimit(limit + 100)}>Load older messages</button>}
      <ul className="thread">
        {group(messages).map((set) => {
          const bubbles = set.map(([m, i]) => {
          const date = new Date(m.created_at)
          const newDay = date.toDateString()
            !== new Date(messages[i - 1]?.created_at ?? 0).toDateString()
          const yesterday = new Date(Date.now() - 86400000)
          const day = date.toDateString() === new Date().toDateString() ? 'Today'
            : date.toDateString() === yesterday.toDateString() ? 'Yesterday'
            : date.toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' })
          const mine = m.sender_id === userId
          return (
            <Fragment key={m.id}>
            {newDay && <li className="day">{day}</li>}
            {m.id === firstNew && <li id="new-line" className="new-line">New messages</li>}
            <li id={`m-${m.id}`}
              className={`bubble ${mine ? 'me' : 'them'}${target?.id === m.id ? ' found' : ''}`}
              {...gestures(() => setMenu(m.id), m.deleted_at ? null : () => startReply(m), true,
                'audio, video, input, .actions, .meta button, .quote, .react, .picker, .reactions')}
              onDoubleClick={(e) => { if (!m.deleted_at && !onControl(e)) startReply(m) }}>
              {chat.is_group && !mine && <small>{nameOf(m.sender_id)}</small>}
              {m.reply_to && !m.deleted_at && <button type="button" className="quote"
                onClick={() => {
                  const quoted = quotable.get(m.reply_to)
                  if (quoted) setTarget({ id: quoted.id, created_at: quoted.created_at })
                }}>
                {quotable.has(m.reply_to) &&
                  <strong>{nameOf(quotable.get(m.reply_to).sender_id)}: </strong>}
                {snippet(quotable.get(m.reply_to))}
              </button>}
              {m.forwarded && !m.deleted_at && <small><em>Forwarded</em></small>}
              {m.file_path && <Attachment message={m} />}
              {m.deleted_at ? <em>This message was deleted</em> : <span className="text">{withMentions(m.body, members)}</span>}
              {!m.deleted_at && <button type="button" className="react" aria-label="React"
                onClick={() => setPicking(picking === m.id ? null : m.id)}>
                <span><Icon name="smile" size={18} /></span>
              </button>}
              {picking === m.id && <div className="picker">
                {emojis.map((emoji) => (
                  <button key={emoji} type="button" onClick={() => react(m, emoji)}>{emoji}</button>
                ))}
              </div>}
              {!m.deleted_at && Object.keys(m.reactions).length > 0 && <div className="reactions">
                {Object.entries(tally(m.reactions)).map(([emoji, count]) => (
                  <button key={emoji} type="button" onClick={() => react(m, emoji)}>
                    {emoji}{count > 1 && ` ${count}`}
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
                  onClick={() => setMenu(menu === m.id ? null : m.id)}><Icon name="down" size={16} /></button>
              </div>
              {menu === m.id && <div className="actions">
                <button type="button" onClick={() => setMenu(null)}>Close</button>
                {!m.deleted_at && <button type="button" onClick={() => {
                  setMenu(null)
                  setForwarding(m)
                }}>Forward</button>}
                {m.body && <button type="button" onClick={() => {
                  navigator.clipboard.writeText(m.body)
                  setMenu(null)
                }}>Copy</button>}
                {!m.deleted_at && emojis.map((emoji) => (
                  <button key={emoji} type="button" onClick={() => react(m, emoji)}>{emoji}</button>
                ))}
                {mine && !m.deleted_at && <button type="button" onClick={() => {
                  setMenu(null)
                  setReplyTo(null)
                  setDrafts([])
                  setEditing(m)
                  setText(m.body)
                }}>Edit</button>}
                <button type="button" onClick={() => remove(m, false)}>Delete for me</button>
                {mine && !m.deleted_at &&
                  <button type="button" onClick={() => remove(m, true)}>Delete for everyone</button>}
              </div>}
            </li>
            </Fragment>
          )
          })
          const first = set[0][0]
          return set.length === 1 ? bubbles
            : <li key={`album-${first.id}`} className={first.sender_id === userId ? 'album mine' : 'album'}>
              <ul>{bubbles}</ul>
            </li>
        })}
      </ul>
      {!messages.length && <p>No messages yet. Say hello.</p>}
      <div ref={end} />
      <form className="composer" onSubmit={send}>
        {away && <button type="button" className="jump" aria-label="Jump to latest message"
          onClick={() => end.current.scrollIntoView({ behavior: 'smooth', block: 'end' })}>
          <Icon name="down" />{unseen > 0 && <span className="badge">{unseen}</span>}
        </button>}
        {forwarding && <Forward message={forwarding} targets={targets}
          onError={setError} onDone={() => setForwarding(null)} />}
        {suggestions.length > 0 && <div className="mentions">
          {suggestions.map((p) => <button key={p.id} type="button" className="quiet"
            onClick={() => {
              setText(text.slice(0, text.lastIndexOf('@')) + `@${p.display_name} `)
              box.current.focus()
            }}>@{p.display_name}</button>)}
        </div>}
        {replyTo && <div className="draft">
          <span>Replying to {nameOf(replyTo.sender_id)}: {snippet(replyTo).slice(0, 80)}</span>
          <button type="button" className="quiet" onClick={() => setReplyTo(null)}>Cancel</button>
        </div>}
        {editing && <div className="draft">
          <span>Editing message</span>
          <button type="button" className="quiet"
            onClick={() => { setEditing(null); setText(readDraft(chat.id)) }}>Cancel</button>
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
        {attachOpen && <div className="actions">
          <button type="button" onClick={() => choose('image/*,video/*')}>Photo or video</button>
          <button type="button" onClick={() => { setAttachOpen(false); setCamera(true) }}>Camera</button>
          <button type="button" onClick={() => choose('')}>File</button>
        </div>}
        <button type="button" className="quiet" aria-label="Attach" aria-expanded={attachOpen}
          disabled={busy || !!editing} onClick={() => setAttachOpen(!attachOpen)}>
          <Icon name="plus" />
        </button>
        <textarea ref={box} aria-label="Message" maxLength={4000} value={text}
          placeholder={drafts.length ? 'Add a caption' : 'Message'}
          rows={Math.min(5, text.split('\n').length)}
          onChange={(e) => {
            setText(e.target.value)
            if (e.target.value && !editing) sendTyping()
          }}
          onKeyDown={(e) => {
            // Enter sends on computers; Shift+Enter starts a new line
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing
              || !window.matchMedia('(hover: hover)').matches) return
            e.preventDefault()
            e.currentTarget.form.requestSubmit()
          }} />
        {!drafts.length && !editing && !text.trim()
          ? <VoiceButton disabled={busy} onError={setError}
              onRecorded={(file) => run(async () => {
                await sendFile(chat.id, file, '', replyTo?.id)
                notify(chat.id)
                setReplyTo(null)
              })} />
          : <button disabled={busy}>{busy ? '…' : editing ? 'Save' : 'Send'}</button>}
        {error && <p role="alert">{error}</p>}
      </form>
      {camera && <Camera onPhoto={(file) => pick([file])} onClose={() => setCamera(false)} />}
    </div>
  )
}
