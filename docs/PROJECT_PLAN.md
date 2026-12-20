# CX Intelligence — Project Plan & Roadmap

## 1. Executive Summary & Objective
**CX Intelligence** is an AI-powered Customer Experience (CX) Analysis Platform designed for CX Managers, Product Managers, Business Analysts, and Leadership. It ingests survey datasets (CSV), performs rigorous deterministic validation and metrics calculation (NPS, CSAT, distributions, time-series trends, segment cuts), conducts PII-safe sentiment classification and theme clustering (via Groq LLM with deterministic local fallback), generates evidence-grounded CX insights, and provides audit-ready reporting and export capabilities.

## 2. Core Success Targets
| Category | Metric | MVP Target | Verification Status |
|---|---|---|---|
| **Activation** | Users who upload a file & view dashboard | > 70% | Pilot measurement required post-launch (`docs/PILOT_EVALUATION.md`) |
| **Speed** | Complete end-to-end processing (up to 10k rows) | < 1 minute | In-memory pipeline measured: **616 ms** (excludes Postgres network I/O) |
| **Accuracy** | Metrics match independent reference calculations | 100% | Verified via unit & integration tests |
| **AI Quality** | Sentiment & theme agreement with human review | > 80% | Synthetic 25-item baseline: **100% sentiment / 96% theme** (human pilot pending) |
| **Value** | User rating of insight usefulness | > 4.0 / 5 | Pilot measurement required post-launch (`docs/PILOT_EVALUATION.md`) |

## 3. Eight-Week Implementation Timeline

### Phase 1 — Week 1: Requirements, Architecture & UI Foundation
- [x] Review full `CX_Analysis_MVP.pdf` specification and user requirements.
- [x] Establish architectural contracts, system diagrams, and data models.
- [x] Set up documentation suite (`docs/`).
- [x] Scaffold Next.js application with TypeScript strict mode, Tailwind CSS, and UI component foundation.
- [x] Implement database schema via Prisma (PostgreSQL) with relational integrity.
- [x] Build core UI layout: Header, Sidebar, Navigation, Metric Cards, Status badges, Alerts, Modal dialogs.
- [x] Implement health check endpoint (`/api/health`) and database connectivity verification.
- [x] Generate synthetic sample survey datasets and downloadable CSV template.
- [x] Set up Vitest testing harness and execute Phase 1 verification tests.

### Phase 2 — Week 2: CSV Upload, Validation, Column Mapping & CX Metrics
- [x] Drag-and-drop & file-picker upload handling up to 10k rows with size & extension validation.
- [x] Robust CSV parser handling UTF-8, UTF-8 BOM, quoted commas, multiline text, escaped quotes.
- [x] Auto-detection column mapping wizard with manual override and configurable CSAT scale (1–5, 1–7, 1–10).
- [x] Multi-stage validation engine: missing values, score boundary checks, invalid dates, duplicates.
- [x] Deterministic CX metrics calculation engine (Promoters, Passives, Detractors, NPS %, CSAT %, distributions).
- [x] Interactive CX Dashboard with headline KPIs and score breakdown.
- [x] Reference dataset unit tests proving 100% calculation accuracy.

### Phase 3 — Week 3: Filtering, Segmentation & Trend Analysis
- [x] Global multi-dimensional filter bar (Date range, Product, Region, Customer Tier, NPS/CSAT brackets).
- [x] Segment breakdown matrices: NPS by region, CSAT by product, volume distribution.
- [x] Side-by-side comparative segment analysis with small sample-size warnings (`N < 30`).
- [x] Chronological time-series aggregation (weekly **and monthly** toggle) with absolute & percentage-point deltas.
- [x] Recharts interactive visualizations with tooltips and explicit denominator disclosures.

### Phase 4 — Week 4: Sentiment Analysis Pipeline
- [x] Batched comment processing with `AnalysisJob` status tracking.
- [x] Provider-independent LLM client supporting **Groq** (`llama-3.3-70b-versatile`), OpenAI, Gemini, and deterministic local fallback (`src/lib/llm.ts`).
- [x] Strict Zod schema validation, timeouts, exponential backoff retries on HTTP 429/5xx.
- [x] PII redaction layer masking emails, phone numbers, and SSN/payment sequences before LLM transmission.
- [x] Comment Explorer with search, sentiment filter dropdown, confidence, model traceability, and source-row links.

### Phase 5 — Week 5: Theme Detection & Customer Pain-Point Analysis
- [x] Dynamic Groq/LLM-assisted theme clustering derived from actual uploaded comments (with taxonomy fallback).
- [x] Deterministic validation rejecting hallucinated response IDs; code-computed detractor impact score.
- [x] Theme association metrics: comment volume, sentiment split bar, theme NPS, average CSAT.
- [x] Expandable drill-down showing representative PII-masked comments per theme.

### Phase 6 — Week 6: AI-Generated CX Insights & Evidence Linking
- [x] Deterministic fact aggregation engine (KPI summaries, underperforming segments, top themes).
- [x] Groq/LLM narrative synthesis returning strict Zod-validated JSON with deterministic fallback.
- [x] Transparent priority ranking & evidence strength classification.
- [x] Bidirectional evidence linking verifying every cited `responseId` exists; category & strength filter controls.

### Phase 7 — Week 7: Reporting, Export, Privacy & Performance
- [x] Pure-TypeScript multi-page Executive PDF 1.4 generator + A4 print-friendly view (`/reports/print`).
- [x] Formula-injection-safe CSV exports (`responses`, `segments`, `themes`, `insights`) with optional PII masking.
- [x] Dataset management & transactional hard deletion with confirmation modal and PII-free `AuditEvent` log.
- [x] Security hardening: HSTS, `X-Frame-Options: DENY`, `nosniff`, rate limiting, structured PII-redacting logger.
- [x] Performance optimization: batched `createMany` writes, eager-loaded queries, 10,000-row benchmark.

### Phase 8 — Week 8: Integration Testing, Pilot Evaluation & Launch Readiness
- [x] End-to-end integration test suite covering upload-to-PDF-export user journey.
- [x] Edge cases: NPS-only, CSAT-only, missing comments/dates, empty CSV, UTF-8 BOM/Unicode, malformed LLM JSON, HTTP 429 retry, hallucinated citation filtering.
- [x] Pilot evaluation protocol and human-annotated agreement methodology (`docs/PILOT_EVALUATION.md`).
- [x] Production build verification, `Dockerfile`, `docker-compose.yml`, CI template (`docs/ci.yml.example`), and deployment runbook.
