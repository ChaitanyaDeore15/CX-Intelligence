'use client';

import React, { useEffect, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { Modal } from '@/components/ui/Modal';
import { Sparkles, Quote, AlertTriangle, FileText, ChevronRight } from 'lucide-react';

interface EvidenceRecord {
  id: string;
  sourceId: string;
  rowNumber: number;
  npsScore: number | null;
  csatScore: number | null;
  responseDate: string | null;
  product: string | null;
  region: string | null;
  customerType: string | null;
  sentiment: string | null;
  commentText: string;
  isCited: boolean;
}

export default function InsightsPage() {
  const [datasets, setDatasets] = useState<any[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [insights, setInsights] = useState<any[]>([]);
  const [brief, setBrief] = useState<any>(null);
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [strengthFilter, setStrengthFilter] = useState('ALL');
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Paginated evidence modal state
  const [evidenceModalOpen, setEvidenceModalOpen] = useState(false);
  const [evidenceQuery, setEvidenceQuery] = useState<{ insightId?: string; theme?: string; title: string } | null>(null);
  const [evidenceRecords, setEvidenceRecords] = useState<EvidenceRecord[]>([]);
  const [evidenceTotal, setEvidenceTotal] = useState(0);
  const [evidenceHasMore, setEvidenceHasMore] = useState(false);
  const [evidenceLoading, setEvidenceLoading] = useState(false);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);

  const fetchEvidencePage = async (
    query: { insightId?: string; theme?: string },
    offset: number,
    append: boolean
  ) => {
    if (!selectedDatasetId) return;
    setEvidenceLoading(true);
    setEvidenceError(null);
    try {
      const params = new URLSearchParams({ offset: String(offset), limit: '10' });
      if (query.insightId) params.set('insightId', query.insightId);
      if (query.theme) params.set('theme', query.theme);

      const res = await fetch(`/api/datasets/${selectedDatasetId}/evidence?${params.toString()}`);
      const data = await res.json();
      if (data.success && data.data) {
        setEvidenceRecords((prev) => (append ? [...prev, ...data.data.records] : data.data.records));
        setEvidenceTotal(data.data.totalMatching);
        setEvidenceHasMore(data.data.hasMore);
      } else {
        setEvidenceError(data.error?.message || 'Unable to load supporting records.');
      }
    } catch {
      setEvidenceError('Network error loading supporting records.');
    } finally {
      setEvidenceLoading(false);
    }
  };

  const openEvidenceModal = (query: { insightId?: string; theme?: string; title: string }) => {
    setEvidenceQuery(query);
    setEvidenceRecords([]);
    setEvidenceTotal(0);
    setEvidenceHasMore(false);
    setEvidenceModalOpen(true);
    fetchEvidencePage(query, 0, false);
  };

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

  const loadInsights = () => {
    if (!selectedDatasetId) return;
    setLoading(true);
    Promise.all([
      fetch(`/api/datasets/${selectedDatasetId}/insights`).then((r) => r.json()),
      fetch(`/api/datasets/${selectedDatasetId}/executive-summary`).then((r) => r.json()),
    ])
      .then(([insRes, briefRes]) => {
        if (insRes.success && insRes.data) setInsights(insRes.data);
        if (briefRes.success && briefRes.data) setBrief(briefRes.data);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setStatusNotice(null);
    loadInsights();
  }, [selectedDatasetId]);

  const handleGenerateInsights = async () => {
    if (!selectedDatasetId) return;
    setGenerating(true);
    setStatusNotice(null);
    try {
      const res = await fetch(`/api/datasets/${selectedDatasetId}/insights`, {
        method: 'POST',
      });
      const data = await res.json();
      if (data.success) {
        setStatusNotice(
          `Generated ${data.data.insightsCount} evidence-verified recommendations using ${data.data.usedLlm ? `Groq/LLM (${data.data.modelName})` : 'deterministic executive engine'}.`
        );
        loadInsights();
      } else {
        alert(data.error?.message || 'Insight generation failed');
      }
    } catch {
      alert('Error communicating with insight engine');
    } finally {
      setGenerating(false);
    }
  };

  const filteredInsights = insights.filter((ins) => {
    const matchCat = categoryFilter === 'ALL' || ins.category === categoryFilter;
    const matchStr = strengthFilter === 'ALL' || ins.evidenceStrength === strengthFilter;
    return matchCat && matchStr;
  });

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Executive Summary & AI Insights</h1>
          <p className="text-xs text-slate-500 mt-1">
            Top 3 dissatisfaction drivers, worst-performing segment/region, and evidence-backed business recommendations.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {datasets.length > 0 && (
            <select
              aria-label="Select dataset for insights"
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
          <Button
            size="sm"
            isLoading={generating}
            onClick={handleGenerateInsights}
            className="gap-2 bg-indigo-600 hover:bg-indigo-700 shadow-sm"
          >
            <Sparkles className="h-4 w-4" />
            <span>Generate Fresh Insights</span>
          </Button>
        </div>
      </div>

      {statusNotice && <Alert variant="success">{statusNotice}</Alert>}

      {/* Deterministic Executive Summary Panel */}
      {brief && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 p-6 text-white shadow-md">
            <div className="flex items-center gap-2 text-indigo-300 text-xs font-bold uppercase tracking-wider">
              <FileText className="h-4 w-4" />
              <span>Executive Summary</span>
            </div>
            <p className="text-sm text-slate-100 mt-2.5 leading-relaxed">{brief.executiveSummary}</p>
            {brief.worstSegment && (
              <div className="mt-4 inline-flex items-center gap-2 bg-rose-500/20 border border-rose-400/50 text-rose-100 px-3 py-1.5 rounded-lg text-xs">
                <AlertTriangle className="h-3.5 w-3.5 text-rose-300 shrink-0" />
                <span>
                  Greatest Dissatisfaction: <strong>{brief.worstSegment.dimension}: {brief.worstSegment.segmentValue}</strong> (NPS{' '}
                  {brief.worstSegment.npsScore ?? 'N/A'}, CSAT {brief.worstSegment.csatScorePct ?? 'N/A'}%, n={brief.worstSegment.totalResponses})
                </span>
              </div>
            )}
          </div>

          {/* Top 3 Drivers of Customer Dissatisfaction */}
          {brief.topDissatisfactionDrivers && brief.topDissatisfactionDrivers.length > 0 && (
            <div>
              <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3">
                Top 3 Drivers of Customer Dissatisfaction (Open-Text Feedback)
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {brief.topDissatisfactionDrivers.map((d: any) => (
                  <Card key={d.name} className="p-5 border-t-4 border-t-rose-500 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold font-mono text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                        DRIVER #{d.rank}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">{d.detractorSharePct}% of detractors</span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900">{d.name}</h3>
                    <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono">
                      <div className="bg-slate-50 p-2 rounded">
                        <span className="block text-[9px] text-slate-400">DETRACT.</span>
                        <strong className="text-rose-600">{d.detractorCount}</strong>
                      </div>
                      <div className="bg-slate-50 p-2 rounded">
                        <span className="block text-[9px] text-slate-400">NPS</span>
                        <strong>{d.npsScore ?? 'N/A'}</strong>
                      </div>
                      <div className="bg-slate-50 p-2 rounded">
                        <span className="block text-[9px] text-slate-400">AVG CSAT</span>
                        <strong>{d.avgCsat ?? 'N/A'}</strong>
                      </div>
                    </div>
                    {d.representativeQuotes?.[0] && (
                      <p className="text-[11px] text-slate-600 italic border-l-2 border-slate-200 pl-2">
                        &ldquo;{d.representativeQuotes[0].excerpt}&rdquo;
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() => openEvidenceModal({ theme: d.name, title: `Driver #${d.rank}: ${d.name}` })}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 pt-1"
                    >
                      <span>View More Records ({d.detractorCount})</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </Card>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {insights.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2">
          <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
            Evidence-Backed Business Recommendations
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700"
            >
              <option value="ALL">All Categories</option>
              <option value="PRODUCT_GAP">Product Gap</option>
              <option value="SERVICE_ISSUE">Service Issue</option>
              <option value="CHURN_RISK">Churn Risk</option>
              <option value="POSITIVE_HIGHLIGHT">Positive Highlight</option>
            </select>
            <select
              aria-label="Filter by evidence strength"
              value={strengthFilter}
              onChange={(e) => setStrengthFilter(e.target.value)}
              className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700"
            >
              <option value="ALL">All Evidence Strengths</option>
              <option value="STRONG">Strong</option>
              <option value="MODERATE">Moderate</option>
              <option value="PRELIMINARY">Preliminary</option>
            </select>
          </div>
        </div>
      )}

      <div className="space-y-4">
        {filteredInsights.map((insight) => (
          <Card key={insight.id} className="p-6 border-l-4 border-l-indigo-600">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                PRIORITY #{insight.impactRank}
              </span>
              <Badge variant={insight.evidenceStrength === 'STRONG' ? 'success' : 'info'}>
                Evidence: {insight.evidenceStrength}
              </Badge>
              <span className="text-xs text-slate-400 font-medium">Category: {insight.category}</span>
            </div>

            <h3 className="text-base font-bold text-slate-900 mt-3">{insight.title}</h3>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">{insight.summary}</p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4 pt-4 border-t border-slate-100 text-xs">
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100 space-y-1">
                <span className="font-semibold text-slate-700 block">Recommended Investigation:</span>
                <p className="text-slate-600">{insight.recommendation}</p>
              </div>
              <div className="bg-indigo-50/60 p-3.5 rounded-xl border border-indigo-100 space-y-1">
                <span className="font-semibold text-indigo-900 block">Suggested Business Action:</span>
                <p className="text-indigo-800">{insight.suggestedAction}</p>
              </div>
            </div>

            {insight.limitations && (
              <div className="mt-3 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                <strong>Limitation:</strong> {insight.limitations}
              </div>
            )}

            <div className="mt-4 pt-4 border-t border-slate-100">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Linked Supporting Customer Feedback (Evidence)
                </span>
                <button
                  type="button"
                  onClick={() => openEvidenceModal({ insightId: insight.id, title: insight.title })}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                >
                  <span>View More Records</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
              {insight.evidences && insight.evidences.length > 0 ? (
                <div className="space-y-2">
                  {insight.evidences.map((ev: any) => (
                    <div
                      key={ev.id}
                      className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/60 text-xs flex items-start gap-2 text-slate-700"
                    >
                      <Quote className="h-3.5 w-3.5 text-indigo-500 shrink-0 mt-0.5" />
                      <div>
                        <span>&ldquo;{ev.excerpt}&rdquo;</span>
                        {ev.response && (
                          <span className="text-[11px] text-slate-400 block mt-0.5 font-mono">
                            Respondent: {ev.response.sourceId || ev.response.id.slice(0, 8)} | NPS: {ev.response.npsScore ?? '—'} | CSAT: {ev.response.csatScore ?? '—'}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  No quotes pinned yet — click &ldquo;View More Records&rdquo; to inspect matching underlying responses.
                </p>
              )}
            </div>
          </Card>
        ))}

        {!loading && filteredInsights.length === 0 && (
          <Card className="p-12 text-center text-slate-500 space-y-3">
            <Sparkles className="h-8 w-8 text-slate-300 mx-auto" />
            <h4 className="font-semibold text-slate-800">
              {insights.length === 0 ? 'No Persisted Recommendations Yet' : 'No Insights Match Active Filters'}
            </h4>
            <p className="text-xs max-w-sm mx-auto">
              {insights.length === 0
                ? 'Click “Generate Fresh Insights” to persist 3 evidence-backed recommendations for this dataset.'
                : 'Try resetting the category or evidence strength filter.'}
            </p>
          </Card>
        )}
      </div>

      {/* Supporting Evidence Records Modal */}
      <Modal
        isOpen={evidenceModalOpen}
        onClose={() => setEvidenceModalOpen(false)}
        title={evidenceQuery?.title || 'Supporting Survey Records'}
        description={`Showing ${evidenceRecords.length} of ${evidenceTotal} matching PII-masked records`}
        maxWidth="2xl"
        footer={
          <div className="flex items-center justify-between w-full">
            <span className="text-[11px] text-slate-500">
              {evidenceRecords.length} / {evidenceTotal} loaded
            </span>
            <div className="flex items-center gap-2">
              {evidenceHasMore && evidenceQuery && (
                <Button
                  variant="outline"
                  size="sm"
                  isLoading={evidenceLoading}
                  onClick={() => fetchEvidencePage(evidenceQuery, evidenceRecords.length, true)}
                >
                  Load More Records
                </Button>
              )}
              <Button variant="primary" size="sm" onClick={() => setEvidenceModalOpen(false)}>
                Close
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-2.5">
          {evidenceError && <Alert variant="error">{evidenceError}</Alert>}

          {evidenceRecords.map((rec) => (
            <div key={rec.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-slate-900">{rec.sourceId}</span>
                  {rec.isCited && <Badge variant="purple" size="sm">Cited</Badge>}
                  {rec.sentiment && (
                    <Badge
                      variant={rec.sentiment === 'POSITIVE' ? 'success' : rec.sentiment === 'NEGATIVE' ? 'error' : 'warning'}
                      size="sm"
                    >
                      {rec.sentiment}
                    </Badge>
                  )}
                </div>
                <span className="font-mono text-[11px] text-slate-500">
                  NPS: <strong className="text-slate-900">{rec.npsScore ?? '—'}</strong> · CSAT:{' '}
                  <strong className="text-slate-900">{rec.csatScore ?? '—'}</strong>
                  {rec.responseDate ? ` · ${rec.responseDate}` : ''}
                </span>
              </div>
              <p className="text-slate-700 leading-relaxed">
                {rec.commentText ? `“${rec.commentText}”` : <span className="italic text-slate-400">No comment provided.</span>}
              </p>
              <div className="text-[10px] text-slate-400 font-mono">
                {[rec.product, rec.region, rec.customerType].filter(Boolean).join(' · ') || 'Unspecified segment'}
              </div>
            </div>
          ))}

          {evidenceLoading && evidenceRecords.length === 0 && (
            <p className="text-xs text-slate-500 text-center py-6">Loading matching records...</p>
          )}

          {!evidenceLoading && !evidenceError && evidenceRecords.length === 0 && (
            <p className="text-xs text-slate-500 text-center py-6">
              No additional matching records found for this scope.
            </p>
          )}
        </div>
      </Modal>
    </div>
  );
}
