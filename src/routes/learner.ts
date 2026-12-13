/* Brief setup API (login required; the note must belong to the logged-in user):
   GET /api/learner                → { profile, skip }   the account's last choices (profile null before the first setup)
   PUT /api/sessions/:id/learner   { profile, skip? } → { profile, skip }
        saves the note's profile (sessions.learner_profile) and makes it the account's default.
   Every value is validated against an allowlist (src/lib/learner-profile.ts); the free-text focus is cleaned and capped. */
import { Hono } from 'hono'
import type { AppEnv } from '../types/models'
import { requireUser } from '../lib/auth'
import { ValidationError, errKey } from '../lib/errors'
import { assertSessionOwner } from '../db/repository'
import { idParam } from '../validation/schemas'
import { learnerSaveInput } from '../lib/learner-profile'
import { saveLearner, userDefaults } from '../lib/learner-store'

export const learner = new Hono<AppEnv>()
learner.use('/learner', requireUser)
learner.use('/sessions/:id/learner', requireUser)

learner.get('/learner', async (c) => c.json(await userDefaults(c.env.DB, c.get('user').id)))

learner.put('/sessions/:id/learner', async (c) => {
  const id = idParam.safeParse(c.req.param('id'))
  if (!id.success) throw new ValidationError('err.invalid_request')
  await assertSessionOwner(c.env.DB, id.data, c.get('user').id)
  const input = learnerSaveInput.safeParse(await c.req.json().catch(() => null))
  if (!input.success) throw new ValidationError(errKey(input.error.issues[0]?.message))
  return c.json(await saveLearner(c.env.DB, c.get('user').id, id.data, input.data.profile, !!input.data.skip))
})
