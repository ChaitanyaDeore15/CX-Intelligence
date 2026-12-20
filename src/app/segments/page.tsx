'use client';

import React, { useEffect, useState } from 'react';
import { Card, CardHeader } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export default function SegmentsPage() {
  const [datasets, setDatasets] = useState<any[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [segmentsData, setSegmentsData] = useState<{
    byProduct: any[];
    byRegion: any[];
    byCustomerType: any[];
  } | null>(null);
  const [worstSegment, setWorstSegment] = useState<any>(null);
  const [worstRegion, setWorstRegion] = useState<any>(null);

  useEffect(() => {
    fetch('/api/datasets')
      .then((res) => res.json())
      .then((d) => {
        if (d.success && d.data.length > 0) {
          setDatasets(d.data);
          setSelectedDatasetId(d.data[0].id);
        } else {
          setLoading(false);
        }
      });
  }, []);

  const loadSegments = () => {
    if (!selectedDatasetId) return;
    setLoading(true);
    fetch(`/api/datasets/${selectedDatasetId}/analytics`)
      .then((res) => res.json())
      .then((res) => {
        if (res.success && res.data) {
          setSegmentsData(res.data.segments || null);
          setWorstSegment(res.data.worstSegment || null);
          setWorstRegion(res.data.worstRegion || null);
        }
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadSegments();
  }, [selectedDatasetId]);

  const renderTable = (title: string, subtitle: string, label: string, rows: any[] | undefined) => (
    <Card>
      <CardHeader title={title} subtitle={subtitle} />
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider">
            <tr>
              <th className="py-3 px-5">{label}</th>
              <th className="py-3 px-5">Sample Size (N)</th>
              <th className="py-3 px-5">NPS Score</th>
              <th className="py-3 px-5">Detractors</th>
              <th className="py-3 px-5">CSAT Satisfied %</th>
              <th className="py-3 px-5">Average CSAT</th>
              <th className="py-3 px-5">Reliability</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {[...(rows || [])]
              .sort((a, b) => (a.nps.npsScore ?? 999) - (b.nps.npsScore ?? 999))
              .map((item: any) => (
                <tr key={item.segmentValue} className="hover:bg-slate-50/80">
                  <td className="py-3.5 px-5 font-semibold text-slate-900">{item.segmentValue}</td>
                  <td className="py-3.5 px-5 text-slate-600 font-mono">{item.totalResponses}</td>
                  <td className="py-3.5 px-5 font-bold">
                    <span className={item.nps.npsScore !== null && item.nps.npsScore >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                      {item.nps.npsScore !== null ? `${item.nps.npsScore > 0 ? '+' : ''}${item.nps.npsScore}` : 'N/A'}
                    </span>
                  </td>
                  <td className="py-3.5 px-5 text-slate-600 font-mono">
                    {item.nps.detractors} ({item.nps.detractorPct}%)
                  </td>
                  <td className="py-3.5 px-5 font-medium text-slate-900">
                    {item.csat.csatScorePct !== null ? `${item.csat.csatScorePct}%` : 'N/A'}
                  </td>
                  <td className="py-3.5 px-5 text-slate-700">
                    {item.csat.averageScore !== null ? `${item.csat.averageScore} / 5.0` : 'N/A'}
                  </td>
                  <td className="py-3.5 px-5">
                    {item.isReliable ? (
                      <Badge variant="success" size="sm">Sufficient Sample (N ≥ 30)</Badge>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                        <AlertTriangle className="h-3 w-3" />
                        Small Sample (N &lt; 30)
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            {(!rows || rows.length === 0) && (
              <tr>
                <td colSpan={7} className="py-6 text-center text-slate-400">
                  No breakdown data found for the selected dataset.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Segment Analysis & Comparison</h1>
          <p className="text-xs text-slate-500 mt-1">
            Compare CX scores across Product, Region, and Customer Tier (sorted lowest NPS first to surface dissatisfaction).
          </p>
        </div>

        <div className="flex items-center gap-3">
          {datasets.length > 0 && (
            <select
              aria-label="Select dataset for segments"
              value={selectedDatasetId}
              onChange={(e) => setSelectedDatasetId(e.target.value)}
              className="text-xs font-semibold bg-white border border-slate-300 rounded-lg p-2 text-slate-800 shadow-sm"
            >
              {datasets.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.validRows} rows)
                </option>
              ))}
            </select>
          )}
          <Button variant="outline" size="sm" onClick={loadSegments} className="gap-1.5">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {/* Greatest Dissatisfaction Highlights */}
      {(worstSegment || worstRegion) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {worstSegment && (
            <div className="rounded-xl border border-rose-200 border-l-4 border-l-rose-500 bg-rose-50 p-5 shadow-sm">
              <div className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
                Greatest Overall Dissatisfaction
              </div>
              <div className="text-lg font-bold text-slate-900 mt-1">
                {worstSegment.dimension}: {worstSegment.segmentValue}
              </div>
              <div className="text-xs text-slate-700 mt-1">
                NPS <strong className="text-rose-700">{worstSegment.npsScore ?? 'N/A'}</strong>
                {worstSegment.npsGapVsBaseline !== null && <> ({worstSegment.npsGapVsBaseline} pts vs baseline)</>} · CSAT{' '}
                <strong>{worstSegment.csatScorePct ?? 'N/A'}%</strong> · {worstSegment.detractorCount} detractors (n={worstSegment.totalResponses})
              </div>
            </div>
          )}
          {worstRegion && (
            <div className="rounded-xl border border-amber-200 border-l-4 border-l-amber-500 bg-amber-50 p-5 shadow-sm">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                Most Dissatisfied Region
              </div>
              <div className="text-lg font-bold text-slate-900 mt-1">{worstRegion.segmentValue}</div>
              <div className="text-xs text-slate-700 mt-1">
                NPS <strong className="text-amber-800">{worstRegion.npsScore ?? 'N/A'}</strong>
                {worstRegion.npsGapVsBaseline !== null && <> ({worstRegion.npsGapVsBaseline} pts vs baseline)</>} · CSAT{' '}
                <strong>{worstRegion.csatScorePct ?? 'N/A'}%</strong> · {worstRegion.detractorCount} detractors (n={worstRegion.totalResponses})
              </div>
            </div>
          )}
        </div>
      )}

      {renderTable('Product CX Performance', 'NPS, CSAT, and detractor share by product family', 'Product', segmentsData?.byProduct)}
      {renderTable('Regional CX Performance', 'NPS, CSAT, and detractor share by geographic market', 'Region', segmentsData?.byRegion)}
      {renderTable('Customer Tier CX Performance', 'NPS, CSAT, and detractor share by customer segment', 'Customer Tier', segmentsData?.byCustomerType)}
    </div>
  );
}
