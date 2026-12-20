# CX Intelligence — Deployment & Launch Runbook

## 1. Prerequisites
- Node.js >= 20.x (tested on v22.13.0)
- PostgreSQL 16+ (local Docker, Render PostgreSQL, Neon, or Supabase)
- npm >= 10.x

## 2. Environment Variables (`.env.example`)
| Variable | Required | Default | Purpose |
|---|---|---|---|
| `DATABASE_URL` | Yes | — | PostgreSQL connection string (append `?sslmode=require` on Render/Neon) |
| `PORT` | No | `3000` | Server port |
| `NODE_ENV` | No | `production` | Runtime environment |
| `NEXT_PUBLIC_APP_URL` | No | `http://localhost:3000` | Canonical application URL |
| `AI_PROVIDER` | No | `mock` | `groq` (recommended), `openai`, `gemini`, or `mock` (local deterministic engine) |
| `GROQ_API_KEY` | No | `""` | Server-only Groq API key (auto-selects `groq` when set) |
| `AI_API_KEY` | No | `""` | Server-only API key fallback for `groq`/`openai`/`gemini` |
| `AI_MODEL_NAME` | No | `openai/gpt-oss-20b` | Target model name (verified active Groq models include `openai/gpt-oss-20b`, `openai/gpt-oss-120b`, `qwen/qwen3.8-27b`) |
| `AI_TIMEOUT_MS` | No | `20000` | Per-request LLM timeout in milliseconds |
| `AI_MAX_RETRIES` | No | `2` | Retries on HTTP 429 / 5xx transient errors |
| `MAX_FILE_SIZE_BYTES` | No | `26214400` | Max CSV upload size (25 MB) |
| `MAX_ROW_COUNT` | No | `10000` | Max CSV rows per dataset |

## 3. Option A: Local Development
```bash
npm install
cp .env.example .env   # set DATABASE_URL to your PostgreSQL instance
npx prisma db push
npm run db:seed
npm run dev
```

## 4. Option B: Reproducible Docker Deployment
```bash
# Start PostgreSQL 16 and the production Next.js container
docker compose up --build -d

# Inspect health check
curl http://localhost:3000/api/health
```
The container runs as non-root user `nextjs`, pushes the Prisma schema on startup, and includes an HTTP `HEALTHCHECK` against `/api/health`.

## 5. Option C: Vercel + Render PostgreSQL (Current Live Setup)
- **Database**: Render PostgreSQL (`?sslmode=require`)
- **Web App**: Vercel connected to `main` branch of `ChaitanyaDeore15/CX-Intelligence`
  - Env var: `DATABASE_URL` = External Database URL ending in `?sslmode=require`
  - Env var: `AI_PROVIDER` = `mock` (or configured provider with `AI_API_KEY`)
- **Build Command**: `npx prisma generate && next build`

## 6. Database Migrations & Backup Procedures
- **Schema sync (dev/initial)**: `npx prisma db push`
- **Version-controlled production migrations**:
  ```bash
  npx prisma migrate dev --name <change_name>
  npx prisma migrate deploy
  ```
- **Manual Backup (PostgreSQL)**:
  ```bash
  pg_dump "$DATABASE_URL" --format=custom --file="backup_$(date +%Y%m%d).dump"
  ```
- **Restore**:
  ```bash
  pg_restore --clean --if-exists --dbname="$DATABASE_URL" backup_YYYYMMDD.dump
  ```

## 7. Health Monitoring & Operational Logging
- **Health endpoint**: `GET /api/health` returns `200` (`healthy`) or `503` (`degraded`) with DB connectivity, latency (`responseTimeMs`), uptime, AI provider mode, and heap memory usage — never exposes credentials or stack traces.
- **Structured logs**: `src/lib/logger.ts` emits JSON logs with automatic redaction of `commentText`, `csvText`, `apiKey`, `DATABASE_URL`, and `authorization`.

## 8. Final Release Checklist
- [x] `npm run typecheck` passes with zero errors
- [x] `npm run test` passes (9 test files, 43/43 tests)
- [x] `npm run build` succeeds cleanly for all routes
- [x] Security headers enabled in `next.config.mjs` (HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`)
- [x] CSV formula-injection protection verified (CWE-1236)
- [x] Executive PDF 1.4 generation verified (header, xref, multi-page structure)
- [x] Dataset hard-delete tested with transactional cascade and PII-free audit log
- [x] `Dockerfile`, `docker-compose.yml`, and CI workflow template (`docs/ci.yml.example` — copy to `.github/workflows/ci.yml` in GitHub UI or with a `workflow`-scoped token) configured
- [x] No secrets or customer data committed to source control
- [ ] Run post-launch human pilot evaluation (`docs/PILOT_EVALUATION.md`)
- [ ] Configure automated daily PostgreSQL backup schedule on host provider
