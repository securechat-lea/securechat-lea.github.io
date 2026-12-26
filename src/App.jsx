const messages = [
  { from: 'them', text: 'Is this our new chat?' },
  { from: 'me', text: 'Yes. Invite only, just for us.' },
  { from: 'them', text: 'Nice. When can I join?' },
  { from: 'me', text: 'Soon. We’re still building it.' },
]

export default function App() {
  return (
    <main className="screen">
      <header>
        <h1>Secure Chat</h1>
        <p>A private chat for invited people.</p>
      </header>

      <ul className="thread" aria-label="Example conversation">
        {messages.map((m) => (
          <li key={m.text} className={`bubble ${m.from}`}>
            {m.text}
          </li>
        ))}
      </ul>

      <footer>Sign-in is coming soon.</footer>
    </main>
  )
}
