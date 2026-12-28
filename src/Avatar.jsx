import { useEffect, useState } from 'react'
import { supabase } from './supabase.js'
import './profile.css'

const links = new Map()

export default function Avatar({ path, name }) {
  const [url, setUrl] = useState('')

  useEffect(() => {
    setUrl('')
    if (!path) return
    if (!links.has(path)) {
      links.set(path, supabase.storage.from('avatars').createSignedUrl(path, 604800)
        .then(({ data }) => data?.signedUrl ?? ''))
    }
    links.get(path).then(setUrl)
  }, [path])

  return url ? <img className="avatar" src={url} alt="" />
    : <span className="avatar" aria-hidden="true">{name?.[0]?.toUpperCase() ?? '?'}</span>
}
