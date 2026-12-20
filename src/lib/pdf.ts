/**
 * Pure-TypeScript Executive PDF 1.4 Generator
 * Produces valid, multi-page PDF binaries without native dependencies or font-file path issues.
 * Ensures compatibility across Linux containers, Vercel Serverless, and desktop PDF viewers.
 */

import { ExecutiveReportPayload, describeFilterState } from './reports';

const PAGE_WIDTH = 595.28; // A4 width in pt
const PAGE_HEIGHT = 841.89; // A4 height in pt
const MARGIN_LEFT = 42;
const MARGIN_RIGHT = 42;
const MARGIN_TOP = 46;
const MARGIN_BOTTOM = 48;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_LEFT - MARGIN_RIGHT;

function sanitizePdfText(input: string): string {
  // Map common Unicode punctuation to WinAnsi/ASCII equivalents so Helvetica renders cleanly
  return input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2265/g, '>=')
    .replace(/\u2264/g, '<=')
    .replace(/\u2022/g, '*')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapText(text: string, maxCharsPerLine: number): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word.length > maxCharsPerLine ? word.slice(0, maxCharsPerLine) : word;
    } else if (current.length + 1 + word.length <= maxCharsPerLine) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = word.length > maxCharsPerLine ? word.slice(0, maxCharsPerLine) : word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

class PdfDocumentBuilder {
  private pages: string[][] = [];
  private cursorY = PAGE_HEIGHT - MARGIN_TOP;
  private currentPageOps: string[] = [];

  constructor() {
    this.startNewPage();
  }

  private startNewPage(): void {
    this.currentPageOps = [];
    this.pages.push(this.currentPageOps);
    this.cursorY = PAGE_HEIGHT - MARGIN_TOP;
  }

  public ensureSpace(neededHeight: number): void {
    if (this.cursorY - neededHeight < MARGIN_BOTTOM) {
      this.startNewPage();
    }
  }

  public getY(): number {
    return this.cursorY;
  }

  public moveDown(points: number): void {
    this.cursorY -= points;
  }

  public drawRect(
    x: number,
    y: number,
    w: number,
    h: number,
    fillRgb?: [number, number, number],
    strokeRgb?: [number, number, number],
    lineWidth = 0.75
  ): void {
    const ops: string[] = ['q'];
    ops.push(`${lineWidth.toFixed(2)} w`);
    if (fillRgb) ops.push(`${fillRgb[0].toFixed(3)} ${fillRgb[1].toFixed(3)} ${fillRgb[2].toFixed(3)} rg`);
    if (strokeRgb) ops.push(`${strokeRgb[0].toFixed(3)} ${strokeRgb[1].toFixed(3)} ${strokeRgb[2].toFixed(3)} RG`);
    ops.push(`${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re`);
    if (fillRgb && strokeRgb) ops.push('B');
    else if (fillRgb) ops.push('f');
    else ops.push('S');
    ops.push('Q');
    this.currentPageOps.push(ops.join('\n'));
  }

  public drawText(
    text: string,
    x: number,
    y: number,
    options: {
      size?: number;
      bold?: boolean;
      color?: [number, number, number];
    } = {}
  ): void {
    const size = options.size ?? 10;
    const fontKey = options.bold ? '/F2' : '/F1';
    const [r, g, b] = options.color ?? [0.06, 0.09, 0.16];
    const escaped = sanitizePdfText(text);
    this.currentPageOps.push(
      `BT\n${fontKey} ${size.toFixed(1)} Tf\n${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg\n1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm\n(${escaped}) Tj\nET`
    );
  }

  public drawSectionHeader(title: string): void {
    this.ensureSpace(34);
    this.moveDown(10);
    this.drawRect(MARGIN_LEFT, this.cursorY - 3, 4, 14, [0.31, 0.27, 0.90]);
    this.drawText(title, MARGIN_LEFT + 10, this.cursorY, { size: 12, bold: true, color: [0.06, 0.09, 0.16] });
    this.moveDown(8);
    this.drawRect(MARGIN_LEFT, this.cursorY, CONTENT_WIDTH, 0.5, [0.88, 0.91, 0.94]);
    this.moveDown(14);
  }

  public drawParagraph(
    text: string,
    options: { size?: number; bold?: boolean; color?: [number, number, number]; indent?: number; lineHeight?: number } = {}
  ): void {
    const size = options.size ?? 9;
    const lineHeight = options.lineHeight ?? size * 1.42;
    const indent = options.indent ?? 0;
    const approxCharWidth = size * 0.51;
    const maxChars = Math.max(20, Math.floor((CONTENT_WIDTH - indent) / approxCharWidth));
    const lines = wrapText(text, maxChars);

    for (const line of lines) {
      this.ensureSpace(lineHeight + 4);
      this.drawText(line, MARGIN_LEFT + indent, this.cursorY, {
        size,
        bold: options.bold,
        color: options.color,
      });
      this.moveDown(lineHeight);
    }
  }

  public drawProgressBar(
    label: string,
    valueLabel: string,
    pct: number,
    barColor: [number, number, number]
  ): void {
    this.ensureSpace(24);
    this.drawText(label, MARGIN_LEFT, this.cursorY, { size: 8.5, bold: true, color: [0.20, 0.25, 0.33] });
    this.drawText(valueLabel, MARGIN_LEFT + CONTENT_WIDTH - 130, this.cursorY, {
      size: 8.5,
      color: [0.20, 0.25, 0.33],
    });
    this.moveDown(6);
    const barY = this.cursorY - 5;
    this.drawRect(MARGIN_LEFT, barY, CONTENT_WIDTH, 7, [0.95, 0.96, 0.98]);
    const clampedPct = Math.max(0, Math.min(100, pct));
    if (clampedPct > 0) {
      this.drawRect(MARGIN_LEFT, barY, (CONTENT_WIDTH * clampedPct) / 100, 7, barColor);
    }
    this.moveDown(15);
  }

  public build(footerLabel: string): Buffer {
    const totalPages = this.pages.length;

    // Stamp page headers/footers on every page
    this.pages.forEach((ops, idx) => {
      const pageNum = idx + 1;
      const footerRule = `q\n0.88 0.91 0.94 rg\n${MARGIN_LEFT.toFixed(2)} 34.00 ${CONTENT_WIDTH.toFixed(2)} 0.50 re\nf\nQ`;
      const footerLeft = `BT\n/F1 7.5 Tf\n0.39 0.45 0.55 rg\n1 0 0 1 ${MARGIN_LEFT.toFixed(2)} 22.00 Tm\n(${sanitizePdfText(footerLabel)}) Tj\nET`;
      const footerRight = `BT\n/F1 7.5 Tf\n0.39 0.45 0.55 rg\n1 0 0 1 ${(PAGE_WIDTH - MARGIN_RIGHT - 56).toFixed(2)} 22.00 Tm\n(Page ${pageNum} of ${totalPages}) Tj\nET`;
      ops.push(footerRule, footerLeft, footerRight);
    });

    // Build PDF object table:
    // 1: Catalog
    // 2: Pages
    // 3: Font Helvetica (/F1)
    // 4: Font Helvetica-Bold (/F2)
    // For each page i: pageObj = 5 + i*2, contentObj = 6 + i*2
    const objects: string[] = [];
    const pageObjectIds: number[] = [];

    for (let i = 0; i < totalPages; i++) {
      pageObjectIds.push(5 + i * 2);
    }

    objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
    objects.push(
      `2 0 obj\n<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${totalPages} >>\nendobj\n`
    );
    objects.push(`3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n`);
    objects.push(
      `4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n`
    );

    for (let i = 0; i < totalPages; i++) {
      const pageObjId = 5 + i * 2;
      const contentObjId = 6 + i * 2;
      const stream = this.pages[i].join('\n');
      const streamBytes = Buffer.byteLength(stream, 'utf8');

      objects.push(
        `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH.toFixed(2)} ${PAGE_HEIGHT.toFixed(2)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`
      );
      objects.push(`${contentObjId} 0 obj\n<< /Length ${streamBytes} >>\nstream\n${stream}\nendstream\nendobj\n`);
    }

    // Assemble document with exact byte offsets for xref
    const header = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
    const chunks: Buffer[] = [Buffer.from(header, 'latin1')];
    const offsets: number[] = [0];
    let currentOffset = chunks[0].length;

    for (const objStr of objects) {
      offsets.push(currentOffset);
      const buf = Buffer.from(objStr, 'utf8');
      chunks.push(buf);
      currentOffset += buf.length;
    }

    const xrefStart = currentOffset;
    const xrefLines: string[] = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`];
    for (let i = 1; i < offsets.length; i++) {
      xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
    }
    const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
    chunks.push(Buffer.from(xrefLines.join('') + trailer, 'utf8'));

    return Buffer.concat(chunks);
  }
}

export function generateExecutivePdfReport(payload: ExecutiveReportPayload): Buffer {
  const pdf = new PdfDocumentBuilder();

  // Cover Header Banner
  const bannerHeight = 82;
  const bannerY = pdf.getY() - bannerHeight + 12;
  pdf.drawRect(MARGIN_LEFT, bannerY, CONTENT_WIDTH, bannerHeight, [0.12, 0.16, 0.23]);
  pdf.drawRect(MARGIN_LEFT, bannerY, CONTENT_WIDTH, 4, [0.39, 0.40, 0.95]);
  pdf.drawText('CX INTELLIGENCE  |  EXECUTIVE SUMMARY REPORT', MARGIN_LEFT + 18, bannerY + 56, {
    size: 9,
    bold: true,
    color: [0.65, 0.71, 0.99],
  });
  pdf.drawText(payload.datasetName, MARGIN_LEFT + 18, bannerY + 34, {
    size: 17,
    bold: true,
    color: [1, 1, 1],
  });
  pdf.drawText(
    `Generated: ${new Date(payload.generatedAt).toISOString().replace('T', ' ').slice(0, 19)} UTC  |  Version: ${payload.analysisVersion}`,
    MARGIN_LEFT + 18,
    bannerY + 15,
    { size: 8, color: [0.80, 0.84, 0.88] }
  );
  pdf.moveDown(bannerHeight + 4);

  // Filter Scope Strip
  pdf.drawRect(MARGIN_LEFT, pdf.getY() - 16, CONTENT_WIDTH, 24, [0.97, 0.98, 0.99], [0.88, 0.91, 0.94]);
  pdf.drawText(`Active Scope: ${describeFilterState(payload.filterState)}`, MARGIN_LEFT + 10, pdf.getY() - 7, {
    size: 8,
    bold: true,
    color: [0.20, 0.25, 0.33],
  });
  pdf.moveDown(28);

  // 1. Headline KPI Cards
  pdf.drawSectionHeader('1. Headline Customer Experience Metrics');
  const cardGap = 10;
  const cardWidth = (CONTENT_WIDTH - cardGap * 3) / 4;
  const cardHeight = 62;
  const cardY = pdf.getY() - cardHeight + 8;

  const kpis = [
    {
      label: 'NET PROMOTER SCORE',
      value: payload.nps.npsScore !== null ? `${payload.nps.npsScore > 0 ? '+' : ''}${payload.nps.npsScore}` : 'N/A',
      sub: `n = ${payload.nps.totalValidResponses} valid`,
    },
    {
      label: 'CSAT SATISFIED %',
      value: payload.csat.csatScorePct !== null ? `${payload.csat.csatScorePct}%` : 'N/A',
      sub: payload.csat.averageScore !== null ? `Avg: ${payload.csat.averageScore}/5.0` : 'No CSAT data',
    },
    {
      label: 'FILTERED RESPONSES',
      value: String(payload.totalFilteredRecords),
      sub: `${payload.commentCount} comments`,
    },
    {
      label: 'ANALYZED SENTIMENT',
      value: String(payload.sentimentSummary.analyzedCount),
      sub:
        payload.sentimentSummary.analyzedCount > 0
          ? `${Math.round((payload.sentimentSummary.negative / payload.sentimentSummary.analyzedCount) * 100)}% negative`
          : 'Not analyzed',
    },
  ];

  kpis.forEach((k, i) => {
    const cx = MARGIN_LEFT + i * (cardWidth + cardGap);
    pdf.drawRect(cx, cardY, cardWidth, cardHeight, [1, 1, 1], [0.85, 0.88, 0.92]);
    pdf.drawRect(cx, cardY + cardHeight - 3, cardWidth, 3, [0.31, 0.27, 0.90]);
    pdf.drawText(k.label, cx + 8, cardY + 44, { size: 6.5, bold: true, color: [0.39, 0.45, 0.55] });
    pdf.drawText(k.value, cx + 8, cardY + 22, { size: 16, bold: true, color: [0.06, 0.09, 0.16] });
    pdf.drawText(k.sub, cx + 8, cardY + 9, { size: 7.5, color: [0.39, 0.45, 0.55] });
  });
  pdf.moveDown(cardHeight + 12);

  // NPS Distribution Bars
  pdf.drawText('NPS Score Distribution (Promoters 9-10 | Passives 7-8 | Detractors 0-6)', MARGIN_LEFT, pdf.getY(), {
    size: 9,
    bold: true,
    color: [0.20, 0.25, 0.33],
  });
  pdf.moveDown(14);
  pdf.drawProgressBar(
    'Promoters (9-10)',
    `${payload.nps.promoters} (${payload.nps.promoterPct}%)`,
    payload.nps.promoterPct,
    [0.06, 0.73, 0.51]
  );
  pdf.drawProgressBar(
    'Passives (7-8)',
    `${payload.nps.passives} (${payload.nps.passivePct}%)`,
    payload.nps.passivePct,
    [0.96, 0.62, 0.04]
  );
  pdf.drawProgressBar(
    'Detractors (0-6)',
    `${payload.nps.detractors} (${payload.nps.detractorPct}%)`,
    payload.nps.detractorPct,
    [0.96, 0.25, 0.37]
  );

  // 2. Sentiment Distribution
  pdf.drawSectionHeader('2. Comment Sentiment Distribution');
  const sa = payload.sentimentSummary;
  if (sa.analyzedCount === 0) {
    pdf.drawParagraph('No comments have been sentiment-classified for this dataset yet.', {
      color: [0.39, 0.45, 0.55],
    });
  } else {
    const posPct = Number(((sa.positive / sa.analyzedCount) * 100).toFixed(1));
    const neuPct = Number(((sa.neutral / sa.analyzedCount) * 100).toFixed(1));
    const negPct = Number(((sa.negative / sa.analyzedCount) * 100).toFixed(1));
    pdf.drawProgressBar(`Positive Sentiment`, `${sa.positive} of ${sa.analyzedCount} (${posPct}%)`, posPct, [0.06, 0.73, 0.51]);
    pdf.drawProgressBar(`Neutral Sentiment`, `${sa.neutral} of ${sa.analyzedCount} (${neuPct}%)`, neuPct, [0.96, 0.62, 0.04]);
    pdf.drawProgressBar(`Negative Sentiment`, `${sa.negative} of ${sa.analyzedCount} (${negPct}%)`, negPct, [0.96, 0.25, 0.37]);
  }

  // 3. Trend Summary
  pdf.drawSectionHeader('3. Weekly Trend Summary');
  if (payload.trends.buckets.length === 0) {
    pdf.drawParagraph('Insufficient dated responses to compute weekly trends.', { color: [0.39, 0.45, 0.55] });
  } else {
    const oc = payload.trends.overallChange;
    const deltaSummary = `Period shift: NPS ${oc.npsDelta !== null ? `${oc.npsDelta >= 0 ? '+' : ''}${oc.npsDelta} pts` : 'N/A'} | CSAT ${oc.csatSatisfiedPctDelta !== null ? `${oc.csatSatisfiedPctDelta >= 0 ? '+' : ''}${oc.csatSatisfiedPctDelta} pp` : 'N/A'} | Volume delta ${oc.volumeDelta >= 0 ? '+' : ''}${oc.volumeDelta}`;
    pdf.drawParagraph(deltaSummary, { size: 8.5, bold: true, color: [0.20, 0.25, 0.33] });
    pdf.moveDown(4);

    // Table header
    pdf.ensureSpace(22);
    pdf.drawRect(MARGIN_LEFT, pdf.getY() - 4, CONTENT_WIDTH, 16, [0.94, 0.96, 0.98]);
    pdf.drawText('Period', MARGIN_LEFT + 6, pdf.getY(), { size: 8, bold: true });
    pdf.drawText('Date Range', MARGIN_LEFT + 90, pdf.getY(), { size: 8, bold: true });
    pdf.drawText('Responses', MARGIN_LEFT + 250, pdf.getY(), { size: 8, bold: true });
    pdf.drawText('NPS', MARGIN_LEFT + 340, pdf.getY(), { size: 8, bold: true });
    pdf.drawText('CSAT %', MARGIN_LEFT + 415, pdf.getY(), { size: 8, bold: true });
    pdf.moveDown(16);

    for (const bucket of payload.trends.buckets.slice(-12)) {
      pdf.ensureSpace(15);
      pdf.drawText(bucket.period, MARGIN_LEFT + 6, pdf.getY(), { size: 8 });
      pdf.drawText(`${bucket.startDate} to ${bucket.endDate}`, MARGIN_LEFT + 90, pdf.getY(), { size: 7.5 });
      pdf.drawText(String(bucket.totalResponses), MARGIN_LEFT + 250, pdf.getY(), { size: 8 });
      pdf.drawText(bucket.nps.npsScore !== null ? String(bucket.nps.npsScore) : 'N/A', MARGIN_LEFT + 340, pdf.getY(), { size: 8 });
      pdf.drawText(bucket.csat.csatScorePct !== null ? `${bucket.csat.csatScorePct}%` : 'N/A', MARGIN_LEFT + 415, pdf.getY(), { size: 8 });
      pdf.moveDown(14);
    }
  }

  // 4. Segment Comparisons
  pdf.drawSectionHeader('4. Segment Performance Comparisons');
  const renderSegmentTable = (heading: string, rows: typeof payload.productSegments) => {
    pdf.ensureSpace(36);
    pdf.drawText(heading, MARGIN_LEFT, pdf.getY(), { size: 9, bold: true, color: [0.31, 0.27, 0.90] });
    pdf.moveDown(14);
    if (rows.length === 0) {
      pdf.drawParagraph('No segment data available.', { size: 8, color: [0.39, 0.45, 0.55] });
      return;
    }
    pdf.drawRect(MARGIN_LEFT, pdf.getY() - 4, CONTENT_WIDTH, 16, [0.94, 0.96, 0.98]);
    pdf.drawText('Segment', MARGIN_LEFT + 6, pdf.getY(), { size: 8, bold: true });
    pdf.drawText('N', MARGIN_LEFT + 175, pdf.getY(), { size: 8, bold: true });
    pdf.drawText('NPS', MARGIN_LEFT + 225, pdf.getY(), { size: 8, bold: true });
    pdf.drawText('CSAT %', MARGIN_LEFT + 290, pdf.getY(), { size: 8, bold: true });
    pdf.drawText('Avg CSAT', MARGIN_LEFT + 360, pdf.getY(), { size: 8, bold: true });
    pdf.drawText('Reliability', MARGIN_LEFT + 430, pdf.getY(), { size: 8, bold: true });
    pdf.moveDown(16);
    for (const seg of rows.slice(0, 10)) {
      pdf.ensureSpace(15);
      pdf.drawText(seg.segmentValue.slice(0, 28), MARGIN_LEFT + 6, pdf.getY(), { size: 8 });
      pdf.drawText(String(seg.totalResponses), MARGIN_LEFT + 175, pdf.getY(), { size: 8 });
      pdf.drawText(seg.nps.npsScore !== null ? String(seg.nps.npsScore) : 'N/A', MARGIN_LEFT + 225, pdf.getY(), { size: 8 });
      pdf.drawText(seg.csat.csatScorePct !== null ? `${seg.csat.csatScorePct}%` : 'N/A', MARGIN_LEFT + 290, pdf.getY(), { size: 8 });
      pdf.drawText(seg.csat.averageScore !== null ? `${seg.csat.averageScore}/5` : 'N/A', MARGIN_LEFT + 360, pdf.getY(), { size: 8 });
      pdf.drawText(seg.isReliable ? 'Sufficient' : 'Small (N<30)', MARGIN_LEFT + 430, pdf.getY(), {
        size: 7.5,
        color: seg.isReliable ? [0.02, 0.47, 0.34] : [0.71, 0.33, 0.04],
      });
      pdf.moveDown(14);
    }
    pdf.moveDown(6);
  };

  renderSegmentTable('By Product', payload.productSegments);
  renderSegmentTable('By Region', payload.regionSegments);

  // 5. Key Themes
  pdf.drawSectionHeader('5. Recurring Customer Themes & Pain Points');
  if (payload.themes.length === 0) {
    pdf.drawParagraph('No themes discovered yet. Run theme discovery to populate pain-point clusters.', {
      color: [0.39, 0.45, 0.55],
    });
  } else {
    for (const t of payload.themes) {
      pdf.ensureSpace(34);
      pdf.drawText(
        `${t.name}  (${t.commentCount} comments | ${t.sharePct}% share | Impact: ${t.impactScore !== null ? `${Math.round(t.impactScore * 100)}% detractor link` : 'N/A'})`,
        MARGIN_LEFT,
        pdf.getY(),
        { size: 9, bold: true, color: [0.06, 0.09, 0.16] }
      );
      pdf.moveDown(12);
      pdf.drawParagraph(t.description, { size: 8, indent: 8, color: [0.39, 0.45, 0.55] });
      pdf.moveDown(4);
    }
  }

  // 6. Ranked AI Insights & Evidence References
  pdf.drawSectionHeader('6. Prioritized CX Insights & Supporting Evidence');
  if (payload.insights.length === 0) {
    pdf.drawParagraph('No insights generated yet. Run insight generation on the AI Insights page.', {
      color: [0.39, 0.45, 0.55],
    });
  } else {
    for (const ins of payload.insights) {
      pdf.ensureSpace(64);
      pdf.drawText(
        `Priority #${ins.impactRank}  [${ins.evidenceStrength} EVIDENCE | ${ins.category}]`,
        MARGIN_LEFT,
        pdf.getY(),
        { size: 7.5, bold: true, color: [0.31, 0.27, 0.90] }
      );
      pdf.moveDown(12);
      pdf.drawParagraph(ins.title, { size: 9.5, bold: true, color: [0.06, 0.09, 0.16] });
      pdf.drawParagraph(ins.summary, { size: 8.5, color: [0.20, 0.25, 0.33] });
      pdf.drawParagraph(`Recommendation: ${ins.recommendation}`, { size: 8, indent: 8, color: [0.15, 0.23, 0.35] });
      pdf.drawParagraph(`Action: ${ins.suggestedAction}`, { size: 8, indent: 8, color: [0.15, 0.23, 0.35] });
      if (ins.evidenceRefs.length > 0) {
        pdf.drawParagraph(`Evidence Refs: ${ins.evidenceRefs.slice(0, 3).join(' | ')}`, {
          size: 7.5,
          indent: 8,
          color: [0.39, 0.45, 0.55],
        });
      }
      if (ins.limitations) {
        pdf.drawParagraph(`Limitations: ${ins.limitations}`, {
          size: 7.5,
          indent: 8,
          color: [0.71, 0.33, 0.04],
        });
      }
      pdf.moveDown(8);
    }
  }

  // 7. Methodology & Limitations
  pdf.drawSectionHeader('7. Methodology, Privacy & Limitations');
  pdf.drawParagraph(
    'Deterministic Accuracy Guarantee: All NPS, CSAT, distribution, segment, and trend metrics are calculated strictly in application code using valid response denominators. Missing or invalid scores are excluded rather than replaced with zero.',
    { size: 8, color: [0.27, 0.33, 0.41] }
  );
  pdf.drawParagraph(
    'Privacy & Redaction: Customer comments included in AI processing and evidence excerpts are scrubbed for detected PII (email addresses, phone numbers, and SSN/payment sequences). Associations between themes and low scores indicate correlation, not proven causation.',
    { size: 8, color: [0.27, 0.33, 0.41] }
  );
  pdf.drawParagraph(
    'Statistical Reliability: Segments with fewer than 30 responses (N < 30) are flagged as small samples and should be interpreted with caution before major strategic decisions.',
    { size: 8, color: [0.27, 0.33, 0.41] }
  );

  return pdf.build(`CX Intelligence Report | Dataset ${payload.datasetId.slice(0, 8)} | Confidential`);
}
