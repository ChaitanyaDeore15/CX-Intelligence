# CX Intelligence — Pilot Evaluation & Human Agreement Protocol

## 1. Objective
Validate the platform against the MVP success targets using representative users (CX managers, product managers, business analysts, and leadership) and a human-reviewed evaluation benchmark.

## 2. Pilot Participant Cohort (Recommended: 5–8 Reviewers)
- 2–3 CX / Product Managers (prioritizing customer pain points)
- 2 Business Analysts (verifying metrics, filters, exports, and sample reliability)
- 1–2 Business Leaders (evaluating executive PDF clarity and decision usefulness)

## 3. Guided 10-Minute Pilot Task Script
1. Download `sample_data/1_enterprise_omnichannel_500_rows.csv` (or bring an anonymized internal CSV).
2. Upload the file at `/upload`, review auto-detected column mappings, validate, and ingest.
3. Verify headline NPS & CSAT on `/dashboard` against manual spreadsheet checks.
4. Filter by Product and Region; note any small-sample (`N < 30`) warning on `/segments`.
5. Run Sentiment Batch on `/sentiment` and spot-check 10 comments.
6. Run Discover Themes on `/themes` and Generate Fresh Insights on `/insights`.
7. Open supporting evidence links on the top-ranked insight.
8. Export the Executive PDF and CSV from `/reports`.
9. Delete the test dataset from `/workspace` and verify the `DATASET_DELETED` event in `/settings`.

## 4. Feedback Questionnaire (1–5 Scale)
| Dimension | Question | Target |
|---|---|---|
| Time to Value | Reached a meaningful insight in under 10 minutes without training? | Yes (>= 70% activation) |
| Upload Ease | Clarity of column mapping and validation feedback (1–5) | > 4.0 |
| Dashboard Clarity | Readability of NPS, CSAT, trends, and denominators (1–5) | > 4.0 |
| Theme Quality | Relevance and distinctness of discovered pain-point themes (1–5) | > 4.0 |
| Insight Usefulness | Overall usefulness & trustworthiness of prioritized insights (1–5) | > 4.0 |
| Report Quality | Executive PDF & CSV export readiness for stakeholder sharing (1–5) | > 4.0 |

## 5. Human-Reviewed Sentiment & Theme Agreement Methodology
1. Maintain a blinded sample of comments labeled independently by at least two human reviewers (starting with the 25-item baseline fixture in `tests/phase8_e2e_integration.test.ts` and expanding to >= 100 anonymized production-like comments during pilot).
2. For each comment, reviewers assign:
   - Sentiment: `POSITIVE`, `NEUTRAL`, or `NEGATIVE`
   - Primary theme from the agreed taxonomy (or `NONE`)
3. Compute raw agreement:
   - `Sentiment Agreement % = (matching sentiment labels / total reviewed comments) × 100`
   - `Theme Agreement % = (matching primary theme labels / total reviewed comments) × 100`
4. Target: **> 80% agreement** for both sentiment and theme classification.
5. Disagreements should be categorized (e.g., sarcasm, mixed sentiment, negation, multi-theme comment) to prioritize lexicon or LLM prompt refinements.

> Note: Automated baseline measurements from `tests/phase8_e2e_integration.test.ts` reflect the deterministic rule-based engine on the 25-item synthetic golden set. Real-world pilot accuracy must be measured separately with human reviewers on representative anonymized customer comments.
