# CX Intelligence — Security and Privacy Architecture

## 1. Data Protection & Privacy Principles
1. **PII Masking Before External Processing**: Customer feedback comments undergo automated regex scrubbing (`src/lib/privacy.ts`) masking email addresses (`[REDACTED_EMAIL]`), phone numbers (`[REDACTED_PHONE]`), and SSN/payment card sequences (`[REDACTED_ACCOUNT]`) before AI processing and in default CSV exports (`maskPii=true`).
2. **Deterministic Data Retention & Complete Hard Deletion**:
   - Triggering dataset deletion from `/workspace` executes `DELETE /api/datasets/[id]` inside a Prisma transaction.
   - All dependent records (`SurveyResponse`, `ValidationIssue`, `AnalysisJob`, `SentimentResult`, `Theme`, `CommentThemeAssignment`, `GeneratedInsight`, `InsightEvidence`, `Report`) are purged immediately via relational `onDelete: Cascade`.
   - A PII-free `DATASET_DELETED` event (recording only dataset name, ID, and purged row counts) is preserved in `AuditEvent` with `datasetId: null`.
   - **Backup Retention Limitation**: Automated cloud database backups expire according to the provider's backup window (typically 7–30 days). Deleted active data is immediately inaccessible from the application.
3. **Private Storage & Non-Cached Exports**:
   - CSV and PDF exports are streamed directly from the server with `Cache-Control: no-store, private` and `X-Content-Type-Options: nosniff`.
   - No uploaded CSVs or generated reports are placed in guessable public object storage URLs.
4. **CSV Formula Injection Defense (CWE-1236)**:
   - `sanitizeCsvCell()` prefixes cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with a leading single quote `'`, while preserving genuine numeric negative values (e.g. `-15`, `-24.5`).
5. **Security Headers (`next.config.mjs`)**:
   - `Strict-Transport-Security` (HSTS, 2 years, `includeSubDomains; preload`)
   - `X-Content-Type-Options: nosniff`
   - `X-Frame-Options: DENY`
   - `Referrer-Policy: strict-origin-when-cross-origin`
   - `Permissions-Policy: camera=(), microphone=(), geolocation=()`
   - `poweredByHeader: false`
6. **Rate Limiting & Upload Controls**:
   - Upload limit enforced (`MAX_FILE_SIZE_BYTES`, default 25 MB; `MAX_ROW_COUNT`, default 10,000 rows; `.csv` extension validation).
   - Sliding-window rate limiter (`src/lib/rate-limit.ts`) applied to upload, sentiment analysis, theme discovery, CSV export, and PDF export routes. (For multi-instance production deployments, replace the in-memory store with Redis.)
7. **Safe Logging & Error Handling**:
   - Structured JSON logger (`src/lib/logger.ts`) redacts sensitive fields (`commentText`, `csvText`, `apiKey`, `DATABASE_URL`, `authorization`, `password`).
   - API routes return safe error envelopes and never leak stack traces or credentials.

## 2. Known MVP Security Limitations
- Multi-user authentication and role-based access control (RBAC) are out of scope for the MVP; deploy behind an identity proxy / VPN / private network if storing real customer survey data.
- External LLM calls require explicit server-side `AI_PROVIDER` and `AI_API_KEY` environment configuration.
