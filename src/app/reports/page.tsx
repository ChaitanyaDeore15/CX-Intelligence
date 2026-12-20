'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Card, CardHeader, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Alert } from '@/components/ui/Alert';
import {
  FileText,
  Download,
  Printer,
  ShieldCheck,
  Filter,
  Clock,
  RefreshCw,
  CheckCircle2,
} from 'lucide-react';

interface DatasetSummary {
  id: string;
  name: string;
  fileName: string;
  totalRows: number;
  validRows: number;
  status: string;
}

interface ReportRecord {
  id: string;
  title: string;
  reportType: string;
  filterState: string | null;
  createdAt: string;
}

export default function ReportsPage() {
  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState('');
  const [loadingDatasets, setLoadingDatasets] = useState(true);

  const [availableFilters, setAvailableFilters] = useState<{
    products: string[];
    regions: string[];
    customerTypes: string[];
  }>({ products: [], regions: [], customerTypes: [] });

  const [productFilter, setProductFilter] = useState('ALL');
  const [regionFilter, setRegionFilter] = useState('ALL');
  const [customerTypeFilter, setCustomerTypeFilter] = useState('ALL');
  const [csvTable, setCsvTable] = useState<'responses' | 'segments' | 'themes' | 'insights'>('responses');
  const [maskPii, setMaskPii] = useState(true);

  const [history, setHistory] = useState<ReportRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    fetch('/api/datasets')
      .then((res) => res.json())
      .then((res) => {
        if (res.success && Array.isArray(res.data) && res.data.length > 0) {
          setDatasets(res.data);
          setSelectedDatasetId(res.data[0].id);
        }
      })
      .finally(() => setLoadingDatasets(false));
  }, []);

  const loadDatasetContext = (datasetId: string) => {
    if (!datasetId) return;
    setLoadingHistory(true);
    Promise.all([
      fetch(`/api/datasets/${datasetId}/analytics`).then((r) => r.json()),
      fetch(`/api/datasets/${datasetId}/reports`).then((r) => r.json()),
    ])
      .then(([analyticsRes, reportsRes]) => {
        if (analyticsRes.success && analyticsRes.data?.availableFilters) {
          setAvailableFilters(analyticsRes.data.availableFilters);
        }
        if (reportsRes.success && Array.isArray(reportsRes.data)) {
          setHistory(reportsRes.data);
        }
      })
      .finally(() => setLoadingHistory(false));
  };

  useEffect(() => {
    setProductFilter('ALL');
    setRegionFilter('ALL');
    setCustomerTypeFilter('ALL');
    setNotice(null);
    loadDatasetContext(selectedDatasetId);
  }, [selectedDatasetId]);

  const buildFilterParams = () => {
    const params = new URLSearchParams();
    if (productFilter !== 'ALL') params.set('product', productFilter);
    if (regionFilter !== 'ALL') params.set('region', regionFilter);
    if (customerTypeFilter !== 'ALL') params.set('customerType', customerTypeFilter);
    return params;
  };

  const triggerDownload = async (url: string, fallbackName: string) => {
    const res = await fetch(url);
    if (!res.ok) {
      let msg = 'Export failed.';
      try {
        const err = await res.json();
        msg = err.error?.message || msg;
      } catch {}
      throw new Error(msg);
    }
    const blob = await res.blob();
    const disposition = res.headers.get('Content-Disposition') || '';
    const match = disposition.match(/filename="([^"]+)"/);
    const filename = match ? match[1] : fallbackName;

    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);
  };

  const handleExportPdf = async () => {
    if (!selectedDatasetId) return;
    setExportingPdf(true);
    setNotice(null);
    try {
      const params = buildFilterParams();
      const query = params.toString();
      await triggerDownload(
        `/api/datasets/${selectedDatasetId}/export/pdf${query ? `?${query}` : ''}`,
        'cx_executive_report.pdf'
      );
      setNotice({ type: 'success', message: 'Executive PDF report generated and downloaded successfully.' });
      loadDatasetContext(selectedDatasetId);
    } catch (e) {
      setNotice({ type: 'error', message: e instanceof Error ? e.message : 'PDF export failed.' });
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportCsv = async () => {
    if (!selectedDatasetId) return;
    setExportingCsv(true);
    setNotice(null);
    try {
      const params = buildFilterParams();
      params.set('table', csvTable);
      params.set('maskPii', String(maskPii));
      await triggerDownload(
        `/api/datasets/${selectedDatasetId}/export/csv?${params.toString()}`,
        `cx_export_${csvTable}.csv`
      );
      setNotice({
        type: 'success',
        message: `Spreadsheet-safe CSV export (${csvTable}) downloaded with formula injection protection.`,
      });
      loadDatasetContext(selectedDatasetId);
    } catch (e) {
      setNotice({ type: 'error', message: e instanceof Error ? e.message : 'CSV export failed.' });
    } finally {
      setExportingCsv(false);
    }
  };

  const printHref = selectedDatasetId
    ? `/reports/print?datasetId=${encodeURIComponent(selectedDatasetId)}&${buildFilterParams().toString()}`
    : '#';

  const formatFilterSummary = (raw: string | null) => {
    if (!raw) return 'All Records';
    try {
      const obj = JSON.parse(raw) as Record<string, string>;
      const entries = Object.entries(obj);
      if (entries.length === 0) return 'All Records';
      return entries.map(([k, v]) => `${k}: ${v}`).join(', ');
    } catch {
      return 'All Records';
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Reports & Data Exports</h1>
          <p className="text-xs text-slate-500 mt-1">
            Generate formatted executive PDF reports, print-friendly views, and formula-injection-safe CSV exports.
          </p>
        </div>

        {datasets.length > 0 && (
          <select
            aria-label="Select dataset for export"
            value={selectedDatasetId}
            onChange={(e) => setSelectedDatasetId(e.target.value)}
            className="text-xs font-semibold bg-white border border-slate-300 rounded-lg p-2.5 text-slate-800 shadow-sm"
          >
            {datasets.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.validRows} valid rows)
              </option>
            ))}
          </select>
        )}
      </div>

      {notice && (
        <Alert variant={notice.type === 'success' ? 'success' : 'error'}>
          <div className="flex items-center gap-2">
            {notice.type === 'success' && <CheckCircle2 className="h-4 w-4" />}
            <span>{notice.message}</span>
          </div>
        </Alert>
      )}

      {!loadingDatasets && datasets.length === 0 && (
        <Alert variant="info" title="No datasets available yet">
          Upload a survey CSV file first on the <Link href="/upload" className="font-semibold underline">Upload Survey</Link> page to generate reports.
        </Alert>
      )}

      {/* Filter scope */}
      {datasets.length > 0 && (
        <Card className="p-4">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-slate-700">
              <Filter className="h-3.5 w-3.5 text-indigo-600" />
              <span>Report Filter Scope:</span>
            </div>

            <select
              aria-label="Filter product"
              value={productFilter}
              onChange={(e) => setProductFilter(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700"
            >
              <option value="ALL">All Products</option>
              {availableFilters.products.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>

            <select
              aria-label="Filter region"
              value={regionFilter}
              onChange={(e) => setRegionFilter(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700"
            >
              <option value="ALL">All Regions</option>
              {availableFilters.regions.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>

            <select
              aria-label="Filter customer tier"
              value={customerTypeFilter}
              onChange={(e) => setCustomerTypeFilter(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700"
            >
              <option value="ALL">All Customer Tiers</option>
              {availableFilters.customerTypes.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>

            {(productFilter !== 'ALL' || regionFilter !== 'ALL' || customerTypeFilter !== 'ALL') && (
              <button
                onClick={() => {
                  setProductFilter('ALL');
                  setRegionFilter('ALL');
                  setCustomerTypeFilter('ALL');
                }}
                className="text-indigo-600 font-semibold hover:underline"
              >
                Reset
              </button>
            )}
          </div>
        </Card>
      )}

      {/* Export Action Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card className="p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-xl">
                <FileText className="h-6 w-6" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-sm">Executive CX Summary (PDF)</h3>
                <p className="text-xs text-slate-500">Publication-ready A4 PDF for leadership review</p>
              </div>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Includes deterministic headline NPS & CSAT KPIs, score distributions, sentiment shares,
              weekly trends, segment comparisons with N &lt; 30 warnings, top themes, prioritized insights,
              evidence references, and methodology limitations.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 pt-2">
            <Button
              size="sm"
              className="gap-2"
              disabled={!selectedDatasetId}
              isLoading={exportingPdf}
              onClick={handleExportPdf}
            >
              <Download className="h-4 w-4" />
              <span>Generate Executive PDF</span>
            </Button>
            {selectedDatasetId && (
              <Link href={printHref}>
                <Button variant="outline" size="sm" className="gap-2">
                  <Printer className="h-4 w-4" />
                  <span>Print-Friendly View</span>
                </Button>
              </Link>
            )}
          </div>
        </Card>

        <Card className="p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-xl">
                <Download className="h-6 w-6" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-sm">Spreadsheet Data Export (CSV)</h3>
                <p className="text-xs text-slate-500">Protected against formula injection (CWE-1236)</p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-600 uppercase">Table to Export</label>
                <select
                  aria-label="CSV table selection"
                  value={csvTable}
                  onChange={(e) => setCsvTable(e.target.value as typeof csvTable)}
                  className="w-full text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-slate-800"
                >
                  <option value="responses">Survey Responses (with sentiment & themes)</option>
                  <option value="segments">Segment Comparison Matrix (Product, Region, Tier)</option>
                  <option value="themes">Discovered Themes & Impact Scores</option>
                  <option value="insights">Ranked AI Insights & Evidence Citations</option>
                </select>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={maskPii}
                  onChange={(e) => setMaskPii(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                <span>Redact detected PII in comment exports (recommended)</span>
              </label>
            </div>
          </div>

          <div className="pt-2">
            <Button
              variant="outline"
              size="sm"
              className="gap-2"
              disabled={!selectedDatasetId}
              isLoading={exportingCsv}
              onClick={handleExportCsv}
            >
              <Download className="h-4 w-4" />
              <span>Export {csvTable.charAt(0).toUpperCase() + csvTable.slice(1)} (CSV)</span>
            </Button>
          </div>
        </Card>
      </div>

      {/* Private Export Note */}
      <div className="flex items-start gap-2.5 text-[11px] text-slate-500 bg-slate-100/70 border border-slate-200 rounded-xl p-3.5">
        <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
        <span>
          Exports are served with <code>Cache-Control: no-store, private</code> and never exposed on guessable public
          storage URLs. Every export is logged in the dataset report history and system audit log.
        </span>
      </div>

      {/* Report History Table */}
      <Card>
        <CardHeader
          title="Dataset Report History"
          subtitle="Audit trail of generated executive PDFs and CSV data exports"
          action={
            <Button
              variant="ghost"
              size="sm"
              disabled={!selectedDatasetId}
              onClick={() => loadDatasetContext(selectedDatasetId)}
              className="gap-1.5"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingHistory ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </Button>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider">
              <tr>
                <th className="py-3 px-5">Report Title</th>
                <th className="py-3 px-5">Format</th>
                <th className="py-3 px-5">Filter Scope</th>
                <th className="py-3 px-5">Generated At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/80">
                  <td className="py-3 px-5 font-medium text-slate-900">{r.title}</td>
                  <td className="py-3 px-5">
                    <Badge variant={r.reportType === 'EXECUTIVE_PDF' ? 'purple' : 'success'} size="sm">
                      {r.reportType === 'EXECUTIVE_PDF' ? 'PDF' : 'CSV'}
                    </Badge>
                  </td>
                  <td className="py-3 px-5 text-slate-600">{formatFilterSummary(r.filterState)}</td>
                  <td className="py-3 px-5 text-slate-500 font-mono text-[11px]">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {new Date(r.createdAt).toLocaleString()}
                    </span>
                  </td>
                </tr>
              ))}
              {history.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-slate-400">
                    No reports exported for this dataset yet.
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
