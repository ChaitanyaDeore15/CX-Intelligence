/**
 * Reporting & Spreadsheet-Safe CSV Export Engine
 * Defends against CSV formula injection (=, +, -, @, tab, CR) in Excel/LibreOffice/Sheets.
 * All exported metrics are computed deterministically from underlying records.
 */

import { NpsResult, CsatResult } from './metrics';
import { SegmentMetric, TrendAnalysisResult } from './analytics';
import { scrubPII } from './privacy';

export type ExportTableType = 'responses' | 'segments' | 'themes' | 'insights';

export interface ReportFilterState {
  product?: string | null;
  region?: string | null;
  customerType?: string | null;
  startDate?: string | null;
  endDate?: string | null;
}

export interface ExportResponseRow {
  rowNumber: number;
  sourceId: string | null;
  npsScore: number | null;
  csatScore: number | null;
  responseDate: Date | string | null;
  commentText: string | null;
  product: string | null;
  region: string | null;
  customerType: string | null;
  sentiment?: string | null;
  sentimentConfidence?: number | null;
  themes?: string[];
}

export interface ExportThemeRow {
  name: string;
  description: string;
  commentCount: number;
  sharePct: number;
  impactScore: number | null;
  positiveCount?: number;
  neutralCount?: number;
  negativeCount?: number;
}

export interface ExportInsightRow {
  impactRank: number;
  title: string;
  category: string;
  evidenceStrength: string;
  segmentScope: string | null;
  summary: string;
  recommendation: string;
  suggestedAction: string;
  limitations: string | null;
  evidenceRefs: string[];
}

export interface ExecutiveReportPayload {
  datasetName: string;
  datasetId: string;
  fileName: string;
  generatedAt: string;
  analysisVersion: string;
  filterState: ReportFilterState;
  totalFilteredRecords: number;
  commentCount: number;
  nps: NpsResult;
  csat: CsatResult;
  sentimentSummary: {
    analyzedCount: number;
    positive: number;
    neutral: number;
    negative: number;
  };
  trends: TrendAnalysisResult;
  productSegments: SegmentMetric[];
  regionSegments: SegmentMetric[];
  customerTypeSegments: SegmentMetric[];
  themes: ExportThemeRow[];
  insights: ExportInsightRow[];
}

const FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;

/**
 * Prevents CSV / Spreadsheet Formula Injection (CWE-1236) and applies RFC-4180 quoting.
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);

  // Neutralize spreadsheet formula triggers before quoting.
  // Allow plain negative numbers like "-15" or "-4.2" so numeric columns remain valid numbers.
  const isNegativeNumber = /^-\d+(\.\d+)?$/.test(str.trim());
  if (!isNegativeNumber && FORMULA_PREFIX_REGEX.test(str)) {
    str = `'${str}`;
  }

  // RFC-4180 escaping
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }

  return str;
}

export function buildCsvDocument(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map((h) => sanitizeCsvCell(h)).join(',');
  const bodyLines = rows.map((row) => row.map((cell) => sanitizeCsvCell(cell)).join(','));
  // Prepend UTF-8 BOM for reliable Excel Unicode handling
  return '\uFEFF' + [headerLine, ...bodyLines].join('\r\n');
}

export function formatResponsesCsv(
  rows: ExportResponseRow[],
  options: { maskPii?: boolean } = {}
): string {
  const maskPii = options.maskPii ?? false;
  const headers = [
    'row_number',
    'source_id',
    'response_date',
    'nps_score',
    'csat_score',
    'product',
    'region',
    'customer_type',
    'sentiment',
    'sentiment_confidence',
    'themes',
    'comment',
  ];

  const dataRows = rows.map((r) => {
    const dateStr =
      r.responseDate instanceof Date
        ? r.responseDate.toISOString().split('T')[0]
        : typeof r.responseDate === 'string'
        ? r.responseDate.split('T')[0]
        : '';

    const rawComment = r.commentText ?? '';
    const commentOut = maskPii ? scrubPII(rawComment).scrubbedText : rawComment;

    return [
      r.rowNumber,
      r.sourceId ?? '',
      dateStr,
      r.npsScore ?? '',
      r.csatScore ?? '',
      r.product ?? '',
      r.region ?? '',
      r.customerType ?? '',
      r.sentiment ?? '',
      r.sentimentConfidence ?? '',
      (r.themes ?? []).join('; '),
      commentOut,
    ];
  });

  return buildCsvDocument(headers, dataRows);
}

export function formatSegmentsCsv(
  byProduct: SegmentMetric[],
  byRegion: SegmentMetric[],
  byCustomerType: SegmentMetric[]
): string {
  const headers = [
    'dimension',
    'segment_value',
    'sample_size',
    'reliable_sample_n_gte_30',
    'nps_score',
    'nps_valid_responses',
    'promoter_pct',
    'passive_pct',
    'detractor_pct',
    'csat_satisfied_pct',
    'csat_average_score',
    'csat_valid_responses',
  ];

  const mapRows = (dimension: string, segments: SegmentMetric[]) =>
    segments.map((s) => [
      dimension,
      s.segmentValue,
      s.totalResponses,
      s.isReliable ? 'YES' : 'NO (N < 30)',
      s.nps.npsScore ?? '',
      s.nps.totalValidResponses,
      s.nps.promoterPct,
      s.nps.passivePct,
      s.nps.detractorPct,
      s.csat.csatScorePct ?? '',
      s.csat.averageScore ?? '',
      s.csat.totalValidResponses,
    ]);

  return buildCsvDocument(headers, [
    ...mapRows('Product', byProduct),
    ...mapRows('Region', byRegion),
    ...mapRows('Customer Type', byCustomerType),
  ]);
}

export function formatThemesCsv(themes: ExportThemeRow[]): string {
  const headers = [
    'theme_name',
    'description',
    'comment_count',
    'share_pct',
    'detractor_impact_score',
    'positive_count',
    'neutral_count',
    'negative_count',
  ];

  const dataRows = themes.map((t) => [
    t.name,
    t.description,
    t.commentCount,
    t.sharePct,
    t.impactScore ?? '',
    t.positiveCount ?? '',
    t.neutralCount ?? '',
    t.negativeCount ?? '',
  ]);

  return buildCsvDocument(headers, dataRows);
}

export function formatInsightsCsv(insights: ExportInsightRow[]): string {
  const headers = [
    'priority_rank',
    'title',
    'category',
    'evidence_strength',
    'segment_scope',
    'summary',
    'recommendation',
    'suggested_action',
    'limitations',
    'evidence_references',
  ];

  const dataRows = insights.map((i) => [
    i.impactRank,
    i.title,
    i.category,
    i.evidenceStrength,
    i.segmentScope ?? '',
    i.summary,
    i.recommendation,
    i.suggestedAction,
    i.limitations ?? '',
    i.evidenceRefs.join(' | '),
  ]);

  return buildCsvDocument(headers, dataRows);
}

export function serializeFilterState(filterState: ReportFilterState): string {
  const clean: Record<string, string> = {};
  if (filterState.product && filterState.product !== 'ALL') clean.product = filterState.product;
  if (filterState.region && filterState.region !== 'ALL') clean.region = filterState.region;
  if (filterState.customerType && filterState.customerType !== 'ALL') clean.customerType = filterState.customerType;
  if (filterState.startDate) clean.startDate = filterState.startDate;
  if (filterState.endDate) clean.endDate = filterState.endDate;
  return JSON.stringify(clean);
}

export function describeFilterState(filterState: ReportFilterState): string {
  const parts: string[] = [];
  if (filterState.product && filterState.product !== 'ALL') parts.push(`Product: ${filterState.product}`);
  if (filterState.region && filterState.region !== 'ALL') parts.push(`Region: ${filterState.region}`);
  if (filterState.customerType && filterState.customerType !== 'ALL') parts.push(`Tier: ${filterState.customerType}`);
  if (filterState.startDate || filterState.endDate) {
    parts.push(`Date: ${filterState.startDate || 'Start'} to ${filterState.endDate || 'Present'}`);
  }
  return parts.length > 0 ? parts.join(' | ') : 'All Records (Unfiltered)';
}
