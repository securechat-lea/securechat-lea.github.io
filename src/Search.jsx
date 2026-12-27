import { useEffect, useState } from 'react'
import { supabase } from './supabase.js'
import './search.css'

export default function Search({ chatId = null, label, describe, onPick }) {
  const [term, setTerm] = useState('')
  const [results, setResults] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const query = term.trim()
    setError('')
    if (query.length < 2) return setResults(null)
    let stale = false
    const timer = setTimeout(async () => {
      const { data, error } = await supabase.rpc('search_messages',
        { term: query, chat: chatId })
      if (stale) return
      if (error) setError(error.message)
      setResults(data)
    }, 300)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [term, chatId])

  return (
    <div className="search">
      <input type="search" aria-label={label} placeholder={label}
        value={term} onChange={(e) => setTerm(e.target.value)} />
      {error && <p role="alert">{error}</p>}
      {results && <div className="results">
        {!results.length && <p>No matches.</p>}
        {results.map((r) => (
          <button key={r.id} type="button" className="quiet"
            onClick={() => { setTerm(''); onPick(r) }}>
            <strong>{describe(r)}</strong>
            <span>{r.body || r.file_name}</span>
            <small>{new Date(r.created_at).toLocaleDateString()}</small>
          </button>
        ))}
      </div>}
    </div>
  )
}
