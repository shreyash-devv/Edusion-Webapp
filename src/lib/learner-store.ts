import { AppError } from './errors'
import { readDefaults, readProfile, type LearnerProfile } from './learner-profile'

/* Where learner profiles live: per note in sessions.learner_profile (migration 0009) and as the account's
   defaults in users.preferences.learner (next to the reading preferences, which PUT /auth/preferences keeps). */

/** The note's profile, or null (none chosen yet, or the column is missing before migration 0009). */
export async function sessionProfile(db: D1Database, sessionId: string): Promise<LearnerProfile | null> {
  try {
    const row = await db.prepare('SELECT learner_profile FROM sessions WHERE id=?').bind(sessionId).first<{ learner_profile: string | null }>()
    return readProfile(row?.learner_profile ?? null)
  } catch { return null }
}

export async function userDefaults(db: D1Database, userId: string) {
  const row = await db.prepare('SELECT preferences FROM users WHERE id=?').bind(userId).first<{ preferences: string | null }>()
  return readDefaults(row?.preferences)
}

/** Save the note's profile and make it the account's default (with the "don't ask again" flag). */
export async function saveLearner(db: D1Database, userId: string, sessionId: string, profile: LearnerProfile, skip: boolean) {
  const row = await db.prepare('SELECT preferences FROM users WHERE id=?').bind(userId).first<{ preferences: string | null }>()
  let prefs: Record<string, unknown> = {}
  try { prefs = row?.preferences ? JSON.parse(row.preferences) : {} } catch { prefs = {} }
  if (!prefs || typeof prefs !== 'object' || Array.isArray(prefs)) prefs = {}
  prefs.learner = { ...profile, skip }
  try {
    await db.batch([
      db.prepare('UPDATE sessions SET learner_profile=? WHERE id=?').bind(JSON.stringify(profile), sessionId),
      db.prepare('UPDATE users SET preferences=? WHERE id=?').bind(JSON.stringify(prefs), userId)
    ])
  } catch (error) { throw new AppError('DATABASE_ERROR', 'err.db', 500, true, error) }
  return { profile, skip }
}
