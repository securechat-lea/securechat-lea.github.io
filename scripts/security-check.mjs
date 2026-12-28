// Tries things that should be blocked. Sign in with your OWNER account.
import { createInterface } from 'node:readline/promises'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const rl = createInterface({ input: process.stdin, output: process.stdout })
const digits = (await rl.question('Your 10-digit phone number: ')).replace(/\D/g, '')
const password = await rl.question('Your password: ')
rl.close()

const make = () => createClient(process.env.VITE_SUPABASE_URL,
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } })

const member = make()
const login = await member.auth.signInWithPassword({ phone: `+1${digits}`, password })
if (login.error) {
  console.log('Could not sign in:', login.error.message)
  process.exit(1)
}

let failures = 0
function report(ok, what) {
  if (!ok) failures++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`)
}
const nothing = ({ data, error }) => Boolean(error) || !data?.length
const refused = ({ error }) => Boolean(error)
const fake = '+15555550199'

const visitor = make()
report(refused(await visitor.auth.signUp({ phone: fake, password: randomUUID() })),
  'Public sign-up is off')
for (const table of ['profiles', 'conversations', 'conversation_members', 'messages',
  'invites', 'recovery_codes', 'push_subscriptions', 'hidden_messages',
  'chat_settings', 'user_status']) {
  report(nothing(await visitor.from(table).select('*').limit(1)), `Visitors can't read ${table}`)
}
for (const bucket of ['attachments', 'avatars']) {
  report(nothing(await visitor.storage.from(bucket).list()), `Visitors can't list ${bucket}`)
}
report(refused(await visitor.rpc('chat_list')), 'Visitors can\'t list chats')
const invite = await visitor.functions.invoke('accounts',
  { body: { action: 'invite', phone: fake } })
report(Boolean(invite.data?.error), 'Visitors can\'t create invites')

for (const table of ['invites', 'recovery_codes', 'push_subscriptions']) {
  report(refused(await member.from(table).select('*').limit(1)), `Members can't read ${table}`)
}
report(refused(await member.from('profiles').update({ is_owner: true })
  .eq('id', login.data.user.id)), 'Members can\'t change who is owner')
report(refused(await member.rpc('end_sessions', { target: randomUUID() })),
  'Members can\'t sign others out')
report(refused(await member.rpc('user_id_by_phone', { number: fake })),
  'Members can\'t look up accounts by phone')

// Other people's settings and status must stay private
for (const table of ['chat_settings', 'user_status']) {
  const { data, error } = await member.from(table).select('user_id')
  report(!error && data.every((row) => row.user_id === login.data.user.id),
    `Members only see their own ${table}`)
}

await member.auth.signOut({ scope: 'local' })
console.log(failures ? `\n${failures} check(s) FAILED.` : '\nAll checks passed.')
