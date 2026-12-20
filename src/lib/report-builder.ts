/**
 * Shared Server-Side Report Data Aggregator
 * Queries Prisma using indexed dataset filters and computes deterministic KPIs for PDF, CSV, and Print views.
 */

import { prisma } from './db';
import { calculateNps, calculateCsat } from './metrics';
import { computeSegmentMetrics, computeWeeklyTrends } from './analytics';
import {
  ExecutiveReportPayload,
  ExportInsightRow,
  ExportResponseRow,
  ExportThemeRow,
  ReportFilterState,
} from './reports';

export function buildPrismaFilterWhere(datasetId: string, filters: ReportFilterState) {
  const where: Record<string, unknown> = { datasetId };
  if (filters.product && filters.product !== 'ALL') where.product = filters.product;
  if (filters.region && filters.region !== 'ALL') where.region = filters.region;
  if (filters.customerType && filters.customerType !== 'ALL') where.customerType = filters.customerType;
  if (filters.startDate || filters.endDate) {
    const dateRange: Record<string, Date> = {};
    if (filters.startDate) dateRange.gte = new Date(filters.startDate);
    if (filters.endDate) dateRange.lte = new Date(filters.endDate);
    where.responseDate = dateRange;
  }
  return where;
}

export async function assembleExecutiveReport(
  datasetId: string,
  filters: ReportFilterState = {}
): Promise<ExecutiveReportPayload | null> {
  const dataset = await prisma.dataset.findUnique({ where: { id: datasetId } });
  if (!dataset) return null;

  const where = buildPrismaFilterWhere(datasetId, filters);

  // Single query with related sentiment & themes avoids N+1 database queries
  const [responses, themes, insights] = await Promise.all([
    prisma.surveyResponse.findMany({
      where,
      orderBy: { rowNumber: 'asc' },
      include: {
        sentimentResult: true,
        themeAssignments: {
          include: {
            theme: {
              select: { name: true },
            },
          },
        },
      },
    }),
    prisma.theme.findMany({
      where: { datasetId },
      orderBy: { commentCount: 'desc' },
    }),
    prisma.generatedInsight.findMany({
      where: { datasetId },
      orderBy: { impactRank: 'asc' },
      include: {
        evidences: {
          include: {
            response: {
              select: { sourceId: true, id: true },
            },
          },
        },
      },
    }),
  ]);

  const nps = calculateNps(responses.map((r) => r.npsScore));
  const csat = calculateCsat(responses.map((r) => r.csatScore));
  const commentCount = responses.filter((r) => Boolean(r.commentText && r.commentText.trim().length > 0)).length;

  let positive = 0;
  let neutral = 0;
  let negative = 0;
  const themeSentimentMap = new Map<string, { pos: number; neu: number; neg: number; count: number }>();

  for (const r of responses) {
    const sent = r.sentimentResult?.sentiment;
    if (sent === 'POSITIVE') positive++;
    else if (sent === 'NEUTRAL') neutral++;
    else if (sent === 'NEGATIVE') negative++;

    for (const ta of r.themeAssignments) {
      const name = ta.theme.name;
      const stats = themeSentimentMap.get(name) ?? { pos: 0, neu: 0, neg: 0, count: 0 };
      stats.count++;
      if (sent === 'POSITIVE') stats.pos++;
      else if (sent === 'NEUTRAL') stats.neu++;
      else if (sent === 'NEGATIVE') stats.neg++;
      themeSentimentMap.set(name, stats);
    }
  }

  const productSegments = computeSegmentMetrics(
    responses.map((r) => ({ npsScore: r.npsScore, csatScore: r.csatScore, segmentVal: r.product }))
  );
  const regionSegments = computeSegmentMetrics(
    responses.map((r) => ({ npsScore: r.npsScore, csatScore: r.csatScore, segmentVal: r.region }))
  );
  const customerTypeSegments = computeSegmentMetrics(
    responses.map((r) => ({ npsScore: r.npsScore, csatScore: r.csatScore, segmentVal: r.customerType }))
  );

  const trends = computeWeeklyTrends(
    responses.map((r) => ({
      responseDate: r.responseDate,
      npsScore: r.npsScore,
      csatScore: r.csatScore,
    }))
  );

  const denomComments = commentCount || 1;
  const themeRows: ExportThemeRow[] = themes.map((t) => {
    const stats = themeSentimentMap.get(t.name);
    const filteredCount = stats ? stats.count : t.commentCount;
    return {
      name: t.name,
      description: t.description,
      commentCount: filteredCount,
      sharePct: commentCount > 0 ? Number(((filteredCount / denomComments) * 100).toFixed(1)) : 0,
      impactScore: t.impactScore,
      positiveCount: stats?.pos ?? 0,
      neutralCount: stats?.neu ?? 0,
      negativeCount: stats?.neg ?? 0,
    };
  });

  const insightRows: ExportInsightRow[] = insights.map((ins) => ({
    impactRank: ins.impactRank,
    title: ins.title,
    category: ins.category,
    evidenceStrength: ins.evidenceStrength,
    segmentScope: ins.segmentScope,
    summary: ins.summary,
    recommendation: ins.recommendation,
    suggestedAction: ins.suggestedAction,
    limitations: ins.limitations,
    evidenceRefs: ins.evidences.map(
      (ev) => `${ev.response.sourceId || ev.response.id.slice(0, 8)}: "${ev.excerpt.slice(0, 80)}"`
    ),
  }));

  return {
    datasetName: dataset.name,
    datasetId: dataset.id,
    fileName: dataset.fileName,
    generatedAt: new Date().toISOString(),
    analysisVersion: 'cx-intelligence-v1.0',
    filterState: filters,
    totalFilteredRecords: responses.length,
    commentCount,
    nps,
    csat,
    sentimentSummary: {
      analyzedCount: positive + neutral + negative,
      positive,
      neutral,
      negative,
    },
    trends,
    productSegments,
    regionSegments,
    customerTypeSegments,
    themes: themeRows,
    insights: insightRows,
  };
}

export async function fetchExportResponseRows(
  datasetId: string,
  filters: ReportFilterState = {}
): Promise<ExportResponseRow[] | null> {
  const dataset = await prisma.dataset.findUnique({ where: { id: datasetId }, select: { id: true } });
  if (!dataset) return null;

  const where = buildPrismaFilterWhere(datasetId, filters);

  const responses = await prisma.surveyResponse.findMany({
    where,
    orderBy: { rowNumber: 'asc' },
    include: {
      sentimentResult: {
        select: { sentiment: true, confidence: true },
      },
      themeAssignments: {
        include: {
          theme: { select: { name: true } },
        },
      },
    },
  });

  return responses.map((r) => ({
    rowNumber: r.rowNumber,
    sourceId: r.sourceId,
    npsScore: r.npsScore,
    csatScore: r.csatScore,
    responseDate: r.responseDate,
    commentText: r.commentText,
    product: r.product,
    region: r.region,
    customerType: r.customerType,
    sentiment: r.sentimentResult?.sentiment ?? null,
    sentimentConfidence: r.sentimentResult?.confidence ?? null,
    themes: r.themeAssignments.map((ta) => ta.theme.name),
  }));
}
