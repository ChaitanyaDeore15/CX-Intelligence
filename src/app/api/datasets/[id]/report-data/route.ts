import { NextResponse } from 'next/server';
import { assembleExecutiveReport } from '@/lib/report-builder';
import { ReportFilterState } from '@/lib/reports';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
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

    const report = await assembleExecutiveReport(id, filters);
    if (!report) {
      return NextResponse.json(
        { success: false, error: { code: 'NOT_FOUND', message: 'Dataset not found' } },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, data: report }, { headers: { 'Cache-Control': 'no-store, private' } });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: { code: 'REPORT_DATA_FAILED', message: 'Failed to assemble report data.' } },
      { status: 500 }
    );
  }
}
