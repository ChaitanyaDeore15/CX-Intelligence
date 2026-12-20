import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { calculateNps, calculateCsat, computeNpsDistribution, computeCsatDistribution } from '@/lib/metrics';
import { computeWeeklyTrends, computeMonthlyTrends, computeSegmentMetrics } from '@/lib/analytics';
import { identifyWorstSegment } from '@/lib/executive-summary';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const { id } = params;
    const { searchParams } = new URL(request.url);

    const product = searchParams.get('product');
    const region = searchParams.get('region');
    const customerType = searchParams.get('customerType');
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');
    const granularity = searchParams.get('granularity') === 'monthly' ? 'monthly' : 'weekly';
    const npsBracket = searchParams.get('npsBracket'); // PROMOTER | PASSIVE | DETRACTOR
    const csatBracket = searchParams.get('csatBracket'); // SATISFIED | NEUTRAL | DISSATISFIED

    // Build Prisma where filter
    const whereClause: any = { datasetId: id };
    if (product && product !== 'ALL') whereClause.product = product;
    if (region && region !== 'ALL') whereClause.region = region;
    if (customerType && customerType !== 'ALL') whereClause.customerType = customerType;

    if (startDate || endDate) {
      whereClause.responseDate = {};
      if (startDate) whereClause.responseDate.gte = new Date(startDate);
      if (endDate) {
        const end = new Date(endDate);
        end.setUTCHours(23, 59, 59, 999);
        whereClause.responseDate.lte = end;
      }
    }

    if (npsBracket === 'PROMOTER') whereClause.npsScore = { gte: 9, lte: 10 };
    else if (npsBracket === 'PASSIVE') whereClause.npsScore = { gte: 7, lte: 8 };
    else if (npsBracket === 'DETRACTOR') whereClause.npsScore = { gte: 0, lte: 6 };

    if (csatBracket === 'SATISFIED') whereClause.csatScore = { gte: 4 };
    else if (csatBracket === 'NEUTRAL') whereClause.csatScore = 3;
    else if (csatBracket === 'DISSATISFIED') whereClause.csatScore = { lte: 2 };

    const [responses, allRecordsForFilters] = await Promise.all([
      prisma.surveyResponse.findMany({
        where: whereClause,
        select: {
          id: true,
          sourceId: true,
          npsScore: true,
          csatScore: true,
          responseDate: true,
          commentText: true,
          product: true,
          region: true,
          customerType: true,
        },
      }),
      prisma.surveyResponse.findMany({
        where: { datasetId: id },
        select: { product: true, region: true, customerType: true, responseDate: true },
      }),
    ]);

    const nps = calculateNps(responses.map((r) => r.npsScore));
    const csat = calculateCsat(responses.map((r) => r.csatScore));
    const npsDistribution = computeNpsDistribution(responses.map((r) => r.npsScore));
    const csatDistribution = computeCsatDistribution(responses.map((r) => r.csatScore));
    const commentCount = responses.filter((r) => Boolean(r.commentText)).length;

    const productSegments = computeSegmentMetrics(
      responses.map((r) => ({ npsScore: r.npsScore, csatScore: r.csatScore, segmentVal: r.product }))
    );
    const regionSegments = computeSegmentMetrics(
      responses.map((r) => ({ npsScore: r.npsScore, csatScore: r.csatScore, segmentVal: r.region }))
    );
    const tierSegments = computeSegmentMetrics(
      responses.map((r) => ({ npsScore: r.npsScore, csatScore: r.csatScore, segmentVal: r.customerType }))
    );
    const { worstSegment, worstRegion } = identifyWorstSegment(
      productSegments,
      regionSegments,
      tierSegments,
      nps.npsScore
    );

    const trendInput = responses.map((r) => ({
      responseDate: r.responseDate,
      npsScore: r.npsScore,
      csatScore: r.csatScore,
    }));
    const trends = granularity === 'monthly' ? computeMonthlyTrends(trendInput) : computeWeeklyTrends(trendInput);

    const products = Array.from(new Set(allRecordsForFilters.map((r) => r.product).filter(Boolean))) as string[];
    const regions = Array.from(new Set(allRecordsForFilters.map((r) => r.region).filter(Boolean))) as string[];
    const customerTypes = Array.from(new Set(allRecordsForFilters.map((r) => r.customerType).filter(Boolean))) as string[];

    const validDates = allRecordsForFilters
      .map((r) => r.responseDate)
      .filter((d): d is Date => d instanceof Date && !isNaN(d.getTime()))
      .sort((a, b) => a.getTime() - b.getTime());

    return NextResponse.json({
      success: true,
      data: {
        totalFilteredRecords: responses.length,
        granularity,
        nps,
        csat,
        scoreDistributions: {
          nps: npsDistribution,
          csat: csatDistribution,
        },
        worstSegment,
        worstRegion,
        commentCount,
        trends,
        segments: {
          byProduct: productSegments,
          byRegion: regionSegments,
          byCustomerType: tierSegments,
        },
        availableFilters: {
          products,
          regions,
          customerTypes,
          dateBounds:
            validDates.length > 0
              ? {
                  min: validDates[0].toISOString().split('T')[0],
                  max: validDates[validDates.length - 1].toISOString().split('T')[0],
                }
              : null,
        },
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'ANALYTICS_FAILED',
          message: 'Failed to compute analytics for dataset.',
        },
      },
      { status: 500 }
    );
  }
}
