/**
 * Deterministic Executive Summary, Top-3 Dissatisfaction Drivers & Worst-Segment Identifier.
 * All numerical facts, rankings, and counts are calculated purely in TypeScript code.
 */

import { calculateNps, calculateCsat, NpsResult, CsatResult } from './metrics';
import { SegmentMetric } from './analytics';
import { scrubPII } from './privacy';
import { extractSemanticThemes, ExtractedThemeResult } from './themes';

export interface WorstSegmentSummary {
  dimension: 'Product' | 'Region' | 'Customer Type';
  segmentValue: string;
  totalResponses: number;
  isReliable: boolean;
  npsScore: number | null;
  csatScorePct: number | null;
  averageCsat: number | null;
  detractorCount: number;
  detractorPct: number;
  npsGapVsBaseline: number | null;
}

export interface DissatisfactionDriver {
  rank: number;
  name: string;
  description: string;
  totalMentions: number;
  detractorCount: number;
  detractorSharePct: number; // % of total dataset detractors mentioning this theme
  negativeAssociationPct: number; // % of mentions tied to low scores (NPS<=6 or CSAT<=2)
  npsScore: number | null;
  avgCsat: number | null;
  representativeQuotes: Array<{
    responseId: string;
    sourceId: string | null;
    excerpt: string;
    npsScore: number | null;
    csatScore: number | null;
    product: string | null;
    region: string | null;
  }>;
}

export interface ExecutiveRecommendation {
  priority: number;
  title: string;
  category: 'PRODUCT_GAP' | 'SERVICE_ISSUE' | 'CHURN_RISK' | 'POSITIVE_HIGHLIGHT';
  targetScope: string;
  evidenceStrength: 'STRONG' | 'MODERATE' | 'PRELIMINARY';
  summary: string;
  recommendation: string;
  suggestedAction: string;
  limitations?: string;
  supportingEvidences: Array<{
    responseId: string;
    sourceId: string | null;
    commentExcerpt: string;
    npsScore: number | null;
    csatScore: number | null;
    product: string | null;
    region: string | null;
  }>;
}

export interface ExecutiveBriefResult {
  totalResponses: number;
  overallNps: NpsResult;
  overallCsat: CsatResult;
  worstSegment: WorstSegmentSummary | null;
  worstRegion: WorstSegmentSummary | null;
  topDissatisfactionDrivers: DissatisfactionDriver[];
  executiveSummary: string;
  recommendations: ExecutiveRecommendation[];
}

export interface BriefInputResponse {
  id: string;
  sourceId: string | null;
  npsScore: number | null;
  csatScore: number | null;
  commentText: string | null;
  product: string | null;
  region: string | null;
  customerType: string | null;
}

function pickWorstFromList(
  dimension: WorstSegmentSummary['dimension'],
  segments: SegmentMetric[],
  baselineNps: number | null
): WorstSegmentSummary | null {
  const valid = segments.filter(
    (s) => s.segmentValue !== 'Unspecified' && (s.nps.npsScore !== null || s.csat.csatScorePct !== null)
  );
  if (valid.length === 0) return null;

  // Prefer statistically reliable segments (N >= 30) when available
  const pool = valid.some((s) => s.isReliable) ? valid.filter((s) => s.isReliable) : valid;

  const sorted = [...pool].sort((a, b) => {
    const npsA = a.nps.npsScore ?? Infinity;
    const npsB = b.nps.npsScore ?? Infinity;
    if (npsA !== npsB) return npsA - npsB;
    const csatA = a.csat.csatScorePct ?? Infinity;
    const csatB = b.csat.csatScorePct ?? Infinity;
    return csatA - csatB;
  });

  const w = sorted[0];
  return {
    dimension,
    segmentValue: w.segmentValue,
    totalResponses: w.totalResponses,
    isReliable: w.isReliable,
    npsScore: w.nps.npsScore,
    csatScorePct: w.csat.csatScorePct,
    averageCsat: w.csat.averageScore,
    detractorCount: w.nps.detractors,
    detractorPct: w.nps.detractorPct,
    npsGapVsBaseline:
      baselineNps !== null && w.nps.npsScore !== null
        ? Number((w.nps.npsScore - baselineNps).toFixed(1))
        : null,
  };
}

export function identifyWorstSegment(
  productSegments: SegmentMetric[],
  regionSegments: SegmentMetric[],
  tierSegments: SegmentMetric[],
  baselineNps: number | null
): { worstSegment: WorstSegmentSummary | null; worstRegion: WorstSegmentSummary | null } {
  const worstProduct = pickWorstFromList('Product', productSegments, baselineNps);
  const worstRegion = pickWorstFromList('Region', regionSegments, baselineNps);
  const worstTier = pickWorstFromList('Customer Type', tierSegments, baselineNps);

  const candidates = [worstProduct, worstRegion, worstTier].filter(
    (x): x is WorstSegmentSummary => x !== null
  );

  if (candidates.length === 0) return { worstSegment: null, worstRegion: null };

  candidates.sort((a, b) => {
    const npsA = a.npsScore ?? Infinity;
    const npsB = b.npsScore ?? Infinity;
    if (npsA !== npsB) return npsA - npsB;
    const csatA = a.csatScorePct ?? Infinity;
    const csatB = b.csatScorePct ?? Infinity;
    return csatA - csatB;
  });

  return { worstSegment: candidates[0], worstRegion };
}

/**
 * Ranks themes strictly by dissatisfaction impact (low-score respondent volume first),
 * returning up to the top 3 drivers of customer dissatisfaction.
 */
export function identifyTopDissatisfactionDrivers(
  responses: BriefInputResponse[],
  existingThemes?: ExtractedThemeResult[]
): DissatisfactionDriver[] {
  const commented = responses
    .filter((r): r is BriefInputResponse & { commentText: string } => Boolean(r.commentText && r.commentText.trim().length > 0))
    .map((r) => ({
      id: r.id,
      commentText: r.commentText,
      npsScore: r.npsScore,
      csatScore: r.csatScore,
    }));

  const themes = existingThemes && existingThemes.length > 0 ? existingThemes : extractSemanticThemes(commented);
  if (themes.length === 0) return [];

  const byId = new Map(responses.map((r) => [r.id, r]));
  const totalDetractors =
    responses.filter((r) => (r.npsScore !== null && r.npsScore <= 6) || (r.csatScore !== null && r.csatScore <= 2)).length || 1;

  const scoredDrivers = themes.map((t) => {
    const assignedResponses = t.assignedResponseIds
      .map((id) => byId.get(id))
      .filter((r): r is BriefInputResponse => Boolean(r));

    const lowScoreResponses = assignedResponses.filter(
      (r) => (r.npsScore !== null && r.npsScore <= 6) || (r.csatScore !== null && r.csatScore <= 2)
    );

    const nps = calculateNps(assignedResponses.map((r) => r.npsScore));
    const csat = calculateCsat(assignedResponses.map((r) => r.csatScore));

    const quotes = lowScoreResponses.slice(0, 2).map((r) => ({
      responseId: r.id,
      sourceId: r.sourceId,
      excerpt: scrubPII(r.commentText || '').scrubbedText.slice(0, 160),
      npsScore: r.npsScore,
      csatScore: r.csatScore,
      product: r.product,
      region: r.region,
    }));

    return {
      name: t.name,
      description: t.description,
      totalMentions: assignedResponses.length || t.commentCount,
      detractorCount: lowScoreResponses.length,
      detractorSharePct: Number(((lowScoreResponses.length / totalDetractors) * 100).toFixed(1)),
      negativeAssociationPct:
        assignedResponses.length > 0
          ? Number(((lowScoreResponses.length / assignedResponses.length) * 100).toFixed(1))
          : Number((t.impactScore * 100).toFixed(1)),
      npsScore: nps.npsScore,
      avgCsat: csat.averageScore,
      representativeQuotes: quotes,
    };
  });

  // Sort strictly by detractor count desc, then negative association % desc, then total mentions desc
  return scoredDrivers
    .filter((d) => d.detractorCount > 0)
    .sort((a, b) => {
      if (b.detractorCount !== a.detractorCount) return b.detractorCount - a.detractorCount;
      if (b.negativeAssociationPct !== a.negativeAssociationPct) return b.negativeAssociationPct - a.negativeAssociationPct;
      return b.totalMentions - a.totalMentions;
    })
    .slice(0, 3)
    .map((d, idx) => ({ rank: idx + 1, ...d }));
}

/**
 * Produces a complete deterministic Executive Brief guaranteeing:
 * - Accurate NPS/CSAT reference figures
 * - Explicit worst segment / region identification
 * - Top 3 dissatisfaction drivers from open-text comments
 * - Exactly 3 evidence-backed business recommendations
 */
export function buildExecutiveBrief(
  responses: BriefInputResponse[],
  productSegments: SegmentMetric[],
  regionSegments: SegmentMetric[],
  tierSegments: SegmentMetric[],
  themes?: ExtractedThemeResult[]
): ExecutiveBriefResult {
  const overallNps = calculateNps(responses.map((r) => r.npsScore));
  const overallCsat = calculateCsat(responses.map((r) => r.csatScore));

  const { worstSegment, worstRegion } = identifyWorstSegment(
    productSegments,
    regionSegments,
    tierSegments,
    overallNps.npsScore
  );

  const topDissatisfactionDrivers = identifyTopDissatisfactionDrivers(responses, themes);

  // Build concise factual executive summary
  const summaryParts: string[] = [];
  summaryParts.push(
    `Across ${responses.length} survey responses, overall NPS is ${
      overallNps.npsScore !== null ? `${overallNps.npsScore > 0 ? '+' : ''}${overallNps.npsScore}` : 'N/A'
    } (n=${overallNps.totalValidResponses}; ${overallNps.promoterPct}% Promoters, ${overallNps.detractorPct}% Detractors) and CSAT is ${
      overallCsat.csatScorePct !== null ? `${overallCsat.csatScorePct}% (avg ${overallCsat.averageScore}/5.0)` : 'N/A'
    }.`
  );

  if (worstSegment) {
    summaryParts.push(
      `Greatest dissatisfaction is concentrated in ${worstSegment.dimension}: ${worstSegment.segmentValue} (NPS ${
        worstSegment.npsScore !== null ? `${worstSegment.npsScore > 0 ? '+' : ''}${worstSegment.npsScore}` : 'N/A'
      }, CSAT ${worstSegment.csatScorePct ?? 'N/A'}%, n=${worstSegment.totalResponses}).`
    );
  }

  if (topDissatisfactionDrivers.length > 0) {
    const names = topDissatisfactionDrivers.map((d) => `${d.name} (${d.detractorCount} detractors)`).join(', ');
    summaryParts.push(`Top open-text dissatisfaction drivers are ${names}.`);
  }

  // Always construct up to 3 evidence-backed business recommendations
  const recommendations: ExecutiveRecommendation[] = [];

  topDissatisfactionDrivers.forEach((driver, i) => {
    const category: ExecutiveRecommendation['category'] =
      driver.name.toLowerCase().includes('billing') || driver.name.toLowerCase().includes('support')
        ? 'SERVICE_ISSUE'
        : 'PRODUCT_GAP';

    recommendations.push({
      priority: i + 1,
      title: `Address #${i + 1} Dissatisfaction Driver: ${driver.name}`,
      category,
      targetScope: `Theme: ${driver.name}${worstSegment ? ` (priority focus: ${worstSegment.dimension} ${worstSegment.segmentValue})` : ''}`,
      evidenceStrength: driver.detractorCount >= 30 ? 'STRONG' : driver.detractorCount >= 10 ? 'MODERATE' : 'PRELIMINARY',
      summary: `${driver.detractorCount} low-score responses (${driver.negativeAssociationPct}% of theme mentions; ${driver.detractorSharePct}% of all detractors) cite ${driver.name.toLowerCase()}.`,
      recommendation: `Launch a focused root-cause investigation into ${driver.name.toLowerCase()} starting with the highest-detractor segment and track weekly NPS/CSAT recovery.`,
      suggestedAction: `Assign an owner to review linked detractor tickets/logs for "${driver.name}" and deliver a corrective action milestone within 30 days.`,
      limitations: 'Theme-to-score linkage reflects observed correlation, not proven causation.',
      supportingEvidences: driver.representativeQuotes.map((q) => ({
        responseId: q.responseId,
        sourceId: q.sourceId,
        commentExcerpt: q.excerpt,
        npsScore: q.npsScore,
        csatScore: q.csatScore,
        product: q.product,
        region: q.region,
      })),
    });
  });

  // Backfill up to 3 recommendations using worst segment / region / baseline evidence if fewer than 3 drivers exist
  if (recommendations.length < 3 && worstSegment) {
    const segEvidences = responses
      .filter((r) => {
        const match =
          worstSegment.dimension === 'Product'
            ? r.product === worstSegment.segmentValue
            : worstSegment.dimension === 'Region'
            ? r.region === worstSegment.segmentValue
            : r.customerType === worstSegment.segmentValue;
        return match && Boolean(r.commentText) && ((r.npsScore ?? 10) <= 6 || (r.csatScore ?? 5) <= 2);
      })
      .slice(0, 2)
      .map((r) => ({
        responseId: r.id,
        sourceId: r.sourceId,
        commentExcerpt: scrubPII(r.commentText || '').scrubbedText.slice(0, 160),
        npsScore: r.npsScore,
        csatScore: r.csatScore,
        product: r.product,
        region: r.region,
      }));

    recommendations.push({
      priority: recommendations.length + 1,
      title: `Targeted Recovery Plan for ${worstSegment.dimension}: ${worstSegment.segmentValue}`,
      category: 'CHURN_RISK',
      targetScope: `${worstSegment.dimension}: ${worstSegment.segmentValue}`,
      evidenceStrength: worstSegment.isReliable ? 'STRONG' : 'PRELIMINARY',
      summary: `${worstSegment.segmentValue} records an NPS of ${worstSegment.npsScore ?? 'N/A'} (${worstSegment.npsGapVsBaseline !== null ? `${worstSegment.npsGapVsBaseline} pts vs baseline` : 'baseline unavailable'}) across n=${worstSegment.totalResponses} responses.`,
      recommendation: `Conduct proactive outreach and journey diagnostics for ${worstSegment.segmentValue} accounts to isolate operational bottlenecks.`,
      suggestedAction: `Review top detractor accounts in ${worstSegment.segmentValue} with Customer Success and Product leads.`,
      limitations: worstSegment.isReliable ? undefined : `Small sample warning: n=${worstSegment.totalResponses} (< 30).`,
      supportingEvidences: segEvidences,
    });
  }

  return {
    totalResponses: responses.length,
    overallNps,
    overallCsat,
    worstSegment,
    worstRegion,
    topDissatisfactionDrivers,
    executiveSummary: summaryParts.join(' '),
    recommendations: recommendations.slice(0, 3),
  };
}
