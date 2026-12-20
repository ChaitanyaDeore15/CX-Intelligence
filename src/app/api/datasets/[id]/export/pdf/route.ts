import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { assembleExecutiveReport } from '@/lib/report-builder';
import { generateExecutivePdfReport } from '@/lib/pdf';
import { ReportFilterState, serializeFilterState } from '@/lib/reports';
import { checkRateLimit, getClientIdentifier } from '@/lib/rate-limit';
import { logEvent } from '@/lib/logger';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  const clientId = getClientIdentifier(request);
  const rl = checkRateLimit(`export-pdf:${clientId}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { success: false, error: { code: 'RATE_LIMITED', message: 'Too many report generation requests. Please retry shortly.' } },
      { status: 429 }
    );
  }

  try {
    const { id } = params;
    const { searchParams } = new URL(request.url);
    const filters: ReportFilterState = {
      product: searchParams.get('product'),
      region: searchParams.get('region'),
      customerType: searchParams.get('customerType'),
      startDate: searchParams.get('startDate'),
      endDate: searchParams.get('endDate'),
    };

    const reportData = await assembleExecutiveReport(id, filters);
    if (!reportData) {
      return NextResponse.json(
        { success: false, error: { code: 'NOT_FOUND', message: 'Dataset not found' } },
        { status: 404 }
      );
    }

    const pdfBuffer = generateExecutivePdfReport(reportData);
    const slug = reportData.datasetName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || id.slice(0, 8);
    const fileName = `cx_executive_report_${slug}.pdf`;
    const filterStateJson = serializeFilterState(filters);

    await Promise.all([
      prisma.report.create({
        data: {
          datasetId: id,
          title: `Executive PDF Summary — ${reportData.datasetName}`,
          reportType: 'EXECUTIVE_PDF',
          filterState: filterStateJson,
          fileUrl: null,
        },
      }),
      prisma.auditEvent.create({
        data: {
          datasetId: id,
          action: 'REPORT_EXPORTED',
          detailsJson: JSON.stringify({
            format: 'PDF',
            analysisVersion: reportData.analysisVersion,
            totalFilteredRecords: reportData.totalFilteredRecords,
            filters: JSON.parse(filterStateJson),
          }),
        },
      }),
    ]);

    logEvent('info', 'pdf_exported', {
      datasetId: id,
      bytes: pdfBuffer.length,
      filteredRecords: reportData.totalFilteredRecords,
    });

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${fileName}"`,
        'Content-Length': String(pdfBuffer.length),
        'Cache-Control': 'no-store, private',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    logEvent('error', 'pdf_export_failed', {
      datasetId: params.id,
      error: error instanceof Error ? error.message : 'unknown',
    });
    return NextResponse.json(
      { success: false, error: { code: 'PDF_EXPORT_FAILED', message: 'Failed to generate executive PDF report.' } },
      { status: 500 }
    );
  }
}
