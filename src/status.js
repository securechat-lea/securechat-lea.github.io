import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase.js'

// Tells the server you're here while the app is on screen
export function useHeartbeat() {
  useEffect(() => {
    const beat = () => { if (!document.hidden) supabase.rpc('touch').then(() => {}) }
    beat()
    const timer = setInterval(beat, 30000)
    document.addEventListener('visibilitychange', beat)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', beat)
    }
  }, [])
}

let leaving = Promise.resolve()
const isOnline = (p) => p.last_seen && Date.now() - new Date(p.last_seen) < 70000

export function useStatus(chat, userId, nameOf) {
  const [seen, setSeen] = useState([])
  const [sharing, setSharing] = useState(false)
  const [typing, setTyping] = useState([])
  const channel = useRef(null)
  const lastSent = useRef(0)

  useEffect(() => {
    let closed = false
    async function refresh() {
      const [own, others] = await Promise.all([
        supabase.from('user_status').select('sharing').eq('user_id', userId).maybeSingle(),
        supabase.rpc('chat_status', { chat: chat.id }),
      ])
      if (closed) return
      setSharing(!own.error && (own.data?.sharing ?? true))
      setSeen(others.data ?? [])
    }
    refresh()
    const timer = setInterval(refresh, 20000)
    window.addEventListener('sharing-changed', refresh)
    return () => {
      closed = true
      clearInterval(timer)
      window.removeEventListener('sharing-changed', refresh)
    }
  }, [chat.id, userId])

  useEffect(() => {
    if (!sharing) return
    let closed = false
    let room
    const timers = {}
    leaving.then(() => supabase.realtime.setAuth()).then(() => {
      if (closed) return
      room = supabase.channel(`typing:${chat.id}`, { config: { private: true } })
      room.on('broadcast', { event: 'typing' }, ({ payload }) => {
        setTyping((all) => [...new Set([...all, payload.id])])
        clearTimeout(timers[payload.id])
        timers[payload.id] = setTimeout(
          () => setTyping((all) => all.filter((id) => id !== payload.id)), 3000)
      }).subscribe((state) => { if (state === 'SUBSCRIBED') channel.current = room })
    })
    return () => {
      closed = true
      channel.current = null
      setTyping([])
      Object.values(timers).forEach(clearTimeout)
      if (room) leaving = supabase.removeChannel(room)
    }
  }, [chat.id, sharing])

  function sendTyping() {
    if (!channel.current || Date.now() - lastSent.current < 2000) return
    lastSent.current = Date.now()
    channel.current.send({ type: 'broadcast', event: 'typing', payload: { id: userId } })
  }

  let line = ''
  if (sharing && typing.length) {
    line = chat.is_group ? `${typing.map(nameOf).join(', ')} typing…` : 'typing…'
  } else if (sharing) {
    const online = seen.filter(isOnline)
    if (chat.is_group) line = online.length ? `${online.length} online` : ''
    else if (online.length) line = 'online'
    else if (seen[0]?.last_seen) {
      line = `last seen ${new Date(seen[0].last_seen).toLocaleString([],
        { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`
    }
  }
  return { line, sendTyping }
}
