import { DEFAULT_LANG, isKey, t, type ErrKey, type Lang, type Vars } from '../i18n'

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'PROVIDER_AUTH'
  | 'PROVIDER_TIMEOUT'
  | 'PROVIDER_RATE_LIMIT'
  | 'PROVIDER_RESPONSE'
  | 'EXTRACTION_FAILED'
  | 'DATABASE_ERROR'
  | 'INTERNAL_ERROR'

/* Errors carry a dictionary key (err.*). `message` is the English text (logs, tests);
   safeError() translates it into the request's language for the person who sees it. */
export class AppError extends Error {
  public readonly key: ErrKey
  public readonly vars?: Vars
  constructor(
    public readonly code: ErrorCode,
    key: ErrKey,
    public readonly status = 500,
    public readonly retryable = false,
    public readonly details?: unknown,
    vars?: Vars
  ) {
    super(t('en', key, vars))
    this.name = 'AppError'
    this.key = key
    this.vars = vars
  }
}

export class ValidationError extends AppError {
  constructor(key: ErrKey, details?: unknown, vars?: Vars) {
    super('VALIDATION_ERROR', key, 400, false, details, vars)
  }
}

export class ProviderError extends AppError {
  constructor(code: ErrorCode, key: ErrKey, status = 502, retryable = false, vars?: Vars) {
    super(code, key, status, retryable, undefined, vars)
  }
}

/** A key from a zod issue message (schemas use err.* keys as messages), else the generic one. */
export const errKey = (message: unknown, fallback: ErrKey = 'err.invalid_request'): ErrKey =>
  isKey(message) && String(message).startsWith('err.') ? (message as ErrKey) : fallback

/** The key to store with a failed source (translated when shown). */
export const storedErrorKey = (error: unknown, fallback: ErrKey): ErrKey => (error instanceof AppError ? error.key : fallback)

export const safeError = (error: unknown, lang: Lang = DEFAULT_LANG) => {
  if (error instanceof AppError) {
    return { status: error.status, body: { error: { code: error.code, key: error.key, message: t(lang, error.key, error.vars), retryable: error.retryable } } }
  }
  console.error('Unhandled error', error instanceof Error ? { name: error.name, message: error.message } : error)
  return { status: 500, body: { error: { code: 'INTERNAL_ERROR', key: 'err.generic', message: t(lang, 'err.generic'), retryable: true } } }
}
