import React, { useMemo, useState } from 'react';
import { Download, Pause, Play, RotateCcw, Search, Square } from 'lucide-react';
import { AutomationSession, ExecutionLogEntry } from '../types/automation';
import { LiveTimer, StatusText, formatClockTime } from './UiPrimitives';

interface LiveMonitorProps {
  sessions: AutomationSession[];
  logs: ExecutionLogEntry[];
  focusWindowId: number | null;
  onPauseSession: (sessionId: string) => void;
  onResumeSession: (sessionId: string) => void;
  onStopSession: (sessionId: string) => void;
  onResetSession: (sessionId: string) => void;
}

export const LiveMonitor: React.FC<LiveMonitorProps> = ({
  sessions,
  logs,
  focusWindowId,
  onPauseSession,
  onResumeSession,
  onStopSession,
  onResetSession,
}) => {
  const [windowFilter, setWindowFilter] = useState<string>(
    focusWindowId ? String(focusWindowId) : 'all'
  );
  const [logLevelFilter, setLogLevelFilter] = useState<'all' | 'info' | 'success' | 'warn' | 'error'>('all');
  const [logSearch, setLogSearch] = useState('');

  const windowIds = useMemo(
    () => Array.from(new Set(sessions.map((s) => s.windowId))).sort((a, b) => a - b),
    [sessions]
  );

  const visibleSessions = sessions.filter((s) =>
    windowFilter === 'all' ? true : String(s.windowId) === windowFilter
  );

  const filteredLogs = logs.filter((entry) => {
    if (windowFilter !== 'all' && String(entry.windowId) !== windowFilter) return false;
    if (logLevelFilter !== 'all' && entry.level !== logLevelFilter) return false;
    if (!logSearch.trim()) return true;
    return entry.message.toLowerCase().includes(logSearch.toLowerCase());
  });

  const handleExportLogs = () => {
    const lines = filteredLogs
      .slice()
      .reverse()
      .map(
        (l) =>
          `${formatClockTime(l.timestamp)} [Window #${l.windowId ?? '-'}] [${l.level.toUpperCase()}] ${l.message}`
      );
    const blob = new Blob([lines.join('\n')], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chromeflow-live-log-${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
            Real-Time Live Monitor
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Inspect active sessions, button serial checkpoints, live wait timers, downloads, and timestamped logs per Chrome window.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={windowFilter}
            onChange={(e) => setWindowFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
          >
            <option value="all">All Windows</option>
            {windowIds.map((wid) => (
              <option key={wid} value={String(wid)}>
                Window #{wid}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleExportLogs}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export Log
          </button>
        </div>
      </div>

      {/* Per-Window Live Session Cards */}
      {visibleSessions.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            No automation sessions recorded yet.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Start a workflow from Dashboard, Browser Windows, or Workflow Builder to monitor real-time progress here.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleSessions.map((s) => {
            const isActive = ['running', 'waiting'].includes(s.status);
            const isPaused = ['paused', 'recovered'].includes(s.status);
            return (
              <div
                key={s.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                        Window #{s.windowId}
                      </span>
                      <span className="text-slate-300 dark:text-slate-700">·</span>
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {s.workflowName}
                      </h2>
                      <span className="text-slate-300 dark:text-slate-700">·</span>
                      <StatusText status={s.status} />
                    </div>
                    <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
                      Tab #{s.mainTabId} — {s.mainTabTitle} ·{' '}
                      <span className="font-mono text-[11px]">{s.mainTabUrl}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isActive && (
                      <button
                        type="button"
                        onClick={() => onPauseSession(s.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 whitespace-nowrap"
                      >
                        <Pause className="w-3.5 h-3.5" />
                        Pause
                      </button>
                    )}
                    {isPaused && (
                      <button
                        type="button"
                        onClick={() => onResumeSession(s.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
                      >
                        <Play className="w-3.5 h-3.5" />
                        Resume
                      </button>
                    )}
                    {(isActive || isPaused) && (
                      <button
                        type="button"
                        onClick={() => onStopSession(s.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap"
                      >
                        <Square className="w-3 h-3" />
                        Stop
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onResetSession(s.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset
                    </button>
                  </div>
                </div>

                {/* Detailed Metrics Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-y-3 gap-x-4 py-3 border-y border-slate-100 dark:border-slate-800 text-xs">
                  <div>
                    <div className="text-[11px] text-slate-500">Current Page</div>
                    <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {s.currentPage}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Button Serial</div>
                    <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {s.currentButtonSerial}/{s.totalButtonsDetected}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Completed</div>
                    <div className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
                      {s.completedButtons}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Failed</div>
                    <div className="font-mono tabular-nums font-semibold text-red-700 dark:text-red-400 mt-0.5">
                      {s.failedButtons}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Child Tabs</div>
                    <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {s.childTabIds.length}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Waiting Timer</div>
                    <div className="mt-0.5">
                      <LiveTimer startedAt={s.waitState.startedAt} active={s.waitState.active} />
                    </div>
                  </div>
                  <div className="col-span-2">
                    <div className="text-[11px] text-slate-500">Download State</div>
                    <div className="font-mono text-[11px] text-slate-800 dark:text-slate-200 truncate mt-0.5">
                      {s.downloadState.status} ({s.downloadState.completedCount} done)
                      {s.downloadState.lastFilename ? ` · ${s.downloadState.lastFilename}` : ''}
                    </div>
                  </div>
                </div>

                {/* Progress Bar & Current Action */}
                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="text-slate-700 dark:text-slate-300 truncate pr-4">
                      Current Action: <strong className="font-medium">{s.currentActionLabel}</strong>
                    </span>
                    <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {s.progressPercent}%
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-200 ${
                        s.status === 'failed'
                          ? 'bg-red-600'
                          : s.status === 'completed'
                            ? 'bg-emerald-600'
                            : s.status === 'paused' || s.status === 'waiting'
                              ? 'bg-amber-500'
                              : 'bg-blue-600'
                      }`}
                      style={{ width: `${s.progressPercent}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Timestamped Execution Log */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Timestamped Execution Log
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {filteredLogs.length} entries stored in IndexedDB
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Search log..."
                className="pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
              {(['all', 'info', 'success', 'warn', 'error'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setLogLevelFilter(lvl)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md capitalize transition-colors ${
                    logLevelFilter === lvl
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70 font-mono text-xs">
          {filteredLogs.length === 0 ? (
            <div className="p-8 text-center font-sans text-slate-500 dark:text-slate-400">
              No log events matching the current filter.
            </div>
          ) : (
            filteredLogs.map((entry, idx) => (
              <div
                key={entry.id ?? `${entry.timestamp}_${idx}`}
                className="px-5 py-2 flex items-start gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
              >
                <span className="tabular-nums text-slate-400 shrink-0">
                  {formatClockTime(entry.timestamp)}
                </span>
                <span className="text-slate-400 shrink-0 tabular-nums">
                  {entry.windowId ? `W${entry.windowId}` : 'SYS'}
                </span>
                <span
                  className={`flex-1 break-words ${
                    entry.level === 'error'
                      ? 'text-red-700 dark:text-red-400'
                      : entry.level === 'warn'
                        ? 'text-amber-700 dark:text-amber-400'
                        : entry.level === 'success'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-800 dark:text-slate-200'
                  }`}
                >
                  {entry.message}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
