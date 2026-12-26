import { createClient } from 'npm:@supabase/supabase-js@2'

const admin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!)['default'],
  { auth: { persistSession: false, experimental: { passkey: true } } },
)

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function makeCode(length: number) {
  const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  return Array.from(crypto.getRandomValues(new Uint32Array(length)),
    (n) => letters[n % letters.length]).join('')
}

async function hash(code: string) {
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, '')
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(clean))
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')
}

async function activeProfile(id: string) {
  const { data } = await admin.from('profiles').select('*')
    .eq('id', id).is('removed_at', null).maybeSingle()
  return data
}

async function newRecovery(userId: string) {
  const code = makeCode(16)
  const { error } = await admin.from('recovery_codes')
    .upsert({ user_id: userId, code_hash: await hash(code) })
  if (error) throw error
  return code
}

// Marks an invite as used in one step, so it cannot be used twice
async function claim(code: string, phone: string, kind: string) {
  const { data } = await admin.from('invites')
    .update({ used_at: new Date().toISOString() })
    .eq('code_hash', await hash(code)).eq('phone', phone).eq('kind', kind)
    .is('used_at', null).gt('expires_at', new Date().toISOString())
    .select().maybeSingle()
  return data
}

async function handle(req: Request) {
  const { action, phone, code, name, password, kind = 'join' } = await req.json()

  if (action === 'invite' || action === 'recovery_code') {
    const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
    const { data } = await admin.auth.getUser(token)
    const me = data.user && await activeProfile(data.user.id)
    if (!me) return { error: 'Please sign in again.' }
    if (action === 'recovery_code') return { recovery: await newRecovery(me.id) }

    if (!['join', 'recovery'].includes(kind)) return { error: 'Unknown invite type.' }
    if (kind === 'recovery' && !me.is_owner) return { error: 'Only the owner can do that.' }
    if (!/^\+1\d{10}$/.test(phone)) return { error: 'Enter a 10-digit phone number.' }
    const { data: existing } = await admin.rpc('user_id_by_phone', { number: phone })
    if (kind === 'join' && existing) return { error: 'That number already has an account.' }
    if (kind === 'recovery' && !existing) return { error: 'No member has that number.' }

    const invite = makeCode(10)
    const { error } = await admin.from('invites')
      .insert({ code_hash: await hash(invite), phone, kind, invited_by: me.id })
    if (error) throw error
    return { code: invite }
  }

  if (!password || password.length < 12) return { error: 'Use at least 12 characters.' }

  if (action === 'join') {
    if (!name?.trim()) return { error: 'Enter your name.' }
    const invite = await claim(code, phone, 'join')
    if (!invite) return { error: 'That invite isn’t valid for this number.' }
    const release = () => admin.from('invites').update({ used_at: null }).eq('id', invite.id)

    const { data, error } = await admin.auth.admin
      .createUser({ phone, password, phone_confirm: true })
    if (error) {
      await release()
      return { error: error.message }
    }
    const profile = await admin.from('profiles').insert({
      id: data.user.id, display_name: name.trim().slice(0, 40), invited_by: invite.invited_by,
    })
    if (profile.error) {
      await admin.auth.admin.deleteUser(data.user.id)
      await release()
      throw profile.error
    }
    return { recovery: await newRecovery(data.user.id) }
  }

  if (action === 'recover') {
    const invalid = { error: 'That code isn’t valid for this number.' }
    const { data: userId } = await admin.rpc('user_id_by_phone', { number: phone })
    if (!userId || !(await activeProfile(userId))) return invalid

    const { data: saved } = await admin.from('recovery_codes').select('user_id')
      .eq('user_id', userId).eq('code_hash', await hash(code)).maybeSingle()
    if (!saved && !(await claim(code, phone, 'recovery'))) return invalid

    const { error } = await admin.auth.admin.updateUserById(userId, { password })
    if (error) return { error: error.message }
    // A lost device may hold a passkey, so remove them all
    const keys = await admin.auth.admin.passkey.listPasskeys({ userId })
    if (keys.error) throw keys.error
    for (const key of keys.data ?? []) {
      const removed = await admin.auth.admin.passkey.deletePasskey({ userId, passkeyId: key.id })
      if (removed.error) throw removed.error
    }
    const ended = await admin.rpc('end_sessions', { target: userId })
    if (ended.error) throw ended.error
    return { recovery: await newRecovery(userId) }
  }

  return { error: 'Unknown request.' }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    return Response.json(await handle(req), { headers: cors })
  } catch (error) {
    console.error(error)
    return Response.json({ error: 'Something went wrong.' }, { headers: cors })
  }
})
