import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase.js'
import Icon from './Icons.jsx'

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
  if (image) return <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={name} /></a>
  if (audio) return <audio controls preload="metadata" src={url} />
  if (video) return <video controls playsInline preload="metadata" src={url} />
  return <a href={url}>Download {name}</a>
}

export function VoiceButton({ onRecorded, onError, disabled }) {
  const [recording, setRecording] = useState(false)
  const recorder = useRef(null)

  function stop(keep) {
    const active = recorder.current
    if (!active) return
    active.keep = keep
    recorder.current = null
    active.stop()
  }
  useEffect(() => () => stop(false), [])

  async function start() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      // MP4 plays on both iPhone and Android
      const type = MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : 'audio/webm'
      const active = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 32000 })
      const parts = []
      active.ondataavailable = (e) => parts.push(e.data)
      const limit = setTimeout(() => stop(true), 120000)
      active.onstop = () => {
        clearTimeout(limit)
        stream.getTracks().forEach((track) => track.stop())
        setRecording(false)
        const extension = type === 'audio/mp4' ? 'm4a' : 'webm'
        if (active.keep) onRecorded(new File(parts, `voice.${extension}`, { type }))
      }
      active.start()
      recorder.current = active
      setRecording(true)
    } catch {
      onError('Couldn’t use the microphone. Check your browser’s permission.')
    }
  }

  if (recording) {
    return <>
      <button type="button" onClick={() => stop(true)}>Send voice</button>
      <button type="button" className="quiet" onClick={() => stop(false)}>Cancel</button>
    </>
  }
  return <button type="button" className="quiet" aria-label="Record voice message"
    disabled={disabled} onClick={start}><Icon name="mic" /></button>
}
