import React, { useState } from 'react';
import { Download, Search, Trash2 } from 'lucide-react';
import { ExecutionHistoryRecord } from '../types/automation';
import { StatusText, formatClockTime, formatDuration } from './UiPrimitives';

interface ExecutionHistoryViewProps {
  history: ExecutionHistoryRecord[];
  onRequestClearHistory: () => void;
}

export const ExecutionHistoryView: React.FC<ExecutionHistoryViewProps> = ({
  history,
  onRequestClearHistory,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'failed' | 'stopped'>('all');

  const filtered = history.filter((rec) => {
    if (statusFilter !== 'all' && rec.status !== statusFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      rec.workflowName.toLowerCase().includes(q) ||
      rec.mainTabTitle.toLowerCase().includes(q) ||
      String(rec.windowId).includes(q) ||
      (rec.error || '').toLowerCase().includes(q)
    );
  });

  const handleExportCsv = () => {
    const header = [
      'Started At',
      'Workflow',
      'Window ID',
      'Tab ID',
      'Status',
      'Pages',
      'Buttons Completed',
      'Buttons Failed',
      'Downloads',
      'Duration (ms)',
      'Error',
    ];
    const rows = filtered.map((r) => [
      new Date(r.startedAt).toISOString(),
      `"${r.workflowName.replace(/"/g, '""')}"`,
      r.windowId,
      r.mainTabId,
      r.status,
      r.pagesProcessed,
      r.buttonsCompleted,
      r.buttonsFailed,
      r.downloadsCompleted,
      r.durationMs,
      `"${(r.error || '').replace(/"/g, '""')}"`,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chromeflow-execution-history-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
            Execution History
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Audit trail of completed, stopped, and failed workflow runs stored locally in IndexedDB.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={onRequestClearHistory}
            disabled={history.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-red-200 dark:border-red-900/60 bg-white dark:bg-slate-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-40 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear History
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by workflow, window, tab, or error..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
          {(['all', 'completed', 'failed', 'stopped'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors ${
                statusFilter === st
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              No execution history entries yet.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Completed, stopped, or failed runs are automatically persisted here in IndexedDB.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Started</th>
                  <th className="py-3 px-4">Workflow & Target Tab</th>
                  <th className="py-3 px-3">Window</th>
                  <th className="py-3 px-3 text-right">Pages</th>
                  <th className="py-3 px-3 text-right">Buttons (OK / Err)</th>
                  <th className="py-3 px-3 text-right">Downloads</th>
                  <th className="py-3 px-3 text-right">Duration</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {filtered.map((rec) => (
                  <tr
                    key={rec.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatClockTime(rec.startedAt)}
                    </td>
                    <td className="py-3 px-4 max-w-sm">
                      <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {rec.workflowName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {rec.mainTabTitle}
                      </div>
                      {rec.error && (
                        <div className="text-[11px] text-red-600 dark:text-red-400 truncate mt-0.5">
                          {rec.error}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      W#{rec.windowId} / T#{rec.mainTabId}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {rec.pagesProcessed}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {rec.buttonsCompleted} / {rec.buttonsFailed}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {rec.downloadsCompleted}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {formatDuration(rec.durationMs)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={rec.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
