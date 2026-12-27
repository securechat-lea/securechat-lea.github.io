import { useEffect } from 'react'
import { supabase } from './supabase.js'

// Loads now, on every change, on reconnect and when the app is reopened
export function useLive(table, filter, load) {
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
