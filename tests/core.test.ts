import { describe, expect, it } from 'vitest'
import { YouTubeTranscriptProvider } from '../src/providers/youtube-transcript'
import { validateUpload } from '../src/services/extraction'
import { briefSchema, mindmapSchema, quizSchema } from '../src/validation/schemas'

describe('YouTube URL validation', () => {
  const provider = new YouTubeTranscriptProvider('test-key')
  it('accepts supported URL forms', () => {
    expect(provider.videoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ')
    expect(provider.videoId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ')
    expect(provider.videoId('dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ')
  })
  it('rejects invalid URLs', () => expect(() => provider.videoId('https://example.com/video')).toThrow())
})

describe('upload validation', () => {
  it('accepts supported MIME and extension pairs', () => {
    expect(validateUpload(new File(['hello world'], 'notes.txt', { type: 'text/plain' }))).toBe('text')
  })
  it('rejects unsupported and oversized files', () => {
    expect(() => validateUpload(new File(['x'], 'payload.exe', { type: 'application/octet-stream' }))).toThrow()
    expect(() => validateUpload(new File(['0123456789'], 'notes.txt', { type: 'text/plain' }), 5)).toThrow()
  })
})

describe('AI output schemas', () => {
  it('rejects malformed brief and quiz output', () => {
    expect(briefSchema.safeParse({ subject: 'x', summary: '', sections: [] }).success).toBe(false)
    expect(quizSchema.safeParse({ questions: [{ type:'true_false', question:'Q', choices:['True','False'], correctIndex:4, explanation:'Why' }] }).success).toBe(false)
  })
  it('accepts a valid mind map', () => {
    expect(mindmapSchema.safeParse({ root:'Topic', nodes:[{id:'root',label:'Topic',parentId:null},{id:'a',label:'A',parentId:'root'},{id:'b',label:'B',parentId:'root'}] }).success).toBe(true)
  })
})
