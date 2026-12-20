'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Printer, ArrowLeft, AlertTriangle } from 'lucide-react';
import { ExecutiveReportPayload, describeFilterState } from '@/lib/reports';

function PrintReportContent() {
  const searchParams = useSearchParams();
  const datasetId = searchParams.get('datasetId') || '';
  const [report, setReport] = useState<ExecutiveReportPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!datasetId) {
      setError('No datasetId specified.');
      setLoading(false);
      return;
    }

    const params = new URLSearchParams();
    ['product', 'region', 'customerType', 'startDate', 'endDate'].forEach((key) => {
      const val = searchParams.get(key);
      if (val && val !== 'ALL') params.set(key, val);
    });

    fetch(`/api/datasets/${encodeURIComponent(datasetId)}/report-data?${params.toString()}`)
      .then((res) => res.json())
      .then((res) => {
        if (res.success && res.data) {
          setReport(res.data);
        } else {
          setError(res.error?.message || 'Failed to load report data.');
        }
      })
      .catch(() => setError('Unable to reach report service.'))
      .finally(() => setLoading(false));
  }, [datasetId, searchParams]);

  if (loading) {
    return <div className="max-w-4xl mx-auto p-8 text-sm text-slate-500">Loading print-friendly report...</div>;
  }

  if (error || !report) {
    return (
      <div className="max-w-4xl mx-auto p-8 space-y-4">
        <p className="text-sm text-rose-600">{error || 'Report unavailable.'}</p>
        <Link href="/reports">
          <Button variant="outline" size="sm" className="gap-2">
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Reports</span>
          </Button>
        </Link>
      </div>
    );
  }

  const sa = report.sentimentSummary;
  const pct = (part: number, whole: number) => (whole > 0 ? ((part / whole) * 100).toFixed(1) : '0.0');

  return (
    <div className="max-w-4xl mx-auto space-y-6 bg-white p-8 rounded-2xl border border-slate-200 shadow-sm print:border-0 print:shadow-none print:p-0">
      {/* Screen-only Action Bar */}
      <div className="no-print flex items-center justify-between pb-4 border-b border-slate-200">
        <Link href="/reports">
          <Button variant="outline" size="sm" className="gap-2">
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Reports</span>
          </Button>
        </Link>
        <Button size="sm" onClick={() => window.print()} className="gap-2">
          <Printer className="h-4 w-4" />
          <span>Print / Save as PDF</span>
        </Button>
      </div>

      {/* Header */}
      <div className="border-b-4 border-indigo-600 pb-4">
        <div className="text-[11px] font-bold uppercase tracking-widest text-indigo-600">
          CX Intelligence — Executive Summary Report
        </div>
        <h1 className="text-2xl font-bold text-slate-900 mt-1">{report.datasetName}</h1>
        <div className="text-xs text-slate-500 mt-1 flex flex-wrap gap-x-4 gap-y-1">
          <span>Generated: {new Date(report.generatedAt).toLocaleString()}</span>
          <span>Version: {report.analysisVersion}</span>
          <span>Scope: {describeFilterState(report.filterState)}</span>
        </div>
      </div>

      {/* Headline KPIs */}
      <section className="space-y-3">
        <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">1. Headline CX Metrics</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="border border-slate-200 rounded-xl p-3">
            <div className="text-[10px] font-semibold uppercase text-slate-500">NPS Score</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">
              {report.nps.npsScore !== null ? `${report.nps.npsScore > 0 ? '+' : ''}${report.nps.npsScore}` : 'N/A'}
            </div>
            <div className="text-[11px] text-slate-500">n = {report.nps.totalValidResponses}</div>
          </div>
          <div className="border border-slate-200 rounded-xl p-3">
            <div className="text-[10px] font-semibold uppercase text-slate-500">CSAT Satisfied</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">
              {report.csat.csatScorePct !== null ? `${report.csat.csatScorePct}%` : 'N/A'}
            </div>
            <div className="text-[11px] text-slate-500">
              {report.csat.averageScore !== null ? `Avg ${report.csat.averageScore}/5.0` : 'No CSAT data'}
            </div>
          </div>
          <div className="border border-slate-200 rounded-xl p-3">
            <div className="text-[10px] font-semibold uppercase text-slate-500">Responses</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">{report.totalFilteredRecords}</div>
            <div className="text-[11px] text-slate-500">{report.commentCount} comments</div>
          </div>
          <div className="border border-slate-200 rounded-xl p-3">
            <div className="text-[10px] font-semibold uppercase text-slate-500">Sentiment Share</div>
            <div className="text-sm font-bold text-slate-900 mt-2">
              {sa.analyzedCount > 0 ? `${pct(sa.positive, sa.analyzedCount)}% Pos / ${pct(sa.negative, sa.analyzedCount)}% Neg` : 'N/A'}
            </div>
            <div className="text-[11px] text-slate-500">{sa.analyzedCount} analyzed</div>
          </div>
        </div>
      </section>

      {/* Segments */}
      <section className="space-y-2">
        <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">2. Product & Regional Breakdown</h2>
        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10px]">
              <tr>
                <th className="py-2 px-3">Dimension</th>
                <th className="py-2 px-3">Segment</th>
                <th className="py-2 px-3">Sample (N)</th>
                <th className="py-2 px-3">NPS</th>
                <th className="py-2 px-3">CSAT %</th>
                <th className="py-2 px-3">Reliability</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {[
                ...report.productSegments.map((s) => ({ dim: 'Product', ...s })),
                ...report.regionSegments.map((s) => ({ dim: 'Region', ...s })),
              ].map((s, i) => (
                <tr key={i}>
                  <td className="py-2 px-3 text-slate-500">{s.dim}</td>
                  <td className="py-2 px-3 font-semibold text-slate-900">{s.segmentValue}</td>
                  <td className="py-2 px-3 font-mono">{s.totalResponses}</td>
                  <td className="py-2 px-3 font-semibold">{s.nps.npsScore ?? 'N/A'}</td>
                  <td className="py-2 px-3">{s.csat.csatScorePct !== null ? `${s.csat.csatScorePct}%` : 'N/A'}</td>
                  <td className="py-2 px-3">
                    {s.isReliable ? (
                      <Badge variant="success" size="sm">N &ge; 30</Badge>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] text-amber-700 font-medium">
                        <AlertTriangle className="h-3 w-3" /> Small Sample
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Themes */}
      <section className="space-y-2">
        <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">3. Key Themes</h2>
        {report.themes.length === 0 ? (
          <p className="text-xs text-slate-500">No themes discovered for this dataset.</p>
        ) : (
          <div className="space-y-2">
            {report.themes.map((t) => (
              <div key={t.name} className="border border-slate-200 rounded-lg p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">{t.name}</span>
                  <span className="text-slate-600 font-mono">
                    {t.commentCount} comments ({t.sharePct}%) | Impact: {t.impactScore !== null ? `${Math.round(t.impactScore * 100)}%` : 'N/A'}
                  </span>
                </div>
                <p className="text-slate-600 mt-1">{t.description}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Insights */}
      <section className="space-y-2">
        <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">4. Prioritized Insights & Evidence</h2>
        {report.insights.length === 0 ? (
          <p className="text-xs text-slate-500">No insights generated yet.</p>
        ) : (
          <div className="space-y-3">
            {report.insights.map((ins) => (
              <div key={ins.impactRank + ins.title} className="border-l-4 border-l-indigo-600 border border-slate-200 rounded-lg p-3.5 text-xs space-y-1">
                <div className="font-bold text-indigo-700 text-[10px] uppercase">
                  Priority #{ins.impactRank} | {ins.evidenceStrength} Evidence | {ins.category}
                </div>
                <div className="font-bold text-slate-900 text-sm">{ins.title}</div>
                <p className="text-slate-700">{ins.summary}</p>
                <p className="text-slate-600"><strong>Recommendation:</strong> {ins.recommendation}</p>
                {ins.evidenceRefs.length > 0 && (
                  <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                    <strong>Evidence:</strong> {ins.evidenceRefs.join(' | ')}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Limitations */}
      <section className="pt-4 border-t border-slate-200 text-[11px] text-slate-500 space-y-1">
        <p><strong>Methodology:</strong> All metrics are computed deterministically in TypeScript from valid response denominators. Missing or invalid values are excluded rather than converted to zero.</p>
        <p><strong>Limitations & Privacy:</strong> Theme-to-score associations indicate correlation, not causation. Detected PII is masked before AI processing and in default CSV exports.</p>
      </section>
    </div>
  );
}

export default function PrintReportPage() {
  return (
    <Suspense fallback={<div className="max-w-4xl mx-auto p-8 text-sm text-slate-500">Preparing report...</div>}>
      <PrintReportContent />
    </Suspense>
  );
}
