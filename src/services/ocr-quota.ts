/* Remembers that the OCR model has no quota (Mistral answers 429 with x-ratelimit-limit-req-minute: 0),
   so later uploads skip it instead of collecting another 429. Kept in D1 so every isolate knows,
   with a copy in memory to save the query. Re-checked after the TTL, in case the plan changes. */

const FLAG = 'ocr_no_quota'
const TTL_MS = 24 * 60 * 60 * 1000
let memo: { until: number } | null = null

type Env = { DB: D1Database; MISTRAL_OCR?: string }

/** 'off' disables the OCR model completely; anything else ('auto', unset) uses it while it has quota. */
export async function ocrModelUsable(env: Env, now = Date.now()): Promise<boolean> {
  if ((env.MISTRAL_OCR || 'auto').trim().toLowerCase() === 'off') return false
  if (memo && memo.until > now) return false
  try {
    const row = await env.DB.prepare('SELECT until_ms FROM provider_flags WHERE name=?').bind(FLAG).first<{ until_ms: number }>()
    if (row && row.until_ms > now) { memo = { until: row.until_ms }; return false }
  } catch (error) {
    // table missing (migration not applied yet): behave as before, just without the memory
    console.warn('provider_flags unavailable', (error as Error)?.message)
  }
  return true
}

export async function rememberNoOcrQuota(env: Env, now = Date.now()) {
  memo = { until: now + TTL_MS }
  try {
    await env.DB.prepare('INSERT INTO provider_flags (name,until_ms) VALUES (?,?) ON CONFLICT(name) DO UPDATE SET until_ms=excluded.until_ms').bind(FLAG, memo.until).run()
  } catch (error) {
    console.warn('provider_flags write failed', (error as Error)?.message)
  }
}

/** test helper */
export const resetOcrQuotaMemo = () => { memo = null }
