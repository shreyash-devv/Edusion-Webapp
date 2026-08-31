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
  MAX_UPLOAD_BYTES?: string
}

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
