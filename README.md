# CX Intelligence — AI-Powered Customer Experience Analysis Platform

**CX Intelligence** turns raw customer survey CSVs into deterministic CX dashboards, segment comparisons, sentiment & theme analytics, evidence-grounded insights, and executive PDF/CSV reports.

> **Core design principle:** *Numbers come from code, narrative comes from AI.* All NPS, CSAT, distribution, segment, and trend metrics are calculated deterministically in TypeScript — never estimated by an LLM.

---

## Key Features (Phases 1–8 Complete)

- **CSV Upload & Validation Wizard (`/upload`)**: Drag-and-drop CSV upload (UTF-8, UTF-8 BOM, quoted commas, multiline comments, up to 25 MB / 10,000 rows), auto-detected column mapping with manual overrides, row-level boundary validation (NPS `0–10`, CSAT `1–5`, dates, duplicates), and batched PostgreSQL ingestion.
- **Deterministic CX Dashboard (`/dashboard`)**: Headline NPS & CSAT KPIs with explicit denominators, global filters (Product, Region, Customer Tier), weekly chronological Recharts trends, and score distribution bars.
- **Segment Analysis (`/segments`)**: Side-by-side Product and Region matrices with automated small-sample reliability warnings (`N < 30`).
- **Sentiment Explorer (`/sentiment`)**: PII-scrubbed comment classification (`POSITIVE`, `NEUTRAL`, `NEGATIVE`) with batch processing, search, and score linkage.
- **Theme Analysis (`/themes`)**: Recurring customer pain-point clustering with detractor correlation impact scores.
- **Evidence-Grounded Insights (`/insights`)**: Ranked recommendations linked directly back to cited respondent IDs and PII-masked comment excerpts.
- **Reports & Exports (`/reports` & `/reports/print`)**:
  - Multi-page **Executive PDF 1.4** report download (no native binaries).
  - **Formula-injection-safe CSV** exports (`responses`, `segments`, `themes`, `insights`) with CWE-1236 protection and optional PII masking.
  - A4 **print-friendly** executive report view.
  - Dataset-level report generation history.
- **Dataset Workspace & Privacy (`/workspace` & `/settings`)**: Transactional cascade hard-deletion with confirmation modal, PII-free `AuditEvent` log, security headers, rate limiting, and structured PII-redacting logger.

---

## Tech Stack

- **Frontend**: Next.js 14 (App Router), React 18, TypeScript (strict), Tailwind CSS, Recharts, Lucide icons
- **Backend**: Next.js Route Handlers, Prisma ORM (PostgreSQL), Zod, PapaParse
- **Testing & CI**: Vitest, GitHub Actions template (`docs/ci.yml.example`), Docker & Docker Compose

---

## Quick Start

### 1. Local Development
```bash
npm install
cp .env.example .env          # configure DATABASE_URL (PostgreSQL)
npx prisma db push
npm run db:seed               # optional 100-row demo dataset
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

### 2. Docker Compose (App + PostgreSQL 16)
```bash
docker compose up --build -d
curl http://localhost:3000/api/health
```

### 3. Available Scripts
| Command | Purpose |
|---|---|
| `npm run dev` | Start development server |
| `npm run build` | Build production bundle |
| `npm run start` | Start production server |
| `npm run typecheck` | Run strict TypeScript check (`tsc --noEmit`) |
| `npm run test` | Run all 43 Vitest unit & integration tests |
| `npm run benchmark` | Run E2E, golden eval, and 10k-row benchmark suite |
| `npm run db:push` | Sync Prisma schema to database |
| `npm run db:seed` | Seed Q3 2026 demo dataset |

---

## Sample Test Datasets (`sample_data/`)
- `1_enterprise_omnichannel_500_rows.csv` — Full omnichannel dataset (500 rows)
- `2_nps_only_dataset.csv` — NPS-only dataset with varied header names (200 rows)
- `3_csat_only_dataset.csv` — CSAT-only dataset (150 rows)
- `4_validation_edge_cases.csv` — Invalid scores, bad dates, and duplicates
- `5_performance_benchmark_2500_rows.csv` — High-volume upload test (2,500 rows)

---

## Documentation
- [docs/PROJECT_PLAN.md](docs/PROJECT_PLAN.md)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md)
- [docs/API_SPEC.md](docs/API_SPEC.md)
- [docs/SECURITY_AND_PRIVACY.md](docs/SECURITY_AND_PRIVACY.md)
- [docs/TEST_PLAN.md](docs/TEST_PLAN.md)
- [docs/PILOT_EVALUATION.md](docs/PILOT_EVALUATION.md)
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
- [docs/PROGRESS.md](docs/PROGRESS.md)

## Known MVP Limitations
- Out of scope per MVP spec: `.xlsx` upload, live CRM integrations, real-time streaming, automated alerts, multi-language NLP, predictive churn models, multi-user RBAC, and white-labelling.
- External cloud LLM calls are optional; by default (`AI_PROVIDER=mock`) the platform runs the deterministic local NLP engine with zero external API keys.
- In-memory rate limiting is single-node; use Redis for multi-instance horizontal scaling.
