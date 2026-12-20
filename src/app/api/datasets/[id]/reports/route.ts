import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const { id } = params;
    const reports = await prisma.report.findMany({
      where: { datasetId: id },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    return NextResponse.json({
      success: true,
      data: reports,
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: { code: 'FETCH_REPORTS_FAILED', message: 'Failed to retrieve report history.' } },
      { status: 500 }
    );
  }
}
