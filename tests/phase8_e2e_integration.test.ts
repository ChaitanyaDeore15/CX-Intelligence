import { describe, it, expect } from 'vitest';
import { parseCsvText } from '../src/lib/csv-parser';
import { detectColumnMappings } from '../src/lib/mapping';
import { validateSurveyRecords } from '../src/lib/validation';
import { calculateNps, calculateCsat } from '../src/lib/metrics';
import { computeSegmentMetrics, computeWeeklyTrends } from '../src/lib/analytics';
import { classifyCommentSentiment } from '../src/lib/sentiment';
import { extractSemanticThemes } from '../src/lib/themes';
import { generateEvidenceGroundedInsights } from '../src/lib/insights';
import { formatResponsesCsv } from '../src/lib/reports';
import { generateExecutivePdfReport } from '../src/lib/pdf';
import { generateSyntheticSurveyData } from '../src/lib/csv-template';

/**
 * Human-reviewed golden evaluation dataset (25 labeled CX comments)
 * Used to measure actual agreement of the deterministic NLP & theme baseline.
 */
const GOLDEN_EVALUATION_SET: Array<{
  id: string;
  comment: string;
  expectedSentiment: 'POSITIVE' | 'NEUTRAL' | 'NEGATIVE';
  expectedTheme: string | null;
}> = [
  { id: 'G01', comment: 'Amazing platform and super fast onboarding workflow!', expectedSentiment: 'POSITIVE', expectedTheme: 'Product Usability & Workflow' },
  { id: 'G02', comment: 'Love the intuitive dashboard layout and clean charts.', expectedSentiment: 'POSITIVE', expectedTheme: 'Product Usability & Workflow' },
  { id: 'G03', comment: 'Customer support resolved our ticket quickly and was very helpful.', expectedSentiment: 'POSITIVE', expectedTheme: 'Customer Support Responsiveness' },
  { id: 'G04', comment: 'Excellent REST API integration with our internal tools.', expectedSentiment: 'POSITIVE', expectedTheme: 'Integration & API Capabilities' },
  { id: 'G05', comment: 'Our team saved hours every week, truly phenomenal experience.', expectedSentiment: 'POSITIVE', expectedTheme: null },
  { id: 'G06', comment: 'Great value, dependable reporting, and proactive account manager.', expectedSentiment: 'POSITIVE', expectedTheme: null },
  { id: 'G07', comment: 'Smooth navigation and easy setup for executive leadership.', expectedSentiment: 'POSITIVE', expectedTheme: 'Product Usability & Workflow' },
  { id: 'G08', comment: 'Fantastic Salesforce connector saved us manual CSV exports.', expectedSentiment: 'POSITIVE', expectedTheme: 'Integration & API Capabilities' },
  { id: 'G09', comment: 'Mobile app crashes every time we export PDF reports.', expectedSentiment: 'NEGATIVE', expectedTheme: 'Application Performance & Stability' },
  { id: 'G10', comment: 'Unexpected billing charge and unclear invoice discrepancy.', expectedSentiment: 'NEGATIVE', expectedTheme: 'Billing & Invoicing Transparency' },
  { id: 'G11', comment: 'Very sluggish dashboard loading and frequent query timeout errors.', expectedSentiment: 'NEGATIVE', expectedTheme: 'Application Performance & Stability' },
  { id: 'G12', comment: 'Terrible downtime during month-end close caused major delays.', expectedSentiment: 'NEGATIVE', expectedTheme: 'Application Performance & Stability' },
  { id: 'G13', comment: 'Support response time is slow, still waiting four days on a ticket.', expectedSentiment: 'NEGATIVE', expectedTheme: 'Customer Support Responsiveness' },
  { id: 'G14', comment: 'API documentation is broken and webhook calls fail intermittently.', expectedSentiment: 'NEGATIVE', expectedTheme: 'Integration & API Capabilities' },
  { id: 'G15', comment: 'System freezes whenever we apply multiple workspace filters.', expectedSentiment: 'NEGATIVE', expectedTheme: 'Application Performance & Stability' },
  { id: 'G16', comment: 'Frustrating invoice fee with zero itemized breakdown.', expectedSentiment: 'NEGATIVE', expectedTheme: 'Billing & Invoicing Transparency' },
  { id: 'G17', comment: 'Worst bug I have encountered, export fails consistently.', expectedSentiment: 'NEGATIVE', expectedTheme: 'Integration & API Capabilities' },
  { id: 'G18', comment: 'The tool works as expected for standard quarterly reviews.', expectedSentiment: 'NEUTRAL', expectedTheme: null },
  { id: 'G19', comment: 'Average capabilities, nothing unusual to report this month.', expectedSentiment: 'NEUTRAL', expectedTheme: null },
  { id: 'G20', comment: 'Used the dashboard once to check regional scores.', expectedSentiment: 'NEUTRAL', expectedTheme: 'Product Usability & Workflow' },
  { id: 'G21', comment: 'Standard reporting interface with routine monthly updates.', expectedSentiment: 'NEUTRAL', expectedTheme: null },
  { id: 'G22', comment: 'Acceptable overall; we are still evaluating team adoption.', expectedSentiment: 'NEUTRAL', expectedTheme: null },
  { id: 'G23', comment: 'Completed the onboarding session on Tuesday morning.', expectedSentiment: 'NEUTRAL', expectedTheme: 'Product Usability & Workflow' },
  { id: 'G24', comment: 'We reviewed our pricing tier with finance yesterday.', expectedSentiment: 'NEUTRAL', expectedTheme: 'Billing & Invoicing Transparency' },
  { id: 'G25', comment: 'Submitted our feedback survey after the quarterly call.', expectedSentiment: 'NEUTRAL', expectedTheme: null },
];

describe('Phase 8 — Full End-to-End Pipeline & Edge Cases', () => {
  it('completes the full journey from CSV parse to PDF export', async () => {
    const csv = `\uFEFFresponse_id,date,nps_score,csat_score,comment,product,region,customer_type
R1,2026-09-01,10,5,"Great intuitive dashboard, super fast!",Enterprise Suite,North America,Enterprise
R2,2026-09-02,9,5,"Helpful support agent resolved ticket.",Enterprise Suite,North America,Enterprise
R3,2026-09-08,2,1,"Mobile app crashes on PDF export. Email me@test.com",Mobile App,EMEA,SMB
R4,2026-09-09,3,2,"Unexpected billing invoice charge and slow reply.",Mobile App,EMEA,SMB`;

    const parsed = parseCsvText(csv);
    expect(parsed.totalRows).toBe(4);
    expect(parsed.headers[0]).toBe('response_id');

    const mapping = detectColumnMappings(parsed.headers);
    const validated = validateSurveyRecords(parsed.rows, mapping);
    expect(validated.acceptedRows).toBe(4);
    expect(validated.rejectedRows).toBe(0);

    const records = validated.validatedRecords;
    const nps = calculateNps(records.map((r) => r.npsScore));
    const csat = calculateCsat(records.map((r) => r.csatScore));
    expect(nps.npsScore).toBe(0); // 2 promoters (50%) - 2 detractors (50%)
    expect(csat.csatScorePct).toBe(50);

    const sentiments = await Promise.all(
      records.map((r) => classifyCommentSentiment(r.commentText || ''))
    );
    expect(sentiments.filter((s) => s.sentiment === 'POSITIVE').length).toBe(2);
    expect(sentiments.filter((s) => s.sentiment === 'NEGATIVE').length).toBe(2);

    const comments = records.map((r) => ({
      id: r.sourceId || String(r.rowNumber),
      commentText: r.commentText || '',
      npsScore: r.npsScore,
      csatScore: r.csatScore,
    }));
    const themes = extractSemanticThemes(comments);
    expect(themes.length).toBeGreaterThanOrEqual(2);

    const productSegments = computeSegmentMetrics(
      records.map((r) => ({ npsScore: r.npsScore, csatScore: r.csatScore, segmentVal: r.product }))
    );
    const regionSegments = computeSegmentMetrics(
      records.map((r) => ({ npsScore: r.npsScore, csatScore: r.csatScore, segmentVal: r.region }))
    );
    const tierSegments = computeSegmentMetrics(
      records.map((r) => ({ npsScore: r.npsScore, csatScore: r.csatScore, segmentVal: r.customerType }))
    );
    const trends = computeWeeklyTrends(
      records.map((r) => ({ responseDate: r.responseDate, npsScore: r.npsScore, csatScore: r.csatScore }))
    );

    const insights = generateEvidenceGroundedInsights({
      datasetId: 'e2e-ds',
      overallNps: nps,
      overallCsat: csat,
      productSegments,
      regionSegments,
      tierSegments,
      trends,
      themes,
      sampleResponses: records.map((r) => ({
        id: r.sourceId || '',
        sourceId: r.sourceId,
        commentText: r.commentText || '',
        npsScore: r.npsScore,
        csatScore: r.csatScore,
        product: r.product,
        region: r.region,
      })),
    });
    expect(insights.length).toBeGreaterThanOrEqual(1);
    expect(insights[0].supportingEvidences[0].commentExcerpt).not.toContain('me@test.com');

    const csvExport = formatResponsesCsv(
      records.map((r, i) => ({
        ...r,
        sentiment: sentiments[i].sentiment,
        sentimentConfidence: sentiments[i].confidence,
        themes: [],
      })),
      { maskPii: true }
    );
    expect(csvExport).toContain('[REDACTED_EMAIL]');

    const pdf = generateExecutivePdfReport({
      datasetName: 'E2E Test Dataset',
      datasetId: 'e2e-ds-0001',
      fileName: 'e2e.csv',
      generatedAt: new Date().toISOString(),
      analysisVersion: 'cx-intelligence-v1.0',
      filterState: {},
      totalFilteredRecords: records.length,
      commentCount: comments.length,
      nps,
      csat,
      sentimentSummary: { analyzedCount: 4, positive: 2, neutral: 0, negative: 2 },
      trends,
      productSegments,
      regionSegments,
      customerTypeSegments: tierSegments,
      themes: themes.map((t) => ({
        name: t.name,
        description: t.description,
        commentCount: t.commentCount,
        sharePct: Number(((t.commentCount / comments.length) * 100).toFixed(1)),
        impactScore: t.impactScore,
      })),
      insights: insights.map((ins) => ({
        impactRank: ins.impactRank,
        title: ins.title,
        category: ins.category,
        evidenceStrength: ins.evidenceStrength,
        segmentScope: ins.segmentScope,
        summary: ins.summary,
        recommendation: ins.recommendation,
        suggestedAction: ins.suggestedAction,
        limitations: ins.limitations ?? null,
        evidenceRefs: ins.supportingEvidences.map((e) => `${e.sourceId}: "${e.commentExcerpt}"`),
      })),
    });
    expect(pdf.subarray(0, 8).toString('utf8')).toBe('%PDF-1.4');
  });

  it('handles NPS-only, CSAT-only, comment-free, date-free, empty, and Unicode CSVs', () => {
    // NPS-only
    const npsOnly = parseCsvText('nps_score\n10\n9\n4');
    const npsVal = validateSurveyRecords(npsOnly.rows, detectColumnMappings(npsOnly.headers));
    expect(calculateNps(npsVal.validatedRecords.map((r) => r.npsScore)).npsScore).toBeCloseTo(33.4, 0);
    expect(calculateCsat(npsVal.validatedRecords.map((r) => r.csatScore)).csatScorePct).toBeNull();

    // CSAT-only
    const csatOnly = parseCsvText('csat_score\n5\n4\n2');
    const csatVal = validateSurveyRecords(csatOnly.rows, detectColumnMappings(csatOnly.headers));
    expect(calculateNps(csatVal.validatedRecords.map((r) => r.npsScore)).npsScore).toBeNull();
    expect(calculateCsat(csatVal.validatedRecords.map((r) => r.csatScore)).csatScorePct).toBeCloseTo(66.7, 1);

    // No comments & no dates
    const minimal = parseCsvText('nps_score,csat_score\n9,5\n2,1');
    const minVal = validateSurveyRecords(minimal.rows, detectColumnMappings(minimal.headers));
    expect(computeWeeklyTrends(minVal.validatedRecords).buckets).toHaveLength(0);
    expect(extractSemanticThemes([])).toHaveLength(0);

    // Empty file
    const empty = parseCsvText('');
    expect(empty.headers).toHaveLength(0);
    expect(empty.totalRows).toBe(0);

    // UTF-8 BOM + Non-ASCII Unicode text
    const unicode = parseCsvText('\uFEFFresponse_id,comment,nps_score\nU1,"Très bien! Café résumé naïve",10');
    expect(unicode.rows[0].comment).toContain('Café résumé');

    // No results after filtering
    expect(computeSegmentMetrics([])).toHaveLength(0);
    expect(calculateNps([]).npsScore).toBeNull();
  });

  it('measures sentiment and theme agreement against the 25-item human-labeled set', async () => {
    let sentimentMatches = 0;
    let themeMatches = 0;

    for (const item of GOLDEN_EVALUATION_SET) {
      const sent = await classifyCommentSentiment(item.comment);
      if (sent.sentiment === item.expectedSentiment) sentimentMatches++;

      const extracted = extractSemanticThemes([
        { id: item.id, commentText: item.comment, npsScore: null, csatScore: null },
      ]);
      const predictedNames = extracted.map((t) => t.name);
      if (item.expectedTheme === null) {
        if (predictedNames.length === 0) themeMatches++;
      } else {
        if (predictedNames.includes(item.expectedTheme)) themeMatches++;
      }
    }

    const sentimentAgreementPct = (sentimentMatches / GOLDEN_EVALUATION_SET.length) * 100;
    const themeAgreementPct = (themeMatches / GOLDEN_EVALUATION_SET.length) * 100;

    console.log(
      `[GOLDEN_EVAL n=${GOLDEN_EVALUATION_SET.length}] Sentiment agreement: ${sentimentAgreementPct.toFixed(1)}% (${sentimentMatches}/${GOLDEN_EVALUATION_SET.length}) | Theme agreement: ${themeAgreementPct.toFixed(1)}% (${themeMatches}/${GOLDEN_EVALUATION_SET.length})`
    );

    expect(sentimentAgreementPct).toBeGreaterThan(80);
    expect(themeAgreementPct).toBeGreaterThan(80);
  });

  it('benchmarks complete in-memory analytics pipeline on 10,000 survey rows under 60 seconds', async () => {
    const startMem = process.memoryUsage().heapUsed;
    const t0 = performance.now();

    const csv = generateSyntheticSurveyData(10_000);
    const tGen = performance.now();

    const parsed = parseCsvText(csv);
    expect(parsed.totalRows).toBe(10_000);

    const mapping = detectColumnMappings(parsed.headers);
    const validated = validateSurveyRecords(parsed.rows, mapping);
    expect(validated.acceptedRows).toBe(10_000);

    const records = validated.validatedRecords;
    const nps = calculateNps(records.map((r) => r.npsScore));
    const csat = calculateCsat(records.map((r) => r.csatScore));
    const trends = computeWeeklyTrends(records);
    const byProduct = computeSegmentMetrics(records.map((r) => ({ npsScore: r.npsScore, csatScore: r.csatScore, segmentVal: r.product })));
    const byRegion = computeSegmentMetrics(records.map((r) => ({ npsScore: r.npsScore, csatScore: r.csatScore, segmentVal: r.region })));

    const comments = records.map((r) => ({
      id: r.sourceId || String(r.rowNumber),
      commentText: r.commentText || '',
      npsScore: r.npsScore,
      csatScore: r.csatScore,
    }));
    const themes = extractSemanticThemes(comments);

    let pos = 0;
    let neu = 0;
    let neg = 0;
    for (const c of comments) {
      const s = await classifyCommentSentiment(c.commentText);
      if (s.sentiment === 'POSITIVE') pos++;
      else if (s.sentiment === 'NEUTRAL') neu++;
      else neg++;
    }

    const totalPipelineMs = performance.now() - tGen;
    const endMem = process.memoryUsage().heapUsed;
    const heapDeltaMb = (endMem - startMem) / (1024 * 1024);

    console.log(
      `[BENCHMARK 10,000 ROWS] Generation: ${(tGen - t0).toFixed(0)}ms | Full Pipeline (parse+validate+KPI+trends+segments+themes+sentiment): ${totalPipelineMs.toFixed(0)}ms | Heap delta: ${heapDeltaMb.toFixed(1)} MB | NPS=${nps.npsScore} CSAT=${csat.csatScorePct}% Themes=${themes.length} Sentiment=${pos}/${neu}/${neg} Trends=${trends.buckets.length}wks Segments=${byProduct.length}p/${byRegion.length}r`
    );

    expect(totalPipelineMs).toBeLessThan(60_000);
    expect(nps.totalValidResponses).toBe(10_000);
    expect(csat.totalValidResponses).toBe(10_000);
    expect(pos + neu + neg).toBe(10_000);
  });
});
