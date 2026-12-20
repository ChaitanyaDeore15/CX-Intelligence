import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { assembleExecutiveReport, fetchExportResponseRows } from '@/lib/report-builder';
import {
  ExportTableType,
  formatInsightsCsv,
  formatResponsesCsv,
  formatSegmentsCsv,
  formatThemesCsv,
  ReportFilterState,
  serializeFilterState,
} from '@/lib/reports';
import { checkRateLimit, getClientIdentifier } from '@/lib/rate-limit';
import { logEvent } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const VALID_TABLES = new Set<ExportTableType>(['responses', 'segments', 'themes', 'insights']);

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  const clientId = getClientIdentifier(request);
  const rl = checkRateLimit(`export-csv:${clientId}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { success: false, error: { code: 'RATE_LIMITED', message: 'Too many export requests. Please retry shortly.' } },
      { status: 429 }
    );
  }

  try {
    const { id } = params;
    const { searchParams } = new URL(request.url);
    const rawTable = (searchParams.get('table') || 'responses').toLowerCase() as ExportTableType;
    if (!VALID_TABLES.has(rawTable)) {
      return NextResponse.json(
        { success: false, error: { code: 'INVALID_TABLE', message: 'Table must be responses, segments, themes, or insights.' } },
        { status: 400 }
      );
    }

    const filters: ReportFilterState = {
      product: searchParams.get('product'),
      region: searchParams.get('region'),
      customerType: searchParams.get('customerType'),
      startDate: searchParams.get('startDate'),
      endDate: searchParams.get('endDate'),
    };
    const maskPii = searchParams.get('maskPii') !== 'false';

    let csvContent = '';
    let datasetLabel = id.slice(0, 8);

    if (rawTable === 'responses') {
      const dataset = await prisma.dataset.findUnique({ where: { id }, select: { name: true } });
      if (!dataset) {
        return NextResponse.json(
          { success: false, error: { code: 'NOT_FOUND', message: 'Dataset not found' } },
          { status: 404 }
        );
      }
      datasetLabel = dataset.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || datasetLabel;
      const rows = await fetchExportResponseRows(id, filters);
      if (!rows) {
        return NextResponse.json(
          { success: false, error: { code: 'NOT_FOUND', message: 'Dataset not found' } },
          { status: 404 }
        );
      }
      csvContent = formatResponsesCsv(rows, { maskPii });
    } else {
      const report = await assembleExecutiveReport(id, filters);
      if (!report) {
        return NextResponse.json(
          { success: false, error: { code: 'NOT_FOUND', message: 'Dataset not found' } },
          { status: 404 }
        );
      }
      datasetLabel = report.datasetName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || datasetLabel;
      if (rawTable === 'segments') {
        csvContent = formatSegmentsCsv(report.productSegments, report.regionSegments, report.customerTypeSegments);
      } else if (rawTable === 'themes') {
        csvContent = formatThemesCsv(report.themes);
      } else {
        csvContent = formatInsightsCsv(report.insights);
      }
    }

    const filterStateJson = serializeFilterState(filters);
    const fileName = `cx_${datasetLabel}_${rawTable}.csv`;

    await Promise.all([
      prisma.report.create({
        data: {
          datasetId: id,
          title: `CSV Export — ${rawTable.toUpperCase()} (${datasetLabel})`,
          reportType: 'CSV_EXPORT',
          filterState: filterStateJson,
          fileUrl: null,
        },
      }),
      prisma.auditEvent.create({
        data: {
          datasetId: id,
          action: 'REPORT_EXPORTED',
          detailsJson: JSON.stringify({ format: 'CSV', table: rawTable, maskPii, filters: JSON.parse(filterStateJson) }),
        },
      }),
    ]);

    logEvent('info', 'csv_exported', { datasetId: id, table: rawTable, maskPii });

    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${fileName}"`,
        'Cache-Control': 'no-store, private',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    logEvent('error', 'csv_export_failed', {
      datasetId: params.id,
      error: error instanceof Error ? error.message : 'unknown',
    });
    return NextResponse.json(
      { success: false, error: { code: 'CSV_EXPORT_FAILED', message: 'Failed to generate CSV export.' } },
      { status: 500 }
    );
  }
}
