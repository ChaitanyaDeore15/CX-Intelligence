import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { calculateNps, calculateCsat } from '@/lib/metrics';
import { scrubPII } from '@/lib/privacy';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const { id } = params;

    const themes = await prisma.theme.findMany({
      where: { datasetId: id },
      include: {
        _count: {
          select: { assignments: true },
        },
        assignments: {
          include: {
            response: {
              include: {
                sentimentResult: {
                  select: { sentiment: true },
                },
              },
            },
          },
          orderBy: { isRepresentative: 'desc' },
        },
      },
      orderBy: { commentCount: 'desc' },
    });

    const enriched = themes.map((t) => {
      const responses = t.assignments.map((a) => a.response);
      let positive = 0;
      let neutral = 0;
      let negative = 0;

      for (const r of responses) {
        const s = r.sentimentResult?.sentiment;
        if (s === 'POSITIVE') positive++;
        else if (s === 'NEUTRAL') neutral++;
        else if (s === 'NEGATIVE') negative++;
      }

      const nps = calculateNps(responses.map((r) => r.npsScore));
      const csat = calculateCsat(responses.map((r) => r.csatScore));

      const sampleComments = responses.slice(0, 6).map((r) => ({
        id: r.id,
        sourceId: r.sourceId,
        commentText: scrubPII(r.commentText || '').scrubbedText,
        npsScore: r.npsScore,
        csatScore: r.csatScore,
        product: r.product,
        region: r.region,
        sentiment: r.sentimentResult?.sentiment ?? null,
      }));

      return {
        id: t.id,
        name: t.name,
        description: t.description,
        commentCount: t.commentCount,
        impactScore: t.impactScore,
        sentimentSplit: {
          analyzed: positive + neutral + negative,
          positive,
          neutral,
          negative,
        },
        npsScore: nps.npsScore,
        avgCsat: csat.averageScore,
        sampleComments,
      };
    });

    return NextResponse.json({
      success: true,
      data: enriched,
    });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'FETCH_THEMES_FAILED',
          message: 'Failed to retrieve themes.',
        },
      },
      { status: 500 }
    );
  }
}
