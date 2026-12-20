import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { resolveLlmConfig } from '@/lib/llm';

export const dynamic = 'force-dynamic';

export async function GET() {
  const startTime = Date.now();
  let dbStatus: 'connected' | 'unreachable' = 'unreachable';
  let datasetCount = 0;

  try {
    datasetCount = await prisma.dataset.count();
    dbStatus = 'connected';
  } catch {
    dbStatus = 'unreachable';
  }

  const responseTimeMs = Date.now() - startTime;
  const healthy = dbStatus === 'connected';
  const llm = resolveLlmConfig();

  return NextResponse.json(
    {
      status: healthy ? 'healthy' : 'degraded',
      version: '1.0.0',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      database: {
        status: dbStatus,
        datasetCount,
        responseTimeMs,
      },
      ai: {
        provider: llm.provider,
        model: llm.model,
        configured: llm.provider !== 'mock' && llm.apiKey.length > 0,
        hasGroqKey: Boolean(process.env.GROQ_API_KEY?.trim()),
      },
      system: {
        nodeVersion: process.version,
        memoryUsageMb: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
      },
    },
    { status: healthy ? 200 : 503, headers: { 'Cache-Control': 'no-store' } }
  );
}
