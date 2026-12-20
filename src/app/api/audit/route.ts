import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const events = await prisma.auditEvent.findMany({
      orderBy: { createdAt: 'desc' },
      take: 40,
      select: {
        id: true,
        datasetId: true,
        action: true,
        detailsJson: true,
        actor: true,
        createdAt: true,
      },
    });

    return NextResponse.json({
      success: true,
      data: events,
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: { code: 'AUDIT_FETCH_FAILED', message: 'Failed to retrieve audit log.' } },
      { status: 500 }
    );
  }
}
