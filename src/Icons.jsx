const paths = {
  play: 'M8 5l11 7-11 7z', pause: 'M9 5v14M15 5v14',
  stop: 'M7 7h10v10H7z', trash: 'M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13',
  down: 'M6 9l6 6 6-6', smile: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 14c2 3 6 3 8 0M9 9h.01M15 9h.01',
  chat: 'M4 5h16v11H9l-5 4z', users: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19c0-6 12-6 12 0M16 6a3 3 0 0 1 0 6M18 15c2 1 3 2 3 4',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v3M12 18v3M3 12h3M18 12h3M6 6l2 2M16 16l2 2M6 18l2-2M16 8l2-2',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4', plus: 'M12 5v14M5 12h14', back: 'M15 5l-7 7 7 7',
  mic: 'M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM6 11c0 8 12 8 12 0M12 17v4', more: 'M5 12h.01M12 12h.01M19 12h.01',
  camera: 'M4 8h4l2-3h4l2 3h4v11H4zM12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
}

export default function Icon({ name, size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  )
}
