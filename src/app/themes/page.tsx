'use client';

import React, { useEffect, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { Tag, Sparkles, ChevronDown, ChevronUp, Quote } from 'lucide-react';

export default function ThemesPage() {
  const [datasets, setDatasets] = useState<any[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [discovering, setDiscovering] = useState(false);
  const [themes, setThemes] = useState<any[]>([]);
  const [expandedThemeId, setExpandedThemeId] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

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

  const loadThemes = () => {
    if (!selectedDatasetId) return;
    setLoading(true);
    fetch(`/api/datasets/${selectedDatasetId}/themes`)
      .then((res) => res.json())
      .then((res) => {
        if (res.success && res.data) {
          setThemes(res.data);
        }
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setStatusNotice(null);
    setExpandedThemeId(null);
    loadThemes();
  }, [selectedDatasetId]);

  const handleDiscoverThemes = async () => {
    if (!selectedDatasetId) return;
    setDiscovering(true);
    setStatusNotice(null);
    try {
      const res = await fetch(`/api/datasets/${selectedDatasetId}/themes/discover`, {
        method: 'POST',
      });
      const data = await res.json();
      if (data.success) {
        setStatusNotice(
          `Discovered ${data.data.discoveredThemesCount} themes from ${data.data.analyzedComments} comments using ${data.data.usedLlm ? `LLM (${data.data.modelName})` : 'deterministic taxonomy fallback'}.`
        );
        loadThemes();
      } else {
        alert(data.error?.message || 'Theme discovery failed');
      }
    } catch {
      alert('Error communicating with theme engine');
    } finally {
      setDiscovering(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Theme Analysis & Customer Pain Points</h1>
          <p className="text-xs text-slate-500 mt-1">
            Semantic clustering of customer feedback into actionable problem categories with drill-down evidence.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {datasets.length > 0 && (
            <select
              aria-label="Select dataset for themes"
              value={selectedDatasetId}
              onChange={(e) => setSelectedDatasetId(e.target.value)}
              className="text-xs font-semibold bg-white border border-slate-300 rounded-lg p-2 text-slate-800 shadow-sm"
            >
              {datasets.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.totalRows} rows)
                </option>
              ))}
            </select>
          )}
          <Button
            size="sm"
            isLoading={discovering}
            onClick={handleDiscoverThemes}
            className="gap-2 bg-indigo-600 hover:bg-indigo-700"
          >
            <Sparkles className="h-4 w-4" />
            <span>Discover Themes</span>
          </Button>
        </div>
      </div>

      {statusNotice && <Alert variant="success">{statusNotice}</Alert>}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {themes.map((theme) => {
          const split = theme.sentimentSplit || { analyzed: 0, positive: 0, neutral: 0, negative: 0 };
          const posPct = split.analyzed > 0 ? Math.round((split.positive / split.analyzed) * 100) : 0;
          const neuPct = split.analyzed > 0 ? Math.round((split.neutral / split.analyzed) * 100) : 0;
          const negPct = split.analyzed > 0 ? Math.round((split.negative / split.analyzed) * 100) : 0;
          const isExpanded = expandedThemeId === theme.id;

          return (
            <Card key={theme.id} className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Tag className="h-4 w-4 text-indigo-600" />
                    <h3 className="text-base font-bold text-slate-900">{theme.name}</h3>
                  </div>
                  <p className="text-xs text-slate-600 mt-2 leading-relaxed">{theme.description}</p>
                </div>
                <Badge variant="purple" size="md">
                  {theme.commentCount} comments
                </Badge>
              </div>

              {/* Sentiment Split Bar */}
              {split.analyzed > 0 && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] text-slate-500">
                    <span>Sentiment split ({split.analyzed} classified)</span>
                    <span className="font-mono">
                      {posPct}% Pos · {neuPct}% Neu · {negPct}% Neg
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full overflow-hidden bg-slate-100 flex">
                    {posPct > 0 && <div className="bg-emerald-500 h-full" style={{ width: `${posPct}%` }} />}
                    {neuPct > 0 && <div className="bg-amber-400 h-full" style={{ width: `${neuPct}%` }} />}
                    {negPct > 0 && <div className="bg-rose-500 h-full" style={{ width: `${negPct}%` }} />}
                  </div>
                </div>
              )}

              {/* Metrics Row */}
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                  <span className="text-[10px] text-slate-500 block uppercase">Detractor Link</span>
                  <span className="font-bold text-rose-600 font-mono">
                    {theme.impactScore !== null ? `${(theme.impactScore * 100).toFixed(0)}%` : 'N/A'}
                  </span>
                </div>
                <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                  <span className="text-[10px] text-slate-500 block uppercase">Theme NPS</span>
                  <span className="font-bold text-slate-900 font-mono">
                    {theme.npsScore !== null && theme.npsScore !== undefined ? theme.npsScore : 'N/A'}
                  </span>
                </div>
                <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                  <span className="text-[10px] text-slate-500 block uppercase">Avg CSAT</span>
                  <span className="font-bold text-slate-900 font-mono">
                    {theme.avgCsat !== null && theme.avgCsat !== undefined ? `${theme.avgCsat}/5` : 'N/A'}
                  </span>
                </div>
              </div>

              {/* Drill-down Comments */}
              {theme.sampleComments && theme.sampleComments.length > 0 && (
                <div className="pt-2 border-t border-slate-100">
                  <button
                    onClick={() => setExpandedThemeId(isExpanded ? null : theme.id)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                  >
                    {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    <span>
                      {isExpanded ? 'Hide' : 'Inspect'} Supporting Comments ({theme.sampleComments.length})
                    </span>
                  </button>

                  {isExpanded && (
                    <div className="mt-3 space-y-2">
                      {theme.sampleComments.map((c: any) => (
                        <div key={c.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/70 text-xs space-y-1">
                          <div className="flex items-start gap-2 text-slate-700">
                            <Quote className="h-3.5 w-3.5 text-indigo-500 shrink-0 mt-0.5" />
                            <span>&ldquo;{c.commentText}&rdquo;</span>
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono pl-5">
                            {c.sourceId || c.id.slice(0, 8)} · NPS: {c.npsScore ?? '—'} · CSAT: {c.csatScore ?? '—'}
                            {c.sentiment ? ` · ${c.sentiment}` : ''}
                            {c.product ? ` · ${c.product}` : ''}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </Card>
          );
        })}

        {!loading && themes.length === 0 && (
          <div className="col-span-2">
            <Card className="p-12 text-center text-slate-500 space-y-3">
              <Tag className="h-8 w-8 text-slate-300 mx-auto" />
              <h4 className="font-semibold text-slate-800">No Themes Discovered Yet</h4>
              <p className="text-xs max-w-sm mx-auto">
                Click &ldquo;Discover Themes&rdquo; to cluster feedback comments into recurring topics for this dataset.
              </p>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
