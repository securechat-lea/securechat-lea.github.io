// Run once on your own computer. The secret key is typed in and never saved.
import { createInterface } from 'node:readline/promises'
import { createClient } from '@supabase/supabase-js'

const rl = createInterface({ input: process.stdin, output: process.stdout })
const key = (await rl.question('Secret key (sb_secret_...): ')).trim()
const name = (await rl.question('Your display name: ')).trim()
const digits = (await rl.question('Your 10-digit phone number: ')).replace(/\D/g, '')
const password = await rl.question('New password (12+ characters): ')
rl.close()

if (!name || digits.length !== 10 || password.length < 12) {
  console.log('Check the name, 10-digit number and password length, then run again.')
  process.exit(1)
}

const admin = createClient(process.env.VITE_SUPABASE_URL, key, {
  auth: { persistSession: false },
})

const { data, error } = await admin.auth.admin.createUser({
  phone: `+1${digits}`,
  password,
  phone_confirm: true,
})
if (error) {
  console.log('Could not create the account:', error.message)
  process.exit(1)
}

const profile = await admin.from('profiles')
  .insert({ id: data.user.id, display_name: name, is_owner: true })
if (profile.error) {
  await admin.auth.admin.deleteUser(data.user.id)
  console.log('Could not create the profile:', profile.error.message)
  process.exit(1)
}

console.log('Owner account created.')
