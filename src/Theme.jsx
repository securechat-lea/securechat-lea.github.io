import { useState } from 'react'
import './themes.css'

const themes = { lagoon: 'Lagoon', sunset: 'Sunset', berry: 'Berry', meadow: 'Meadow' }
const dark = window.matchMedia('(prefers-color-scheme: dark)')

function read(key, fallback) {
  try { return localStorage.getItem(key) || fallback } catch { return fallback }
}

function current() {
  const theme = read('theme', 'lagoon')
  return {
    theme: themes[theme] ? theme : 'lagoon',
    // Follows the device until you choose
    mode: read('mode', dark.matches ? 'dark' : 'light'),
    size: read('size', 'medium'),
    pattern: read('pattern', 'on'),
  }
}

const apply = () => Object.assign(document.documentElement.dataset, current())
apply()
dark.addEventListener('change', apply)

export default function Appearance() {
  const [look, setLook] = useState(current)

  function change(key, value) {
    try { localStorage.setItem(key, value) } catch { /* lasts until reload */ }
    document.documentElement.dataset[key] = value
    setLook({ ...look, [key]: value })
  }

  return (
    <>
      <div className="swatches">
        {Object.entries(themes).map(([id, name]) => (
          <button key={id} type="button" data-swatch={id} aria-pressed={look.theme === id}
            onClick={() => change('theme', id)}>{name}</button>
        ))}
      </div>
      <label className="pick">
        <input type="checkbox" role="switch" checked={look.mode === 'dark'}
          onChange={(e) => change('mode', e.target.checked ? 'dark' : 'light')} />
        Dark mode
      </label>
      <label className="pick">
        <input type="checkbox" role="switch" checked={look.pattern === 'on'}
          onChange={(e) => change('pattern', e.target.checked ? 'on' : 'off')} />
        Chat pattern
      </label>
      <label>
        Text size
        <select value={look.size} onChange={(e) => change('size', e.target.value)}>
          <option value="small">Small</option>
          <option value="medium">Medium</option>
          <option value="large">Large</option>
        </select>
      </label>
    </>
  )
}
