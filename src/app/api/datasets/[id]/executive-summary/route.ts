import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { computeSegmentMetrics } from '@/lib/analytics';
import { buildExecutiveBrief } from '@/lib/executive-summary';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const { id } = params;
    const dataset = await prisma.dataset.findUnique({
      where: { id },
      select: { id: true, name: true, fileName: true, totalRows: true, validRows: true },
    });

    if (!dataset) {
      return NextResponse.json(
        { success: false, error: { code: 'NOT_FOUND', message: 'Dataset not found' } },
        { status: 404 }
      );
    }

    const responses = await prisma.surveyResponse.findMany({
      where: { datasetId: id },
      select: {
        id: true,
        sourceId: true,
        npsScore: true,
        csatScore: true,
        commentText: true,
        product: true,
        region: true,
        customerType: true,
      },
    });

    const productSegments = computeSegmentMetrics(
      responses.map((r) => ({ npsScore: r.npsScore, csatScore: r.csatScore, segmentVal: r.product }))
    );
    const regionSegments = computeSegmentMetrics(
      responses.map((r) => ({ npsScore: r.npsScore, csatScore: r.csatScore, segmentVal: r.region }))
    );
    const tierSegments = computeSegmentMetrics(
      responses.map((r) => ({ npsScore: r.npsScore, csatScore: r.csatScore, segmentVal: r.customerType }))
    );

    const brief = buildExecutiveBrief(responses, productSegments, regionSegments, tierSegments);

    return NextResponse.json({
      success: true,
      data: {
        dataset,
        ...brief,
      },
    });
  } catch {
    return NextResponse.json(
      { success: false, error: { code: 'EXECUTIVE_SUMMARY_FAILED', message: 'Failed to generate executive summary.' } },
      { status: 500 }
    );
  }
}
