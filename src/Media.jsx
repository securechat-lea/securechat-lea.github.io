import { useEffect, useState } from 'react'
import { supabase } from './supabase.js'
import { Photo, Voice } from './Players.jsx'

// Makes photos smaller. This also removes hidden location data.
async function shrink(file) {
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/heic'].includes(file.type)) return file
  try {
    const image = await createImageBitmap(file)
    const scale = Math.min(1, 2560 / Math.max(image.width, image.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(image.width * scale)
    canvas.height = Math.round(image.height * scale)
    const paint = canvas.getContext('2d')
    paint.fillStyle = '#fff'
    paint.fillRect(0, 0, canvas.width, canvas.height)
    paint.drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.85))
    return new File([blob], `${file.name.replace(/\.\w+$/, '')}.jpg`, { type: 'image/jpeg' })
  } catch {
    return file
  }
}

export async function sendFile(chatId, original, body = '', replyTo = null) {
  const file = await shrink(original)
  if (file.size > 50 * 1024 * 1024) throw new Error(`${file.name} is over 50 MB.`)
  const path = `${chatId}/${crypto.randomUUID()}`
  const upload = await supabase.storage.from('attachments').upload(path, file)
  if (upload.error) throw upload.error
  const { error } = await supabase.from('messages').insert({
    conversation_id: chatId,
    body,
    reply_to: replyTo,
    file_path: path,
    file_name: file.name,
    file_type: file.type || 'application/octet-stream',
  })
  if (error) throw error
}

export function Attachment({ message }) {
  const [url, setUrl] = useState('')
  const { file_path: path, file_name: name, file_type: type } = message
  const image = /^image\/(jpeg|png|gif|webp)$/.test(type)
  const audio = type.startsWith('audio/')
  const video = type.startsWith('video/')

  useEffect(() => {
    supabase.storage.from('attachments')
      .createSignedUrl(path, 3600, image || audio || video ? undefined : { download: name })
      .then(({ data }) => setUrl(data?.signedUrl ?? ''))
  }, [path, name, image, audio, video])

  if (!url) return <em>Loading file…</em>
  if (image) return <Photo url={url} name={name} />
  if (audio) return <Voice url={url} />
  if (video) return <video controls playsInline preload="metadata" src={url} />
  return <a href={url}>Download {name}</a>
}

export { VoiceButton } from './Recorder.jsx'
