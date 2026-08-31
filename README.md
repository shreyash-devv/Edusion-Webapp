# Edusion

Edusion turns PDFs, DOCX, text, images, and YouTube transcripts into a grounded knowledge brief, then generates flashcards, quizzes, reports, mind maps, and source-grounded chat.

## Stack

- Hono + TypeScript + server-rendered JSX
- Cloudflare Pages/Workers
- Cloudflare D1 for sessions, extracted text, briefs, assets, and chat
- Cloudflare R2 for original uploads
- Mistral Chat Completions and Mistral OCR
- TranscriptAPI.com YouTube transcript API

## Routes

- UI: `/`, `/app`
- Health: `GET /api/health`
- Sessions: `POST /api/sessions`, `GET /api/sessions/:id`
- Sources: `POST /api/sources/upload`, `/text`, `/youtube`; `DELETE /api/sources/:id`
- Brief: `POST /api/sessions/:id/process` (or `/generate`)
- Assets: `POST /api/sessions/:id/flashcards`, `/quiz`, `/report`, `/mindmap`
- Chat: `GET|POST /api/sessions/:id/chat`

## Environment

Copy `.env.example` to `.dev.vars` and provide:

```text
MISTRAL_API_KEY=
YOUTUBE_TRANSCRIPT_API_KEY=
```

Both are server-only. Production values must be Cloudflare Pages secrets. Optional non-secret settings (`MISTRAL_MODEL`, `MISTRAL_OCR_MODEL`, `MAX_UPLOAD_BYTES`) are in `wrangler.jsonc`.

## Local development

```bash
npm install
cp .env.example .dev.vars
# Add local secrets to .dev.vars
npm run db:migrate:local
npm run build
pm2 start ecosystem.config.cjs
curl http://localhost:3000/api/health
```

Restart after a build with `pm2 restart edusion`. The local D1/R2 state is under `.wrangler/` and is gitignored.

## Tests

```bash
npm run typecheck
npm test
npm run build
```

## Cloudflare setup and deployment (own account)

1. Create resources:

```bash
npx wrangler d1 create edusion-production
npx wrangler r2 bucket create edusion-uploads
```

2. Replace the placeholder `database_id` in `wrangler.jsonc` with the UUID returned by D1 creation.
3. Create the Pages project and set secrets:

```bash
npx wrangler pages project create edusion --production-branch main --compatibility-date 2026-08-25
printf '%s' "$MISTRAL_API_KEY" | npx wrangler pages secret put MISTRAL_API_KEY --project-name edusion
printf '%s' "$YOUTUBE_TRANSCRIPT_API_KEY" | npx wrangler pages secret put YOUTUBE_TRANSCRIPT_API_KEY --project-name edusion
```

4. Apply schema and deploy:

```bash
npm run db:migrate:prod
npm run deploy
```

## Data and security notes

Uploads are validated by MIME, extension, size, and magic bytes before extraction. Original binaries are stored in R2; extracted source content remains separately persisted in D1 and is never overwritten by generated outputs. Secondary assets use extracted source context plus the brief. Long sources are chunked on source and paragraph boundaries, distilled into source-labeled evidence, then synthesized. Chat uses lightweight relevance selection rather than sending unlimited session text.

Provider calls run only on the Worker. Responses are schema-validated, errors are sanitized, mutating API calls enforce same-origin requests, secure headers are enabled, and API traffic is rate-limited in D1.

## Status

Implemented: persistent sessions/sources, TXT/DOCX/PDF/image extraction, YouTube transcripts, brief, flashcards, quiz, report, mind map, chat, generated-asset caching, R2 storage, D1 migrations, validation, and production build.

Not included: user accounts or cross-device session discovery; anonymous session IDs are stored in browser local storage. Recommended next step for a multi-user launch is adding an identity provider and an owner ID to session rows.
