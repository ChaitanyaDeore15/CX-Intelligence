import fs from 'fs';
import path from 'path';
import { describe, it, expect } from 'vitest';
import { parseCsvText } from '../src/lib/csv-parser';
import { detectColumnMappings } from '../src/lib/mapping';
import { validateSurveyRecords } from '../src/lib/validation';
import {
  calculateNps,
  calculateCsat,
  computeNpsDistribution,
  computeCsatDistribution,
} from '../src/lib/metrics';
import { computeSegmentMetrics } from '../src/lib/analytics';
import { buildExecutiveBrief } from '../src/lib/executive-summary';

describe('500+ Row Realistic CSV Acceptance Criteria', () => {
  it('satisfies all 5 core analytical goals on sample_data/1_enterprise_omnichannel_500_rows.csv', () => {
    // 1. Upload/parse realistic CSV with >= 500 survey responses
    const csvPath = path.resolve(__dirname, '../sample_data/1_enterprise_omnichannel_500_rows.csv');
    const csvText = fs.readFileSync(csvPath, 'utf8');
    const parsed = parseCsvText(csvText);
    const mapping = detectColumnMappings(parsed.headers);
    const validated = validateSurveyRecords(parsed.rows, mapping);

    expect(parsed.totalRows).toBeGreaterThanOrEqual(500);
    expect(validated.rejectedRows).toBe(0);

    const records = validated.validatedRecords.map((r) => ({
      id: r.sourceId || String(r.rowNumber),
      sourceId: r.sourceId,
      npsScore: r.npsScore,
      csatScore: r.csatScore,
      commentText: r.commentText,
      product: r.product,
      region: r.region,
      customerType: r.customerType,
    }));

    // 2. Accurate NPS, CSAT, and exact per-score response distributions
    const nps = calculateNps(records.map((r) => r.npsScore));
    const csat = calculateCsat(records.map((r) => r.csatScore));
    const npsDist = computeNpsDistribution(records.map((r) => r.npsScore));
    const csatDist = computeCsatDistribution(records.map((r) => r.csatScore), 1, 5);

    expect(npsDist).toHaveLength(11);
    expect(csatDist).toHaveLength(5);
    expect(npsDist.reduce((sum, b) => sum + b.count, 0)).toBe(records.length);
    expect(csatDist.reduce((sum, b) => sum + b.count, 0)).toBe(records.length);
    expect(nps.promoters + nps.passives + nps.detractors).toBe(records.length);
    expect(csat.satisfiedCount + csat.neutralCount + csat.dissatisfiedCount).toBe(records.length);

    // 3, 4 & 5. Top 3 dissatisfaction drivers, worst region/segment, executive summary with 3 recommendations
    const byProduct = computeSegmentMetrics(records.map((r) => ({ npsScore: r.npsScore, csatScore: r.csatScore, segmentVal: r.product })));
    const byRegion = computeSegmentMetrics(records.map((r) => ({ npsScore: r.npsScore, csatScore: r.csatScore, segmentVal: r.region })));
    const byTier = computeSegmentMetrics(records.map((r) => ({ npsScore: r.npsScore, csatScore: r.csatScore, segmentVal: r.customerType })));

    const brief = buildExecutiveBrief(records, byProduct, byRegion, byTier);

    expect(brief.topDissatisfactionDrivers).toHaveLength(3);
    expect(brief.worstSegment).not.toBeNull();
    expect(brief.worstRegion).not.toBeNull();
    expect(brief.worstRegion?.segmentValue).toBe('EMEA');
    expect(brief.worstSegment?.segmentValue).toBe('EMEA');
    expect(brief.executiveSummary).toContain('EMEA');
    expect(brief.executiveSummary).toContain(String(records.length));

    expect(brief.recommendations).toHaveLength(3);
    for (const rec of brief.recommendations) {
      expect(rec.supportingEvidences.length).toBeGreaterThan(0);
      expect(rec.supportingEvidences[0].responseId).toMatch(/^RESP-/);
    }

    console.log('[ACCEPTANCE BRIEF]', brief.executiveSummary);
    console.log(
      '[TOP 3 DRIVERS]',
      brief.topDissatisfactionDrivers.map((d) => `#${d.rank} ${d.name}: ${d.detractorCount} detractors (NPS ${d.npsScore}, avg CSAT ${d.avgCsat})`)
    );
  });
});
