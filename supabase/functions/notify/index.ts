import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

const admin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!)['default'],
  { auth: { persistSession: false } },
)

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

async function notify(req: Request) {
  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
  const { data: { user } } = await admin.auth.getUser(token)
  if (!user) return
  const { chatId } = await req.json()

  // Only for a message this person sent in the last minute
  const { data: sent } = await admin.from('messages').select('id, mentions')
    .eq('conversation_id', chatId).eq('sender_id', user.id).is('deleted_at', null)
    .gt('created_at', new Date(Date.now() - 60000).toISOString()).limit(1)
  if (!sent?.length) return

  const { data: sender } = await admin.from('profiles')
    .select('display_name').eq('id', user.id).is('removed_at', null).single()
  const { data: members } = await admin.from('conversation_members')
    .select('user_id, profiles!inner(removed_at)')
    .eq('conversation_id', chatId).neq('user_id', user.id).is('profiles.removed_at', null)
  if (!sender || !members?.length) return
  // Muted people are skipped unless the message mentions them
  const mentioned = new Set(sent.flatMap((m) => m.mentions))
  const { data: muted } = await admin.from('chat_settings').select('user_id')
    .eq('conversation_id', chatId).gt('muted_until', new Date().toISOString())
  const quiet = new Set((muted ?? []).map((m) => m.user_id))
  const { data: devices } = await admin.from('push_subscriptions').select('*')
    .in('user_id', members.map((m) => m.user_id)
      .filter((id) => !quiet.has(id) || mentioned.has(id)))

  await Promise.allSettled((devices ?? []).map(async (device) => {
    const payload = JSON.stringify({
      title: sender.display_name, tag: chatId, mention: mentioned.has(device.user_id),
    })
    const push = webpush.generateRequestDetails(
      { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth_key } },
      payload,
      {
        TTL: 86400,
        urgency: 'high', // lets sleeping Android phones receive it promptly
        vapidDetails: {
          subject: 'https://securechat-lea.github.io',
          publicKey: Deno.env.get('VAPID_PUBLIC_KEY')!,
          privateKey: Deno.env.get('VAPID_PRIVATE_KEY')!,
        },
      },
    )
    const response = await fetch(push.endpoint,
      { method: push.method, headers: push.headers, body: push.body })
    console.log('Push', new URL(device.endpoint).hostname, response.status)
    if (response.status === 404 || response.status === 410) {
      await admin.from('push_subscriptions').delete().eq('endpoint', device.endpoint)
    } else if (!response.ok) {
      console.error('Push failed', response.status, await response.text())
    }
  }))
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    await notify(req)
  } catch (error) {
    console.error(error)
  }
  return Response.json({}, { headers: cors })
})
