'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { Modal } from '@/components/ui/Modal';
import { Layers, UploadCloud, Trash2, BarChart2, FileText, Download, RefreshCw } from 'lucide-react';

interface DatasetItem {
  id: string;
  name: string;
  fileName: string;
  fileSizeBytes: number;
  totalRows: number;
  validRows: number;
  status: string;
  createdAt: string;
  _count: {
    responses: number;
    validationIssues: number;
    themes: number;
    insights: number;
  };
}

export default function WorkspacePage() {
  const [datasets, setDatasets] = useState<DatasetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<DatasetItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState<{ variant: 'success' | 'error'; title: string; body: string } | null>(null);

  const loadDatasets = () => {
    setLoading(true);
    fetch('/api/datasets')
      .then((res) => res.json())
      .then((res) => {
        if (res.success && Array.isArray(res.data)) {
          setDatasets(res.data);
        }
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadDatasets();
  }, []);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/datasets/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (data.success) {
        setDatasets((prev) => prev.filter((d) => d.id !== deleteTarget.id));
        setNotice({
          variant: 'success',
          title: `Dataset "${deleteTarget.name}" permanently deleted`,
          body: data.data?.retentionNote || 'All active responses, sentiments, themes, insights, and reports have been purged.',
        });
        setDeleteTarget(null);
      } else {
        setNotice({
          variant: 'error',
          title: 'Deletion failed',
          body: data.error?.message || 'Unable to delete dataset.',
        });
      }
    } catch {
      setNotice({
        variant: 'error',
        title: 'Network error',
        body: 'Could not reach deletion API.',
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Dataset Workspace</h1>
          <p className="text-sm text-slate-500 mt-1">
            Manage uploaded survey datasets, monitor data health, export summaries, or permanently purge records.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadDatasets} className="gap-1.5">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
          <Link href="/upload">
            <Button size="md" className="gap-2">
              <UploadCloud className="h-4 w-4" />
              <span>Upload New Dataset</span>
            </Button>
          </Link>
        </div>
      </div>

      {notice && (
        <Alert variant={notice.variant} title={notice.title}>
          {notice.body}
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-4">
        {datasets.map((d) => (
          <Card key={d.id} className="p-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-3">
                  <h3 className="text-base font-bold text-slate-900">{d.name}</h3>
                  <Badge variant={d.status === 'READY' ? 'success' : 'warning'}>{d.status}</Badge>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                  <span className="font-mono text-slate-600">{d.fileName}</span>
                  <span>•</span>
                  <span>Size: {(d.fileSizeBytes / 1024).toFixed(1)} KB</span>
                  <span>•</span>
                  <span>Total Rows: {d.totalRows}</span>
                  <span>•</span>
                  <span className="font-medium text-emerald-600">Valid Rows: {d.validRows}</span>
                  <span>•</span>
                  <span>Uploaded: {new Date(d.createdAt).toLocaleDateString()}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Link href="/dashboard">
                  <Button variant="primary" size="sm" className="gap-1.5">
                    <BarChart2 className="h-3.5 w-3.5" />
                    <span>Dashboard</span>
                  </Button>
                </Link>
                <Link href="/insights">
                  <Button variant="outline" size="sm" className="gap-1.5">
                    <FileText className="h-3.5 w-3.5" />
                    <span>Insights ({d._count.insights})</span>
                  </Button>
                </Link>
                <Link href="/reports">
                  <Button variant="outline" size="sm" className="gap-1.5">
                    <Download className="h-3.5 w-3.5" />
                    <span>Export</span>
                  </Button>
                </Link>
                <Button
                  variant="destructive"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => setDeleteTarget(d)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete</span>
                </Button>
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                <span className="text-slate-500 block">Survey Responses</span>
                <span className="text-slate-900 font-bold text-sm mt-0.5 block">{d._count.responses}</span>
              </div>
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                <span className="text-slate-500 block">Validation Issues</span>
                <span className="text-slate-900 font-bold text-sm mt-0.5 block">{d._count.validationIssues}</span>
              </div>
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                <span className="text-slate-500 block">Extracted Themes</span>
                <span className="text-slate-900 font-bold text-sm mt-0.5 block">{d._count.themes}</span>
              </div>
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                <span className="text-slate-500 block">AI Insights</span>
                <span className="text-slate-900 font-bold text-sm mt-0.5 block">{d._count.insights}</span>
              </div>
            </div>
          </Card>
        ))}

        {!loading && datasets.length === 0 && (
          <Card className="p-12 text-center text-slate-500 space-y-3">
            <Layers className="h-10 w-10 text-slate-300 mx-auto" />
            <h4 className="font-semibold text-slate-800">No Datasets Found</h4>
            <p className="text-xs max-w-sm mx-auto">
              Get started by uploading your first CSV customer survey dataset.
            </p>
            <Link href="/upload">
              <Button size="sm" className="mt-2">Upload Survey</Button>
            </Link>
          </Card>
        )}
      </div>

      {/* Confirmation Modal for Hard Deletion */}
      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        title="Permanently Delete Dataset?"
        description="This action cannot be undone and immediately cascades across all active records."
        footer={
          <>
            <Button variant="outline" size="sm" disabled={deleting} onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" size="sm" isLoading={deleting} onClick={handleConfirmDelete}>
              Confirm Hard Delete
            </Button>
          </>
        }
      >
        {deleteTarget && (
          <div className="space-y-3 text-xs text-slate-600">
            <p>
              You are about to permanently delete <strong className="text-slate-900">{deleteTarget.name}</strong>{' '}
              (<code className="text-[11px]">{deleteTarget.fileName}</code>).
            </p>
            <ul className="list-disc pl-5 space-y-1 text-slate-700">
              <li>{deleteTarget._count.responses} survey responses & comments</li>
              <li>{deleteTarget._count.validationIssues} validation issues</li>
              <li>{deleteTarget._count.themes} extracted themes & assignments</li>
              <li>{deleteTarget._count.insights} generated insights & evidence citations</li>
              <li>All associated sentiment results, jobs, and report history</li>
            </ul>
            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
              A PII-free <code>DATASET_DELETED</code> event will be kept in the audit log. Automated database provider
              backups expire according to their retention window (typically 7–30 days).
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
