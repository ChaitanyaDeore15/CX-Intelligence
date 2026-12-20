import React from 'react';
import Link from 'next/link';
import { prisma } from '@/lib/db';
import { RETENTION_POLICY } from '@/lib/privacy';
import { resolveLlmConfig } from '@/lib/llm';
import { Card, CardHeader, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Cpu, ShieldCheck, Trash2, Clock } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const llm = resolveLlmConfig();
  const aiProvider = llm.provider.toUpperCase();
  const aiKeyConfigured = llm.provider !== 'mock' && llm.apiKey.length > 0;
  const aiModelName = llm.model;

  let auditEvents: Array<{
    id: string;
    action: string;
    datasetId: string | null;
    detailsJson: string | null;
    actor: string;
    createdAt: Date;
  }> = [];

  try {
    auditEvents = await prisma.auditEvent.findMany({
      orderBy: { createdAt: 'desc' },
      take: 25,
    });
  } catch (e) {
    console.error('Database notice on Settings audit log:', e);
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Settings & Data Privacy</h1>
        <p className="text-xs text-slate-500 mt-1">
          Inspect active AI configuration, PII masking guarantees, data retention policy, and security audit trail.
        </p>
      </div>

      {/* AI Provider Configuration */}
      <Card>
        <CardHeader
          title="AI Provider Settings"
          subtitle="Server-side LLM interface configured via environment variables (no secrets exposed to browser)"
        />
        <CardContent className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-slate-50 rounded-xl border border-slate-100">
            <div className="flex items-center gap-3">
              <Cpu className="h-5 w-5 text-indigo-600" />
              <div>
                <span className="font-semibold text-slate-900 text-xs block">Active AI Provider</span>
                <span className="text-slate-500 text-[11px]">
                  Model target: <code>{aiModelName}</code> | API key: {aiKeyConfigured ? 'Configured on server' : 'Not configured (using deterministic fallback)'}
                </span>
              </div>
            </div>
            <Badge variant={aiKeyConfigured && aiProvider !== 'MOCK' ? 'success' : 'info'}>
              {aiProvider === 'MOCK' || !aiKeyConfigured ? 'LOCAL DETERMINISTIC ENGINE' : aiProvider}
            </Badge>
          </div>

          <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-900">
            <strong>Rule Compliance:</strong> All numerical calculations (NPS, CSAT, distributions, trends) remain
            100% deterministic in TypeScript code. The AI boundary is restricted to comment classification and
            narrative synthesis.
          </div>
        </CardContent>
      </Card>

      {/* Data Privacy & Retention */}
      <Card>
        <CardHeader
          title="Privacy & Data Retention Controls"
          subtitle="Customer privacy guarantees and right-to-be-forgotten erasure behavior"
        />
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between py-2 border-b border-slate-100">
            <div>
              <div className="text-xs font-semibold text-slate-900">Automated PII Masking</div>
              <div className="text-[11px] text-slate-500">
                Scrubs email addresses, phone numbers, and SSN/payment sequences before external AI processing and in default CSV exports
              </div>
            </div>
            <Badge variant="success">ENABLED</Badge>
          </div>

          <div className="flex items-center justify-between py-2 border-b border-slate-100">
            <div>
              <div className="text-xs font-semibold text-slate-900">Storage & Response Headers</div>
              <div className="text-[11px] text-slate-500">
                Private non-cached exports (<code>no-store, private</code>), HSTS, <code>X-Frame-Options: DENY</code>, <code>nosniff</code>
              </div>
            </div>
            <Badge variant="success">HARDENED</Badge>
          </div>

          <div className="flex items-center justify-between py-2 border-b border-slate-100">
            <div>
              <div className="text-xs font-semibold text-slate-900">Retention Schedule</div>
              <div className="text-[11px] text-slate-500">
                Active datasets: {RETENTION_POLICY.activeDatasetDays} days | PII-free audit logs: {RETENTION_POLICY.auditEventDays} days
              </div>
            </div>
            <Badge variant="info">POLICY ACTIVE</Badge>
          </div>

          <div className="flex items-center justify-between py-2">
            <div>
              <div className="text-xs font-semibold text-slate-900">User-Controlled Hard Deletion</div>
              <div className="text-[11px] text-slate-500 max-w-xl">
                {RETENTION_POLICY.backupRetentionNote}
              </div>
            </div>
            <Link href="/workspace">
              <Button variant="outline" size="sm" className="gap-1.5 shrink-0">
                <Trash2 className="h-3.5 w-3.5" />
                <span>Manage Datasets</span>
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>

      {/* Audit Log */}
      <Card>
        <CardHeader
          title="Recent Audit Events"
          subtitle="PII-free operational audit log of uploads, analyses, exports, and dataset deletions"
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider">
              <tr>
                <th className="py-3 px-5">Action</th>
                <th className="py-3 px-5">Dataset Ref</th>
                <th className="py-3 px-5">Details</th>
                <th className="py-3 px-5">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {auditEvents.map((ev) => (
                <tr key={ev.id} className="hover:bg-slate-50/80">
                  <td className="py-3 px-5">
                    <Badge
                      variant={
                        ev.action === 'DATASET_DELETED'
                          ? 'error'
                          : ev.action === 'REPORT_EXPORTED'
                          ? 'purple'
                          : 'info'
                      }
                      size="sm"
                    >
                      {ev.action}
                    </Badge>
                  </td>
                  <td className="py-3 px-5 font-mono text-[11px] text-slate-500">
                    {ev.datasetId ? ev.datasetId.slice(0, 8) : 'purged'}
                  </td>
                  <td className="py-3 px-5 text-slate-600 font-mono text-[11px] max-w-md truncate">
                    {ev.detailsJson || '—'}
                  </td>
                  <td className="py-3 px-5 text-slate-500 font-mono text-[11px] whitespace-nowrap">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {new Date(ev.createdAt).toLocaleString()}
                    </span>
                  </td>
                </tr>
              ))}
              {auditEvents.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-slate-400">
                    <ShieldCheck className="h-6 w-6 text-slate-300 mx-auto mb-1" />
                    No audit events recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
