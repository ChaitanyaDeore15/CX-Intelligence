import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { discoverThemesWithLlm } from '@/lib/themes';
import { checkRateLimit, getClientIdentifier } from '@/lib/rate-limit';
import { logEvent } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const INSERT_BATCH_SIZE = 500;

export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  const clientId = getClientIdentifier(request);
  const rl = checkRateLimit(`themes:${clientId}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { success: false, error: { code: 'RATE_LIMITED', message: 'Too many theme discovery requests. Please retry shortly.' } },
      { status: 429 }
    );
  }

  const startedAt = Date.now();
  try {
    const { id } = params;

    const dataset = await prisma.dataset.findUnique({ where: { id }, select: { id: true } });
    if (!dataset) {
      return NextResponse.json(
        { success: false, error: { code: 'NOT_FOUND', message: 'Dataset not found' } },
        { status: 404 }
      );
    }

    const responses = await prisma.surveyResponse.findMany({
      where: {
        datasetId: id,
        commentText: { not: null },
      },
      select: {
        id: true,
        commentText: true,
        npsScore: true,
        csatScore: true,
      },
    });

    const validComments = responses.filter(
      (r): r is typeof r & { commentText: string } =>
        typeof r.commentText === 'string' && r.commentText.trim().length > 0
    );

    const { themes: extracted, usedLlm, modelName } = await discoverThemesWithLlm(validComments);

    const job = await prisma.analysisJob.create({
      data: {
        datasetId: id,
        jobType: 'THEMES',
        status: 'PROCESSING',
        totalItems: validComments.length,
        processedItems: 0,
        startedAt: new Date(),
      },
    });

    // Clear previous themes for clean rerun without stale clusters
    await prisma.theme.deleteMany({ where: { datasetId: id } });

    // Batch persist themes and comment assignments (avoids N+1 upserts)
    for (const item of extracted) {
      const theme = await prisma.theme.create({
        data: {
          datasetId: id,
          name: item.name,
          description: item.description,
          commentCount: item.commentCount,
          impactScore: item.impactScore,
        },
      });

      const assignments = item.assignedResponseIds.map((respId, idx) => ({
        responseId: respId,
        themeId: theme.id,
        relevance: 1.0,
        isRepresentative: idx === 0,
      }));

      for (let i = 0; i < assignments.length; i += INSERT_BATCH_SIZE) {
        await prisma.commentThemeAssignment.createMany({
          data: assignments.slice(i, i + INSERT_BATCH_SIZE),
          skipDuplicates: true,
        });
      }
    }

    const durationMs = Date.now() - startedAt;

    await Promise.all([
      prisma.analysisJob.update({
        where: { id: job.id },
        data: {
          status: 'COMPLETED',
          progress: 100,
          processedItems: validComments.length,
          completedAt: new Date(),
        },
      }),
      prisma.auditEvent.create({
        data: {
          datasetId: id,
          action: 'THEMES_DISCOVERED',
          detailsJson: JSON.stringify({
            jobId: job.id,
            themesCount: extracted.length,
            analyzedComments: validComments.length,
            durationMs,
          }),
        },
      }),
    ]);

    logEvent('info', 'themes_discovered', {
      datasetId: id,
      themesCount: extracted.length,
      analyzedComments: validComments.length,
      durationMs,
    });

    return NextResponse.json({
      success: true,
      data: {
        discoveredThemesCount: extracted.length,
        analyzedComments: validComments.length,
        usedLlm,
        modelName,
        durationMs,
        themes: extracted,
      },
    });
  } catch (error) {
    logEvent('error', 'theme_discovery_failed', {
      datasetId: params.id,
      error: error instanceof Error ? error.message : 'unknown',
    });
    return NextResponse.json(
      { success: false, error: { code: 'THEME_DISCOVERY_FAILED', message: 'Theme discovery failed.' } },
      { status: 500 }
    );
  }
}
