# CX Intelligence — Test Plan & Verified Results

## 1. Test Suite Summary (Actual Run: 2026-12-20)
Command: `npm run test` (`vitest run`)

| Test File | Tests | Result | Scope Covered |
|---|---|---|---|
| `tests/metrics.test.ts` | 9 | Passed | Deterministic NPS, CSAT, boundary exclusions, `N < 30` check |
| `tests/template.test.ts` | 3 | Passed | Standard headers, downloadable CSV template, synthetic generator |
| `tests/phase2_ingestion.test.ts` | 8 | Passed | CSV parsing, UTF-8 BOM, multiline quotes, auto-mapping, validation |
| `tests/phase3_analytics.test.ts` | 3 | Passed | ISO weekly trends, missing dates, segment matrix & reliability |
| `tests/phase4_sentiment.test.ts` | 5 | Passed | PII regex masking, positive/neutral/negative classification |
| `tests/phase5_themes.test.ts` | 2 | Passed | Semantic clustering, detractor impact score correlation |
| `tests/phase6_insights.test.ts` | 1 | Passed | Deficit ranking, evidence quote linkage & PII redaction |
| `tests/phase7_reports_privacy.test.ts` | 8 | Passed | Formula injection defense, PII-masked CSV, PDF 1.4 xref & multi-page, logger redaction, rate limiter |
| `tests/phase8_e2e_integration.test.ts` | 4 | Passed | Full E2E pipeline, edge cases, 25-item golden evaluation, 10k-row benchmark |
| **Total** | **43** | **43 / 43 Passed** | **Duration: 16.02s (tests: 1.08s)** |

## 2. Measured Evaluation & Performance Benchmarks

### Human-Labeled Baseline Evaluation (`tests/phase8_e2e_integration.test.ts`)
- **Sample size**: 25 labeled synthetic CX comments (`POSITIVE`: 8, `NEGATIVE`: 9, `NEUTRAL`: 8)
- **Measured Sentiment Agreement**: **100.0% (25/25)** (target > 80%)
- **Measured Theme Agreement**: **96.0% (24/25)** (target > 80%)
- **Caveat**: This verifies baseline deterministic lexicon/taxonomy behavior on synthetic comments. Real-world agreement must be measured during pilot with independent human reviewers on >= 100 anonymized production-like comments (see `docs/PILOT_EVALUATION.md`).

### 10,000-Row Performance Benchmark (`tests/phase8_e2e_integration.test.ts`)
- **Rows processed**: 10,000 synthetic survey records
- **Synthetic CSV generation time**: 117 ms
- **Complete in-memory pipeline** (CSV parse + column auto-map + full validation + NPS/CSAT + weekly trends + product/region segments + theme extraction + 10,000-comment sentiment classification): **708 ms** (target < 60,000 ms)
- **Heap delta**: **16.6 MB**
- **Caveat**: Measures deterministic compute/memory pipeline excluding PostgreSQL network round-trip times (which use batched `createMany` chunks of 500 rows).

## 3. Reference Metric Test Cases
| Scenario | Inputs | Expected Output |
|---|---|---|
| NPS Standard | 70 Promoters (10), 20 Passives (8), 10 Detractors (4) | NPS = +60.0 (70% - 10%) |
| NPS Detractor Heavy | 10 Promoters (9), 20 Passives (7), 70 Detractors (2) | NPS = -60.0 |
| NPS Neutral | 50 Promoters, 50 Detractors | NPS = 0.0 |
| CSAT Standard | `[5, 4, 3, 2, 1]` | Satisfied % (>=4) = 40.0%, Avg = 3.00 |
| Missing/Null Handling | Mixed nulls, `NaN`, `-5`, `15` | Invalid/missing excluded; denominator disclosed |
| Formula Injection | `=CMD\|...`, `+1+1`, `-2+3`, `@SUM(...)`, `\t=1` | Prefixed with `'` (except plain negative numbers like `-15`) |
