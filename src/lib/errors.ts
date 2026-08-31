export type ErrorCode =
  | 'VALIDATION_ERROR'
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

export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly status = 500,
    public readonly retryable = false,
    public readonly details?: unknown
  ) {
    super(message)
    this.name = 'AppError'
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super('VALIDATION_ERROR', message, 400, false, details)
  }
}

export class ProviderError extends AppError {
  constructor(code: ErrorCode, message: string, status = 502, retryable = false) {
    super(code, message, status, retryable)
  }
}

export const safeError = (error: unknown) => {
  if (error instanceof AppError) {
    return { status: error.status, body: { error: { code: error.code, message: error.message, retryable: error.retryable } } }
  }
  console.error('Unhandled error', error instanceof Error ? { name: error.name, message: error.message } : error)
  return { status: 500, body: { error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.', retryable: true } } }
}
