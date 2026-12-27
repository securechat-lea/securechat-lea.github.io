import { useEffect, useRef, useState } from 'react'

export default function Camera({ onPhoto, onClose }) {
  const video = useRef(null)
  const [facing, setFacing] = useState('environment')
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let stream
    let closed = false
    const stop = (s) => s?.getTracks().forEach((track) => track.stop())
    setReady(false)
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 } } })
      .then((next) => {
        if (closed) return stop(next)
        stream = next
        video.current.srcObject = next
      })
      .catch(() => setError('Couldn’t use the camera. Check your browser’s permission.'))
    return () => {
      closed = true
      stop(stream)
    }
  }, [facing])

  function capture() {
    const canvas = document.createElement('canvas')
    canvas.width = video.current.videoWidth
    canvas.height = video.current.videoHeight
    canvas.getContext('2d').drawImage(video.current, 0, 0)
    canvas.toBlob((blob) => {
      onPhoto(new File([blob], `photo-${Date.now()}.jpg`, { type: 'image/jpeg' }))
      onClose()
    }, 'image/jpeg', 0.9)
  }

  return (
    <div className="camera" role="dialog" aria-label="Camera">
      <video ref={video} autoPlay playsInline muted onLoadedData={() => setReady(true)} />
      {error && <p role="alert">{error}</p>}
      <div>
        <button type="button" onClick={onClose}>Cancel</button>
        <button type="button" disabled={!ready} onClick={capture}>Take photo</button>
        <button type="button"
          onClick={() => setFacing(facing === 'user' ? 'environment' : 'user')}>Flip</button>
      </div>
    </div>
  )
}
