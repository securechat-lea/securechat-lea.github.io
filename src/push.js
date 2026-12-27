import { supabase } from './supabase.js'

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js')

export async function enablePush() {
  if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) {
    throw new Error('Notifications aren’t available here. On iPhone, open the home screen app.')
  }
  if (await Notification.requestPermission() !== 'granted') {
    throw new Error('Notifications are blocked. Allow them in your device settings.')
  }
  const key = import.meta.env.VITE_VAPID_PUBLIC_KEY.replace(/-/g, '+').replace(/_/g, '/')
  const worker = await navigator.serviceWorker.ready
  const subscription = await worker.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: Uint8Array.from(atob(key), (c) => c.charCodeAt(0)),
  })
  const { endpoint, keys } = subscription.toJSON()
  const { error } = await supabase.rpc('save_push',
    { sub_endpoint: endpoint, sub_key: keys.p256dh, sub_secret: keys.auth })
  if (error) throw error
}

export async function disablePush() {
  const worker = await navigator.serviceWorker?.getRegistration()
  const subscription = await worker?.pushManager?.getSubscription()
  await subscription?.unsubscribe()
}

export const notify = (chatId) => supabase.functions.invoke('notify', { body: { chatId } })
