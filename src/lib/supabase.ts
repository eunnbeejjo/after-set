import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

export const EVENT_SLUG = (import.meta.env.VITE_EVENT_SLUG as string | undefined) || 'xmas-2026'

export const isConfigured = Boolean(url && key)

/** 환경 변수가 없으면 null — 앱은 설정 안내 화면을 보여준다. */
export const supabase: SupabaseClient | null = isConfigured
  ? createClient(url!, key!, { auth: { persistSession: false } })
  : null
