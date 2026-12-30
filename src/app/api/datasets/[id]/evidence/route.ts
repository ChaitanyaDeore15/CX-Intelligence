import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { PRESET_THEME_TAXONOMY } from '@/lib/themes';
import { scrubPII } from '@/lib/privacy';

export const dynamic = 'force-dynamic';

/**
 * Returns paginated supporting survey records for either a persisted insight (?insightId=...)
 * or a dissatisfaction driver theme (?theme=...), with PII redacted in comment text.
 */
export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const { id: datasetId } = params;
    const { searchParams } = new URL(request.url);
    const insightId = searchParams.get('insightId');
    const themeParam = searchParams.get('theme');
    const offset = Math.max(0, Number.parseInt(searchParams.get('offset') || '0', 10) || 0);
    const limit = Math.min(50, Math.max(1, Number.parseInt(searchParams.get('limit') || '10', 10) || 10));

    let scopeLabel = 'All Records';
    let filterPositive = false;
    let themeName: string | null = null;
    let productFilter: string | null = null;
    let regionFilter: string | null = null;
    let customerTypeFilter: string | null = null;
    let citedResponseIds = new Set<string>();

    if (insightId) {
      const insight = await prisma.generatedInsight.findFirst({
        where: { id: insightId, datasetId },
        include: {
          evidences: { select: { responseId: true } },
        },
      });
      if (!insight) {
        return NextResponse.json(
          { success: false, error: { code: 'NOT_FOUND', message: 'Insight not found.' } },
          { status: 404 }
        );
      }

      citedResponseIds = new Set(insight.evidences.map((e) => e.responseId));
      filterPositive = insight.category === 'POSITIVE_HIGHLIGHT';
      scopeLabel = insight.segmentScope || insight.title;

      const scope = insight.segmentScope || '';
      const themeMatch = scope.match(/Theme:\s*([^|(]+)/i);
      const prodMatch = scope.match(/Product:\s*([^,|()]+)/i);
      const regMatch = scope.match(/Region:\s*([^,|()]+)/i);
      const tierMatch = scope.match(/Customer\s*Type:\s*([^,|()]+)/i);

      if (themeMatch?.[1]) themeName = themeMatch[1].trim();
      else if (prodMatch?.[1]) productFilter = prodMatch[1].trim();
      else if (regMatch?.[1]) regionFilter = regMatch[1].trim();
      else if (tierMatch?.[1]) customerTypeFilter = tierMatch[1].trim();
    } else if (themeParam) {
      themeName = themeParam.trim();
      scopeLabel = `Theme: ${themeName}`;
    }

    const where: any = { datasetId };
    if (productFilter) where.product = productFilter;
    if (regionFilter) where.region = regionFilter;
    if (customerTypeFilter) where.customerType = customerTypeFilter;

    if (filterPositive) {
      where.OR = [{ npsScore: { gte: 9 } }, { csatScore: { gte: 4 } }];
    } else {
      where.OR = [{ npsScore: { lte: 6 } }, { csatScore: { lte: 2 } }];
    }

    if (themeName) {
      // Prefer persisted CommentThemeAssignment links; fall back to taxonomy keywords when unpersisted
      const dbTheme = await prisma.theme.findFirst({
        where: { datasetId, name: themeName },
        select: { id: true },
      });

      if (dbTheme) {
        where.themeAssignments = { some: { themeId: dbTheme.id } };
      } else {
        const preset = PRESET_THEME_TAXONOMY.find(
          (t) => t.name.toLowerCase() === themeName!.toLowerCase()
        );
        if (preset && preset.keywords.length > 0) {
          where.AND = [
            {
              OR: preset.keywords.map((kw) => ({
                commentText: { contains: kw, mode: 'insensitive' },
              })),
            },
          ];
        } else {
          where.commentText = { contains: themeName, mode: 'insensitive' };
        }
      }
    }

    const [totalMatching, rows] = await Promise.all([
      prisma.surveyResponse.count({ where }),
      prisma.surveyResponse.findMany({
        where,
        orderBy: [{ npsScore: filterPositive ? 'desc' : 'asc' }, { rowNumber: 'asc' }],
        skip: offset,
        take: limit,
        include: {
          sentimentResult: {
            select: { sentiment: true, confidence: true },
          },
        },
      }),
    ]);

    const records = rows.map((r) => ({
      id: r.id,
      sourceId: r.sourceId || `ROW-${r.rowNumber}`,
      rowNumber: r.rowNumber,
      npsScore: r.npsScore,
      csatScore: r.csatScore,
      responseDate: r.responseDate ? r.responseDate.toISOString().split('T')[0] : null,
      product: r.product,
      region: r.region,
      customerType: r.customerType,
      sentiment: r.sentimentResult?.sentiment ?? null,
      commentText: scrubPII(r.commentText || '').scrubbedText,
      isCited: citedResponseIds.has(r.id),
    }));

    return NextResponse.json({
      success: true,
      data: {
        scopeLabel,
        totalMatching,
        offset,
        limit,
        hasMore: offset + records.length < totalMatching,
        records,
      },
    });
  } catch {
    return NextResponse.json(
      { success: false, error: { code: 'EVIDENCE_FETCH_FAILED', message: 'Failed to load supporting records.' } },
      { status: 500 }
    );
  }
}
