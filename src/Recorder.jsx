import { useEffect, useRef, useState } from 'react'
import Icon from './Icons.jsx'
import { Voice, clock } from './Players.jsx'

export function VoiceButton({ onRecorded, onError, disabled }) {
  const [levels, setLevels] = useState(null) // a list while recording
  const [seconds, setSeconds] = useState(0)
  const [take, setTake] = useState(null) // finished, waiting for review
  const stopper = useRef(null)
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      stopper.current?.(false)
    }
  }, [])
  useEffect(() => () => { if (take) URL.revokeObjectURL(take.url) }, [take])

  async function start() {
    const context = new AudioContext()
    let stream
    const release = () => {
      stream?.getTracks().forEach((track) => track.stop())
      context.close()
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!alive.current) return release()
      // MP4 plays on both iPhone and Android
      const type = MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : 'audio/webm'
      const recorder = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 32000 })
      const analyser = context.createAnalyser()
      analyser.fftSize = 256
      context.createMediaStreamSource(stream).connect(analyser)
      context.resume()

      const samples = new Uint8Array(analyser.fftSize)
      const parts = []
      const started = Date.now()
      let keep = false
      const meter = setInterval(() => {
        analyser.getByteTimeDomainData(samples)
        const peak = samples.reduce((max, v) => Math.max(max, Math.abs(v - 128)), 0)
        setLevels((all) => [...(all ?? []).slice(-39), Math.min(1, peak / 64)])
        setSeconds((Date.now() - started) / 1000)
        if (Date.now() - started >= 120000) stopper.current?.(true)
      }, 100)

      recorder.ondataavailable = (e) => parts.push(e.data)
      recorder.onstop = () => {
        clearInterval(meter)
        release()
        if (!alive.current) return
        setLevels(null)
        if (!keep) return
        const file = new File(parts, type === 'audio/mp4' ? 'voice.m4a' : 'voice.webm', { type })
        setTake({ file, url: URL.createObjectURL(file), seconds: (Date.now() - started) / 1000 })
      }
      stopper.current = (save) => {
        keep = save
        stopper.current = null
        recorder.stop()
      }
      recorder.start()
      setSeconds(0)
      setLevels([])
    } catch {
      release()
      onError('Couldn’t use the microphone. Check your browser’s permission.')
    }
  }

  async function send() {
    // Keeps the recording if sending fails
    if ((await onRecorded(take.file)) !== false && alive.current) setTake(null)
  }

  if (take) {
    return (
      <div className="recorder">
        <button type="button" className="quiet" aria-label="Delete recording"
          disabled={disabled} onClick={() => setTake(null)}><Icon name="trash" /></button>
        <Voice url={take.url} seconds={take.seconds} />
        <button type="button" disabled={disabled} onClick={send}>Send</button>
      </div>
    )
  }
  if (levels) {
    return (
      <div className="recorder">
        <button type="button" className="quiet" aria-label="Cancel recording"
          onClick={() => stopper.current?.(false)}><Icon name="trash" /></button>
        <span className="dot" role="status" aria-label="Recording" />
        <span className="wave" aria-hidden="true">
          {levels.map((level, i) => <i key={i} style={{ height: `${10 + level * 90}%` }} />)}
        </span>
        <small>{clock(seconds)}</small>
        <button type="button" aria-label="Stop and listen"
          onClick={() => stopper.current?.(true)}><Icon name="stop" /></button>
      </div>
    )
  }
  return (
    <button type="button" className="quiet" aria-label="Record voice message"
      disabled={disabled} onClick={start}><Icon name="mic" /></button>
  )
}
