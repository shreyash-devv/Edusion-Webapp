# Edusion

Edusion turns PDFs, DOCX, text, images, and YouTube transcripts into a grounded knowledge brief, then generates flashcards, quizzes, reports, mind maps, and source-grounded chat.

## Stack

- Hono + TypeScript + server-rendered JSX
- Cloudflare Pages/Workers
- Cloudflare D1 for sessions, extracted text, briefs, assets, and chat
- Cloudflare R2 for original uploads
- Mistral Chat Completions; Mistral OCR only when the plan has quota for it
- PDF text: `unpdf` (PDF.js) on the server; scanned pages: PDF.js + tesseract.js in the browser
- TranscriptAPI.com YouTube transcript API

## Routes

- UI: `/`, `/app` (requires login), `/login`, `/signup`
- Auth: `POST /api/auth/signup`, `/login`, `/logout`; `GET /api/auth/me`
- Health: `GET /api/health`
- Sessions: `POST /api/sessions`, `GET /api/sessions/:id`
- Sources: `POST /api/sources/upload`, `/text`, `/youtube`; `DELETE /api/sources/:id`
- Scanned PDF pages: `POST /api/sources/:id/ocr` (browser OCR text), `POST /api/sources/:id/ocr/page` (one page image to the vision model)
- Brief: `POST /api/sessions/:id/process` (or `/generate`)
- Assets: `POST /api/sessions/:id/flashcards`, `/quiz`, `/report`, `/mindmap`
- Chat: `GET|POST /api/sessions/:id/chat`

## Environment

Copy `.env.example` to `.dev.vars` and provide:

```text
GEMINI_API_KEY=
MISTRAL_API_KEY=
YOUTUBE_TRANSCRIPT_API_KEY=
```

All are server-only: they are read from the Worker env, sent only in request headers to their own APIs, and never logged or sent to the browser. Production values must be Cloudflare Pages secrets. Optional non-secret settings (`AI_PROVIDER`, `GEMINI_MODEL_HEAVY`, `GEMINI_MODEL_LIGHT`, `GEMINI_THINKING`, `GEMINI_DIRECT_TOKENS`, `MISTRAL_MODEL`, `MISTRAL_OCR_MODEL`, `MAX_UPLOAD_BYTES`, `MISTRAL_OCR`, `PDF_OCR_MAX_PAGES`) are in `wrangler.jsonc`.

### AI providers

- `AI_PROVIDER=auto` (default): Gemini when `GEMINI_API_KEY` is set, else Mistral. `gemini` / `mistral` force one.
- Models are chosen per tool (`src/ai/routing.ts`). Brief and report: `GEMINI_MODEL_HEAVY` (default `gemini-3.5-flash`), then `GEMINI_MODEL_LIGHT` (default `gemini-3.5-flash-lite`), then Mistral. Flashcards, quiz, mind map, chat, long-source notes and image reading: `GEMINI_MODEL_LIGHT`, then Mistral; they never use the heavy model's quota. Mistral (`MISTRAL_MODEL`) is used only if `MISTRAL_API_KEY` is set (`src/ai/fallback.ts`). `GEMINI_MODEL` / `GEMINI_FALLBACK_MODEL` still work as older names for heavy / light. The chain moves on after a rate limit (429), 5xx, a timeout, a safety block, an empty answer, an unavailable model, or JSON that is still invalid after one repair turn. A 400 caused by our own request is not hidden: it fails and is logged. The server log says which provider/model answered after a fallback (no prompt text, no keys).
- Long sources: Gemini reads up to `GEMINI_DIRECT_TOKENS` (default 200,000 estimated tokens, about 130k real tokens, kept under the free tier's tokens-per-minute budget) in one call; Mistral keeps its 80,000 limit and the step-by-step brief job for longer material. A prompt too long for Mistral is not sent to it.
- Images (uploads, and single scanned pages the browser could not read) go to Gemini vision (the light model) first (it reads Devanagari as well as Latin), then to Mistral OCR / Pixtral.
- Free-tier limits (measured October 2026, from Google's 429 answer; Google's rate-limit page no longer lists numbers, see AI Studio): `gemini-3.5-flash` allows 20 requests per day per project (`GenerateRequestsPerDayPerProjectPerModel-FreeTier`). The `gemini-3.5-flash-lite` limit is separate and was not revealed. When a model hits its quota, the server logs one line (`gemini quota reached`, with the reset time) and skips that model until then, so calls go straight to the next model.
- Free tier note: on Google's free tier, prompts and answers may be used by Google to improve its products. The owner accepted this; all users are adults. Use a paid (billing-enabled) key to opt out.

## How PDFs are read

1. The server reads the PDF's own text layer with `unpdf` (no AI call) and keeps page markers (`--- Page 3 ---`).
2. Each page is checked: a page with no text but pictures, or with a garbage text layer (legacy Hindi fonts such as Kruti Dev, broken Unicode maps), counts as scanned (`src/services/pdf-text.ts`).
3. Scanned pages go to Mistral OCR if the plan has quota for it (`MISTRAL_OCR=auto`). A "no quota" answer is remembered for 24 hours in the `provider_flags` table, so it is not called again. Set `MISTRAL_OCR=off` to never call it.
4. Otherwise the browser reads them: PDF.js renders each page and tesseract.js (eng, hin, mar, spa models from `tessdata_fast`) reads it in a Web Worker. The file does not leave the device for this step. Pages that read badly and look like Latin script go one by one to the vision model (`MISTRAL_VISION_MODEL`).
5. At most `PDF_OCR_MAX_PAGES` (default 30) scanned pages per PDF.

The browser OCR files live in `public/static/vendor` (served from our own origin). Refresh them with `npm run vendor:ocr` after updating `pdfjs-dist` or `tesseract.js`.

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
printf '%s' "$GEMINI_API_KEY" | npx wrangler pages secret put GEMINI_API_KEY --project-name edusion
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

Accounts: email + password (PBKDF2-SHA256, 100k iterations, per-user salt). Login is an HttpOnly cookie holding a random token; only its SHA-256 is stored in `auth_sessions`. Every session row has an `owner_id`, and all session, source, asset and chat routes check it, so users only ever see their own notes. Login attempts are limited to 10 per minute per email.

Sessions created before migration `0002` have no owner and are hidden. To give them to an account:

```bash
npx wrangler d1 execute edusion-production --local --command "UPDATE sessions SET owner_id=(SELECT id FROM users WHERE email='you@example.com') WHERE owner_id IS NULL"
```

Not included yet: password reset by email and Google sign-in.

When sharing this project, never include `.wrangler/` (the local database with everyone's notes) or `.dev.vars` (API keys).
