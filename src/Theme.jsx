import { useState } from 'react'
import './themes.css'

function saved() {
  try { return localStorage.getItem('theme') || 'teal' } catch { return 'teal' }
}
document.documentElement.dataset.theme = saved()

export default function ThemePicker() {
  const [theme, setTheme] = useState(saved)

  function change(value) {
    setTheme(value)
    document.documentElement.dataset.theme = value
    try { localStorage.setItem('theme', value) } catch { /* lasts until reload */ }
  }

  return (
    <label>
      Theme
      <select value={theme} onChange={(e) => change(e.target.value)}>
        <option value="teal">Teal</option>
        <option value="blue">Blue</option>
        <option value="plum">Plum</option>
      </select>
    </label>
  )
}
