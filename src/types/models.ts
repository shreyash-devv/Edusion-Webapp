import type { Lang } from '../i18n'
export type SourceType = 'text' | 'youtube' | 'pdf' | 'docx' | 'image'
export type ProcessingStatus = 'pending' | 'processing' | 'completed' | 'failed'
export type AssetType = 'flashcards' | 'quiz' | 'report' | 'mindmap'

export interface Bindings {
  DB: D1Database
  UPLOADS: R2Bucket
  MISTRAL_API_KEY: string
  YOUTUBE_TRANSCRIPT_API_KEY: string
  MISTRAL_MODEL?: string
  MISTRAL_OCR_MODEL?: string
  /** vision chat model used to read images when the OCR model has no quota */
  MISTRAL_VISION_MODEL?: string
  /** which AI provider to use (src/ai/index.ts): "auto" (default: Gemini when GEMINI_API_KEY is set, else Mistral), "gemini", "mistral" */
  AI_PROVIDER?: string
  /** Google Gemini key (server-only secret) */
  GEMINI_API_KEY?: string
  /** model for brief and report (src/ai/routing.ts); default gemini-3.5-flash */
  GEMINI_MODEL_HEAVY?: string
  /** model for everything else, and the heavy model's fallback; default gemini-3.5-flash-lite; "none": heavy serves all */
  GEMINI_MODEL_LIGHT?: string
  /** older name for GEMINI_MODEL_HEAVY */
  GEMINI_MODEL?: string
  /** older name for GEMINI_MODEL_LIGHT */
  GEMINI_FALLBACK_MODEL?: string
  /** thinking level: minimal | low (default) | medium | high | default (the model's own) */
  GEMINI_THINKING?: string
  /** one-call threshold in estimated tokens when Gemini is the provider (default 200000) */
  GEMINI_DIRECT_TOKENS?: string
  /** override of https://generativelanguage.googleapis.com/v1beta (a proxy, or a local mock in tests) */
  GEMINI_BASE_URL?: string
  /** override of https://api.mistral.ai/v1 (a proxy or AI Gateway, or a local mock in tests) */
  MISTRAL_BASE_URL?: string
  MAX_UPLOAD_BYTES?: string
  /** "auto" (default): use the OCR model while it has quota; "off": never call it */
  MISTRAL_OCR?: string
  /** most scanned PDF pages read by OCR per upload (default 30) */
  PDF_OCR_MAX_PAGES?: string
}

export interface AuthUser {
  language?: string | null
  id: string
  email: string
  name: string
}

export type AppEnv = { Bindings: Bindings; Variables: { user: AuthUser; lang: Lang; langFromCookie: boolean } }

export interface SourceRecord {
  id: string
  session_id: string
  type: SourceType
  name: string
  original_reference: string | null
  object_key: string | null
  extraction_status: ProcessingStatus
  extracted_content: string | null
  metadata: string | null
  error_message: string | null
  created_at: string
  updated_at: string
}

export interface SessionRecord {
  id: string
  title: string
  status: ProcessingStatus
  owner_id?: string | null
  created_at: string
  updated_at: string
}

export interface BriefContent {
  subject: string
  summary: string
  sections: Array<{ id: string; title: string; items: Array<{ lead?: string; body: string }> }>
  sourceCount?: number
}

export interface Flashcard {
  question: string
  answer: string
  source: string
}

export interface QuizQuestion {
  type: 'multiple_choice' | 'true_false'
  question: string
  choices: string[]
  correctIndex: number
  explanation: string
}

export interface ReportContent {
  title: string
  sections: Array<{ heading: string; paragraphs: string[]; bullets?: string[] }>
}

export interface MindMapContent {
  root: string
  nodes: Array<{ id: string; label: string; parentId: string | null; relationship?: string }>
}
