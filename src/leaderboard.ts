import { FunctionsHttpError } from '@supabase/supabase-js'
import { ensureAnonymousUser, supabase } from './supabase'
import { forgetPendingRun, readPendingRuns } from './pendingRuns'

export const isConfigured = () => Boolean(supabase)

export type TowerBlockProfile = {
  x: number
  width: number
}

export type TowerProfile = {
  blocks: TowerBlockProfile[]
  perfectLevels: number[]
}

export type LeaderboardEntry = {
  rank: number
  display_name: string
  height: number
  perfects: number
  tower_profile: TowerProfile | null
  is_you: boolean
}

export type ScoreSubmission = {
  accepted: true
  personalBest: boolean
  height: number
  perfects: number
}

function requireSupabase() {
  if (!supabase) throw new Error('Add the Supabase URL and publishable key to connect.')
  return supabase
}

export async function connectAnonymousPlayer() {
  const user = await ensureAnonymousUser()
  const name = await ensurePlayerProfile(user.id)
  return { id: user.id, name }
}

export async function ensurePlayerProfile(userId: string) {
  const client = requireSupabase()
  const generatedName = `Beacon-${userId.replaceAll('-', '').slice(0, 4).toUpperCase()}`
  const { error: createError } = await client
    .from('player_profiles')
    .upsert({ user_id: userId, display_name: generatedName }, {
      onConflict: 'user_id',
      ignoreDuplicates: true,
    })
  if (createError) throw createError

  const { data, error } = await client
    .from('player_profiles')
    .select('display_name')
    .eq('user_id', userId)
    .single()
  if (error) throw error
  return data.display_name
}

export async function getDailyLeaderboard(challengeDate: string) {
  const { data, error } = await requireSupabase().rpc('get_daily_leaderboard', {
    p_challenge_date: challengeDate,
  })
  if (error) throw error
  return (data ?? []) as LeaderboardEntry[]
}

export async function savePlayerName(userId: string, displayName: string) {
  const cleanName = displayName.trim()
  if (!/^[A-Za-z0-9 _-]{3,18}$/.test(cleanName)) {
    throw new Error('Use 3–18 letters, numbers, spaces, dashes, or underscores.')
  }

  const { data, error } = await requireSupabase()
    .from('player_profiles')
    .update({ display_name: cleanName })
    .eq('user_id', userId)
    .select('display_name')
    .single()
  if (error?.code === '23514') throw new Error(error.message)
  if (error) throw error
  return data.display_name
}

type ScoreReplay = { placementTicks: number[]; usedNarrowSnap?: boolean }

export async function submitDailyScore(challengeDate: string, { placementTicks, usedNarrowSnap }: ScoreReplay) {
  const client = requireSupabase()
  if (usedNarrowSnap) {
    const rules = await client.functions.invoke('submit-score', { method: 'GET' })
    if (rules.error || rules.data?.narrowSnap !== true) {
      throw new Error('The board couldn’t verify this narrow landing yet. Retry score sync later.')
    }
  }
  const { data, error } = await client.functions.invoke('submit-score', {
    body: { challengeDate, placementTicks },
  })
  if (!error && data?.accepted === true) {
    forgetPendingRun(challengeDate, placementTicks)
    return data as ScoreSubmission
  }

  const status = error instanceof FunctionsHttpError ? (error.context as Response).status : 0
  if (status === 400 || status === 413) {
    forgetPendingRun(challengeDate, placementTicks)
    const body = await (error.context as Response).json().catch(() => null)
    throw new Error(typeof body?.error === 'string' ? body.error : 'This run could not be verified.')
  }
  const saved = readPendingRuns()[challengeDate]
  throw new Error(saved && JSON.stringify(saved.placementTicks) === JSON.stringify(placementTicks)
    ? 'Could not sync · saved on this device and will retry on your next visit.'
    : 'Could not sync this run. Please try again.')
}

export async function retryPendingRuns(currentTicks: number[] | null, currentDate: string) {
  for (const [challengeDate, run] of Object.entries(readPendingRuns())) {
    if (challengeDate === currentDate && JSON.stringify(run.placementTicks) === JSON.stringify(currentTicks)) continue
    await submitDailyScore(challengeDate, run).catch(() => undefined)
  }
}
