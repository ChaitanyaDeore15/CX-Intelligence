import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { logEvent } from '@/lib/logger';
import { RETENTION_POLICY } from '@/lib/privacy';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const { id } = params;
    const dataset = await prisma.dataset.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            responses: true,
            validationIssues: true,
            themes: true,
            insights: true,
            reports: true,
            analysisJobs: true,
          },
        },
      },
    });

    if (!dataset) {
      return NextResponse.json(
        { success: false, error: { code: 'NOT_FOUND', message: 'Dataset not found' } },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, data: dataset });
  } catch (error) {
    logEvent('error', 'dataset_fetch_failed', {
      datasetId: params.id,
      error: error instanceof Error ? error.message : 'unknown',
    });
    return NextResponse.json(
      { success: false, error: { code: 'FETCH_ERROR', message: 'Failed to fetch dataset details.' } },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const { id } = params;

    const existing = await prisma.dataset.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            responses: true,
            validationIssues: true,
            themes: true,
            insights: true,
            reports: true,
            analysisJobs: true,
          },
        },
      },
    });

    if (!existing) {
      return NextResponse.json(
        { success: false, error: { code: 'NOT_FOUND', message: 'Dataset not found' } },
        { status: 404 }
      );
    }

    // Cascade delete dataset and all dependent rows atomically, then record a PII-free audit event
    await prisma.$transaction([
      prisma.dataset.delete({ where: { id } }),
      prisma.auditEvent.create({
        data: {
          datasetId: null,
          action: 'DATASET_DELETED',
          detailsJson: JSON.stringify({
            deletedDatasetId: id,
            datasetName: existing.name,
            purgedCounts: existing._count,
          }),
        },
      }),
    ]);

    logEvent('info', 'dataset_deleted', {
      datasetId: id,
      purgedResponses: existing._count.responses,
      purgedThemes: existing._count.themes,
      purgedInsights: existing._count.insights,
      purgedReports: existing._count.reports,
    });

    return NextResponse.json({
      success: true,
      data: {
        deletedDatasetId: id,
        datasetName: existing.name,
        purgedCounts: existing._count,
        retentionNote: RETENTION_POLICY.backupRetentionNote,
        message: `Dataset "${existing.name}" and all active associated records have been permanently deleted.`,
      },
    });
  } catch (error) {
    logEvent('error', 'dataset_delete_failed', {
      datasetId: params.id,
      error: error instanceof Error ? error.message : 'unknown',
    });
    return NextResponse.json(
      { success: false, error: { code: 'DELETE_FAILED', message: 'Failed to delete dataset.' } },
      { status: 500 }
    );
  }
}
