import { createClient } from '@supabase/supabase-js'

// The session is saved on the device and renewed automatically.
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  { auth: { experimental: { passkey: true } } },
)
