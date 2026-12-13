import { describe, expect, it } from 'vitest'
import { hashPassword, verifyPassword } from '../src/lib/auth'
import { loginInput, signupInput } from '../src/validation/schemas'

describe('password hashing', () => {
  it('verifies the right password and rejects a wrong one', async () => {
    const { hash, salt } = await hashPassword('correct horse battery')
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(await verifyPassword('correct horse battery', hash, salt)).toBe(true)
    expect(await verifyPassword('wrong password', hash, salt)).toBe(false)
  })
  it('uses a fresh salt for each hash', async () => {
    const a = await hashPassword('same password')
    const b = await hashPassword('same password')
    expect(a.salt).not.toBe(b.salt)
    expect(a.hash).not.toBe(b.hash)
  })
})

describe('auth input validation', () => {
  it('normalises email and enforces password length', () => {
    const parsed = signupInput.safeParse({ name: 'Ada', email: '  Ada@Example.COM ', password: 'longenough' })
    expect(parsed.success && parsed.data.email).toBe('ada@example.com')
    expect(signupInput.safeParse({ name: 'Ada', email: 'ada@example.com', password: 'short' }).success).toBe(false)
    expect(loginInput.safeParse({ email: 'not-an-email', password: 'x' }).success).toBe(false)
  })
})
