// Saves chats and files to a folder OUTSIDE the project, so they never reach GitHub.
import { createInterface } from 'node:readline/promises'
import { mkdir, writeFile, access } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, dirname } from 'node:path'
import { createClient } from '@supabase/supabase-js'

const rl = createInterface({ input: process.stdin, output: process.stdout })
const key = (await rl.question('Secret key (sb_secret_...): ')).trim()
rl.close()

const admin = createClient(process.env.VITE_SUPABASE_URL, key, { auth: { persistSession: false } })

async function all(table, order) {
  const rows = []
  for (let from = 0; ; from += 1000) {
    let query = admin.from(table).select('*')
    for (const column of order) query = query.order(column)
    const { data, error } = await query.range(from, from + 999)
    if (error) throw new Error(`${table}: ${error.message}`)
    rows.push(...data)
    if (data.length < 1000) return rows
  }
}

const backup = {
  profiles: await all('profiles', ['id']),
  conversations: await all('conversations', ['id']),
  conversation_members: await all('conversation_members', ['conversation_id', 'user_id']),
  messages: (await all('messages', ['created_at', 'id']))
    .filter((m) => !m.expires_at || new Date(m.expires_at) > new Date()),
}

const folder = join(homedir(), 'SecureChatBackups')
await mkdir(folder, { recursive: true })
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
await writeFile(join(folder, `chats-${stamp}.json`), JSON.stringify(backup, null, 2))

let saved = 0
let failed = 0
for (const { file_path: path } of backup.messages) {
  if (!path) continue
  const target = join(folder, 'files', path)
  // Skip files saved by an earlier backup
  if (await access(target).then(() => true, () => false)) continue
  const { data, error } = await admin.storage.from('attachments').download(path)
  if (error) {
    failed++
    continue
  }
  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, Buffer.from(await data.arrayBuffer()))
  saved++
}

console.log(`Saved ${backup.messages.length} messages and ${saved} new files to ${folder}`)
if (failed) console.log(`${failed} files could not be downloaded.`)
