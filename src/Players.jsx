import { useRef, useState } from 'react'
import Icon from './Icons.jsx'

const stop = (e) => e.stopPropagation()
export const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export function Photo({ url, name }) {
  const viewer = useRef(null)
  return (
    <>
      <button type="button" className="photo" aria-label={`Open ${name}`}
        onClick={() => viewer.current.showModal()}>
        <img src={url} alt={name} />
      </button>
      <dialog ref={viewer} className="viewer" onPointerDown={stop}
        onDoubleClick={stop} onContextMenu={stop}>
        <img src={url} alt={name} />
        <div>
          <a href={url} target="_blank" rel="noreferrer">Open original</a>
          <button type="button" onClick={() => viewer.current.close()}>Close</button>
        </div>
      </dialog>
    </>
  )
}

export function Voice({ url, seconds = 0 }) {
  const audio = useRef(null)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [length, setLength] = useState(seconds)
  const measure = () => {
    if (Number.isFinite(audio.current.duration)) setLength(audio.current.duration)
  }
  return (
    <span className="voice">
      <audio ref={audio} src={url} preload="metadata"
        onLoadedMetadata={measure} onDurationChange={measure}
        onTimeUpdate={() => setTime(audio.current.currentTime)}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onEnded={() => setTime(0)} />
      <button type="button" aria-label={playing ? 'Pause' : 'Play'}
        onClick={() => (playing ? audio.current.pause() : audio.current.play())}>
        <Icon name={playing ? 'pause' : 'play'} />
      </button>
      <input type="range" aria-label="Position" min="0" step="0.1"
        max={length || Math.max(time, 1)} value={time}
        onChange={(e) => { audio.current.currentTime = Number(e.target.value) }} />
      <small>{clock(time || length)}</small>
    </span>
  )
}
