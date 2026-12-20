import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { classifyCommentsBatch } from '@/lib/sentiment';
import { checkRateLimit, getClientIdentifier } from '@/lib/rate-limit';
import { logEvent } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const INSERT_BATCH_SIZE = 500;

export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  const clientId = getClientIdentifier(request);
  const rl = checkRateLimit(`sentiment:${clientId}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { success: false, error: { code: 'RATE_LIMITED', message: 'Too many sentiment analysis requests. Please retry shortly.' } },
      { status: 429 }
    );
  }

  let jobId: string | null = null;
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

    // Single query returning only unanalyzed comments (avoids loading already classified records)
    const unanalyzed = await prisma.surveyResponse.findMany({
      where: {
        datasetId: id,
        commentText: { not: null },
        sentimentResult: { is: null },
      },
      select: {
        id: true,
        commentText: true,
      },
    });

    const job = await prisma.analysisJob.create({
      data: {
        datasetId: id,
        jobType: 'SENTIMENT',
        status: 'PROCESSING',
        totalItems: unanalyzed.length,
        processedItems: 0,
        startedAt: new Date(),
      },
    });
    jobId = job.id;

    // Classify in controlled batches (uses Groq/configured LLM when available, deterministic fallback otherwise)
    const validItems = unanalyzed
      .filter((r): r is { id: string; commentText: string } => Boolean(r.commentText && r.commentText.trim().length > 0))
      .map((r) => ({ id: r.id, commentText: r.commentText }));

    const { results: classified, usedLlm, promptVersion } = await classifyCommentsBatch(validItems);

    const resultsBatch = classified.map((res) => ({
      responseId: res.id,
      sentiment: res.sentiment,
      confidence: res.confidence,
      explanation: res.explanation,
      modelName: res.modelName,
    }));

    for (let i = 0; i < resultsBatch.length; i += INSERT_BATCH_SIZE) {
      const chunk = resultsBatch.slice(i, i + INSERT_BATCH_SIZE);
      await prisma.sentimentResult.createMany({
        data: chunk,
        skipDuplicates: true,
      });
    }

    const durationMs = Date.now() - startedAt;

    await Promise.all([
      prisma.analysisJob.update({
        where: { id: job.id },
        data: {
          status: 'COMPLETED',
          progress: 100,
          processedItems: resultsBatch.length,
          completedAt: new Date(),
        },
      }),
      prisma.auditEvent.create({
        data: {
          datasetId: id,
          action: 'SENTIMENT_ANALYZED',
          detailsJson: JSON.stringify({
            jobId: job.id,
            processedItems: resultsBatch.length,
            usedLlm,
            promptVersion,
            durationMs,
          }),
        },
      }),
    ]);

    logEvent('info', 'sentiment_batch_completed', {
      datasetId: id,
      jobId: job.id,
      processedItems: resultsBatch.length,
      usedLlm,
      durationMs,
    });

    return NextResponse.json({
      success: true,
      data: {
        jobId: job.id,
        processedItems: resultsBatch.length,
        totalItems: unanalyzed.length,
        usedLlm,
        promptVersion,
        durationMs,
      },
    });
  } catch (error) {
    if (jobId) {
      await prisma.analysisJob
        .update({
          where: { id: jobId },
          data: {
            status: 'FAILED',
            errorMessage: error instanceof Error ? error.message.slice(0, 240) : 'Unknown error',
            completedAt: new Date(),
          },
        })
        .catch(() => {});
    }
    logEvent('error', 'sentiment_batch_failed', {
      datasetId: params.id,
      error: error instanceof Error ? error.message : 'unknown',
    });
    return NextResponse.json(
      { success: false, error: { code: 'SENTIMENT_JOB_FAILED', message: 'Sentiment analysis failed.' } },
      { status: 500 }
    );
  }
}
