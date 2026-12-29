import { supabase } from './supabase.js'

export function toPhone(input) {
  let digits = input.replace(/\D/g, '')
  if (digits.length === 11 && digits.startsWith('1')) digits = digits.slice(1)
  return digits.length === 10 ? `+1${digits}` : null
}

export async function call(body) {
  const { data, error } = await supabase.functions.invoke('accounts', { body })
  if (error) throw new Error('Couldn’t reach the server. Try again.')
  if (data.error) throw new Error(data.error)
  return data
}

export function Field({ label, ...props }) {
  return (
    <label>
      {label}
      <input required {...props} />
    </label>
  )
}

