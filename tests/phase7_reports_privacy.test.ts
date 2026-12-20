import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  sanitizeCsvCell,
  formatResponsesCsv,
  formatSegmentsCsv,
  formatThemesCsv,
  formatInsightsCsv,
  ExecutiveReportPayload,
} from '../src/lib/reports';
import { generateExecutivePdfReport } from '../src/lib/pdf';
import { calculateNps, calculateCsat } from '../src/lib/metrics';
import { computeSegmentMetrics, computeWeeklyTrends } from '../src/lib/analytics';
import { containsPII, scrubPII, RETENTION_POLICY } from '../src/lib/privacy';
import { checkRateLimit, resetRateLimits } from '../src/lib/rate-limit';
import { logEvent } from '../src/lib/logger';

function buildSamplePayload(): ExecutiveReportPayload {
  const responses = [
    { responseDate: new Date('2026-09-01'), npsScore: 10, csatScore: 5, product: 'Enterprise Suite', region: 'North America', customerType: 'Enterprise' },
    { responseDate: new Date('2026-09-03'), npsScore: 9, csatScore: 5, product: 'Enterprise Suite', region: 'EMEA', customerType: 'Enterprise' },
    { responseDate: new Date('2026-09-09'), npsScore: 3, csatScore: 2, product: 'Mobile App', region: 'EMEA', customerType: 'SMB' },
    { responseDate: new Date('2026-09-10'), npsScore: 2, csatScore: 1, product: 'Mobile App', region: 'EMEA', customerType: 'SMB' },
  ];

  return {
    datasetName: 'Q3 2026 Executive Benchmark',
    datasetId: '12345678-abcd-efgh-ijkl-987654321000',
    fileName: 'q3_benchmark.csv',
    generatedAt: '2026-12-20T10:00:00.000Z',
    analysisVersion: 'cx-intelligence-v1.0',
    filterState: { region: 'EMEA' },
    totalFilteredRecords: responses.length,
    commentCount: 4,
    nps: calculateNps(responses.map((r) => r.npsScore)),
    csat: calculateCsat(responses.map((r) => r.csatScore)),
    sentimentSummary: { analyzedCount: 4, positive: 2, neutral: 0, negative: 2 },
    trends: computeWeeklyTrends(responses),
    productSegments: computeSegmentMetrics(responses.map((r) => ({ npsScore: r.npsScore, csatScore: r.csatScore, segmentVal: r.product }))),
    regionSegments: computeSegmentMetrics(responses.map((r) => ({ npsScore: r.npsScore, csatScore: r.csatScore, segmentVal: r.region }))),
    customerTypeSegments: computeSegmentMetrics(responses.map((r) => ({ npsScore: r.npsScore, csatScore: r.csatScore, segmentVal: r.customerType }))),
    themes: [
      {
        name: 'Application Performance & Stability',
        description: 'Crashes and freezes during PDF export.',
        commentCount: 2,
        sharePct: 50.0,
        impactScore: 1.0,
        positiveCount: 0,
        neutralCount: 0,
        negativeCount: 2,
      },
    ],
    insights: Array.from({ length: 6 }, (_, i) => ({
      impactRank: i + 1,
      title: `Finding #${i + 1}: Mobile Export Reliability Issue`,
      category: 'PRODUCT_GAP',
      evidenceStrength: 'MODERATE',
      segmentScope: 'Product: Mobile App',
      summary: 'Multiple detractors cited crashes and export failures causing workflow delays across regional teams.',
      recommendation: 'Audit memory allocation during dashboard export pipeline and ship targeted stability patch.',
      suggestedAction: 'Coordinate with mobile engineering on crash telemetry triage and follow up with impacted accounts.',
      limitations: 'Small sample size (N < 30).',
      evidenceRefs: ['RESP-003: "Mobile app crashes on PDF export"'],
    })),
  };
}

describe('Phase 7 — CSV Formula Injection Defense & Formatting', () => {
  it('neutralizes all spreadsheet formula trigger prefixes', () => {
    expect(sanitizeCsvCell('=CMD|\' /C calc\'!A0')).toBe("'=CMD|' /C calc'!A0");
    expect(sanitizeCsvCell('+1+1')).toBe("'+1+1");
    expect(sanitizeCsvCell('-2+3')).toBe("'-2+3");
    expect(sanitizeCsvCell('@SUM(A1:A10)')).toBe("'@SUM(A1:A10)");
    expect(sanitizeCsvCell('\t=1+1')).toBe("'\t=1+1");
    expect(sanitizeCsvCell('\r=1+1')).toBe("\"'\\r=1+1\"".replace('\\r', '\r'));
  });

  it('preserves plain negative numbers and escapes RFC-4180 quotes/commas', () => {
    expect(sanitizeCsvCell(-15)).toBe('-15');
    expect(sanitizeCsvCell('-24.5')).toBe('-24.5');
    expect(sanitizeCsvCell('Great, "fast" app')).toBe('"Great, ""fast"" app"');
    expect(sanitizeCsvCell(null)).toBe('');
  });

  it('masks PII in responses CSV export when maskPii is enabled', () => {
    const csv = formatResponsesCsv(
      [
        {
          rowNumber: 1,
          sourceId: 'R1',
          npsScore: 4,
          csatScore: 2,
          responseDate: new Date('2026-09-01'),
          commentText: 'Reach me at alice@acme.com or 555-123-4567 about =HACK()',
          product: 'Mobile App',
          region: 'EMEA',
          customerType: 'SMB',
          sentiment: 'NEGATIVE',
          sentimentConfidence: 0.9,
          themes: ['Application Performance & Stability'],
        },
      ],
      { maskPii: true }
    );

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).not.toContain('alice@acme.com');
    expect(csv).not.toContain('555-123-4567');
    expect(csv).toContain('[REDACTED_EMAIL]');
    expect(csv).toContain('[REDACTED_PHONE]');
  });

  it('exports segments, themes, and insights CSVs accurately matching metrics', () => {
    const payload = buildSamplePayload();
    const segCsv = formatSegmentsCsv(payload.productSegments, payload.regionSegments, payload.customerTypeSegments);
    expect(segCsv).toContain('Enterprise Suite');
    expect(segCsv).toContain('NO (N < 30)');

    const themeCsv = formatThemesCsv(payload.themes);
    expect(themeCsv).toContain('Application Performance & Stability');
    expect(themeCsv).toContain('50');

    const insightCsv = formatInsightsCsv(payload.insights);
    expect(insightCsv).toContain('Finding #1');
    expect(insightCsv).toContain('RESP-003');
  });
});

describe('Phase 7 — Executive PDF 1.4 Generator', () => {
  it('generates a structurally valid multi-page PDF binary with exact xref offsets', () => {
    const payload = buildSamplePayload();
    const pdfBuf = generateExecutivePdfReport(payload);
    const pdfText = pdfBuf.toString('latin1');

    expect(Buffer.isBuffer(pdfBuf)).toBe(true);
    expect(pdfBuf.length).toBeGreaterThan(2000);
    expect(pdfText.startsWith('%PDF-1.4\n')).toBe(true);
    expect(pdfText.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(pdfText).toContain('/Type /Catalog');
    expect(pdfText).toContain('/Type /Pages');
    expect(pdfText).toContain('Q3 2026 Executive Benchmark');
    expect(pdfText).toContain('Active Scope: Region: EMEA');
    expect(pdfText).toContain('Application Performance & Stability');
    expect(pdfText).toContain('RESP-003');

    // Verify startxref offset points directly to 'xref' keyword
    const startXrefMatch = pdfText.match(/startxref\n(\d+)\n%%EOF/);
    expect(startXrefMatch).not.toBeNull();
    const xrefOffset = Number(startXrefMatch![1]);
    expect(pdfBuf.subarray(xrefOffset, xrefOffset + 4).toString('utf8')).toBe('xref');

    // Verify page count > 1 with 6 insights and all sections
    const countMatch = pdfText.match(/\/Count (\d+)/);
    expect(countMatch).not.toBeNull();
    expect(Number(countMatch![1])).toBeGreaterThanOrEqual(2);
  });
});

describe('Phase 7 — Privacy, Structured Logger & Rate Limiter', () => {
  beforeEach(() => {
    resetRateLimits();
  });

  it('detects PII and defines retention policy metadata', () => {
    expect(containsPII('Email user@domain.org')).toBe(true);
    expect(containsPII('Great onboarding experience')).toBe(false);
    expect(scrubPII('Card 4111-2222-3333-4444').scrubbedText).toBe('Card [REDACTED_ACCOUNT]');
    expect(RETENTION_POLICY.activeDatasetDays).toBeGreaterThan(0);
    expect(RETENTION_POLICY.backupRetentionNote).toContain('backups');
  });

  it('redacts sensitive fields from structured log entries', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    logEvent('info', 'test_event', {
      datasetId: 'ds-1',
      commentText: 'secret customer complaint',
      apiKey: 'sk-secret-value',
      DATABASE_URL: 'postgresql://user:pass@host/db',
    });

    expect(spy).toHaveBeenCalledTimes(1);
    const logged = JSON.parse(spy.mock.calls[0][0]);
    expect(logged.datasetId).toBe('ds-1');
    expect(logged.commentText).toBe('[REDACTED]');
    expect(logged.apiKey).toBe('[REDACTED]');
    expect(logged.DATABASE_URL).toBe('[REDACTED]');
    spy.mockRestore();
  });

  it('enforces sliding-window rate limits cleanly', () => {
    expect(checkRateLimit('client-a', 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit('client-a', 2, 60_000).allowed).toBe(true);
    const blocked = checkRateLimit('client-a', 2, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(checkRateLimit('client-b', 2, 60_000).allowed).toBe(true);
  });
});
