import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Eye,
  Info,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Square,
} from 'lucide-react';
import {
  AutomationSession,
  BrowserWindowInfo,
  WorkflowDefinition,
} from '../types/automation';
import { LiveTimer, StatusText } from './UiPrimitives';

interface DashboardOverviewProps {
  windows: BrowserWindowInfo[];
  sessions: AutomationSession[];
  workflows: WorkflowDefinition[];
  windowAssignments: Record<number, { workflowId: string; tabId: number }>;
  onAssignWindow: (windowId: number, workflowId: string, tabId: number) => void;
  onStartWindow: (windowId: number) => void;
  onPauseSession: (sessionId: string) => void;
  onResumeSession: (sessionId: string) => void;
  onStopSession: (sessionId: string) => void;
  onResetSession: (sessionId: string) => void;
  onViewDetails: (windowId: number) => void;
  onStartAll: () => void;
  onPauseAll: () => void;
  onResumeAll: () => void;
  onStopAll: () => void;
  onRefresh: () => void;
}

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
  windows,
  sessions,
  workflows,
  windowAssignments,
  onAssignWindow,
  onStartWindow,
  onPauseSession,
  onResumeSession,
  onStopSession,
  onResetSession,
  onViewDetails,
  onStartAll,
  onPauseAll,
  onResumeAll,
  onStopAll,
  onRefresh,
}) => {
  const [expandedWindows, setExpandedWindows] = useState<Record<number, boolean>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'idle' | 'issues'>('all');

  const totalTabs = windows.reduce((sum, w) => sum + w.tabs.length, 0);
  const runningCount = sessions.filter((s) => s.status === 'running').length;
  const pausedCount = sessions.filter((s) => s.status === 'paused' || s.status === 'recovered').length;
  const waitingCount = sessions.filter((s) => s.status === 'waiting').length;
  const completedCount = sessions.filter((s) => s.status === 'completed').length;
  const failedCount = sessions.filter((s) => s.status === 'failed').length;
  const activeSessionsCount = runningCount + pausedCount + waitingCount;

  const getLatestSessionForWindow = (windowId: number): AutomationSession | undefined => {
    const matches = sessions
      .filter((s) => s.windowId === windowId)
      .sort((a, b) => b.updatedAt - a.updatedAt);
    return matches[0];
  };

  const toggleExpand = (windowId: number) => {
    setExpandedWindows((prev) => ({ ...prev, [windowId]: !prev[windowId] }));
  };

  const filteredWindows = windows.filter((win) => {
    const sess = getLatestSessionForWindow(win.id);
    if (statusFilter === 'active' && (!sess || !['running', 'waiting', 'paused', 'recovered'].includes(sess.status))) {
      return false;
    }
    if (statusFilter === 'idle' && sess && ['running', 'waiting', 'paused'].includes(sess.status)) {
      return false;
    }
    if (statusFilter === 'issues' && (!sess || !['failed', 'recovered'].includes(sess.status))) {
      return false;
    }
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      win.label.toLowerCase().includes(q) ||
      String(win.id).includes(q) ||
      (sess?.workflowName || '').toLowerCase().includes(q) ||
      win.tabs.some((t) => t.title.toLowerCase().includes(q) || t.url.toLowerCase().includes(q))
    );
  });

  const kpis = [
    { label: 'Chrome Windows', value: windows.length },
    { label: 'Open Tabs', value: totalTabs },
    { label: 'Active Sessions', value: activeSessionsCount },
    { label: 'Running', value: runningCount, tone: 'text-emerald-700 dark:text-emerald-400' },
    { label: 'Waiting', value: waitingCount, tone: 'text-amber-700 dark:text-amber-400' },
    { label: 'Paused', value: pausedCount, tone: 'text-amber-700 dark:text-amber-400' },
    { label: 'Completed', value: completedCount, tone: 'text-slate-900 dark:text-slate-100' },
    { label: 'Failed', value: failedCount, tone: failedCount > 0 ? 'text-red-700 dark:text-red-400' : undefined },
  ];

  return (
    <div className="space-y-6">
      {/* Global Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
            Centralized Automation Control
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Control independent workflows across Chrome windows with isolated tab sessions and persistent checkpoints.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onStartAll}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            Start All
          </button>
          <button
            type="button"
            onClick={onPauseAll}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Pause className="w-3.5 h-3.5" />
            Pause All
          </button>
          <button
            type="button"
            onClick={onResumeAll}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            Resume All
          </button>
          <button
            type="button"
            onClick={onStopAll}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-red-200 dark:border-red-900/60 bg-white dark:bg-slate-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors whitespace-nowrap shrink-0"
          >
            <Square className="w-3.5 h-3.5" />
            Stop All
          </button>
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Dashboard
          </button>
        </div>
      </div>

      {/* 8-Metric Structured Overview Strip (Flat hairline dividers, no card sandwiches) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="px-4 py-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{kpi.label}</div>
            <div
              className={`text-2xl font-semibold tabular-nums mt-1 ${
                kpi.tone || 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {kpi.value}
            </div>
          </div>
        ))}
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by window, workflow, tab title, or URL..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
          {(
            [
              { id: 'all', label: 'All Windows' },
              { id: 'active', label: 'Active' },
              { id: 'idle', label: 'Idle' },
              { id: 'issues', label: 'Issues / Recovered' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === tab.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Expandable Chrome Window Cards */}
      {filteredWindows.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            No matching Chrome windows found.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Adjust the search filter or click Refresh Dashboard to inspect open browser windows.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredWindows.map((win) => {
            const session = getLatestSessionForWindow(win.id);
            const assignment = windowAssignments[win.id] || {
              workflowId: workflows[0]?.id || '',
              tabId: win.tabs.find((t) => t.active)?.id || win.tabs[0]?.id || 0,
            };
            const assignedWorkflow = workflows.find((w) => w.id === assignment.workflowId);
            const mainTab = win.tabs.find((t) => t.id === (session?.mainTabId || assignment.tabId)) || win.tabs[0];
            const isExpanded = Boolean(expandedWindows[win.id]);
            const isRunningOrWaiting = session && ['running', 'waiting'].includes(session.status);
            const isPausedOrRecovered = session && ['paused', 'recovered'].includes(session.status);

            return (
              <section
                key={win.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
              >
                <div className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => toggleExpand(win.id)}
                        aria-label={isExpanded ? 'Collapse window details' : 'Expand window details'}
                        className="mt-0.5 p-1 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                      </button>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                            {win.label}
                          </h2>
                          <span className="text-xs font-mono tabular-nums text-slate-400">
                            Window #{win.id}
                          </span>
                          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                            ·
                          </span>
                          <StatusText status={session?.status || 'idle'} />
                          {session?.waitState?.active && (
                            <>
                              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                                ·
                              </span>
                              <LiveTimer
                                startedAt={session.waitState.startedAt}
                                active={session.waitState.active}
                              />
                            </>
                          )}
                        </div>

                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                          <span>
                            Workflow:{' '}
                            <strong className="font-medium text-slate-900 dark:text-slate-200">
                              {session?.workflowName || assignedWorkflow?.name || 'Unassigned'}
                            </strong>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate max-w-xs">
                            Main tab: {mainTab?.title || 'None'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            Child tabs: {session?.childTabIds.length ?? 0}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            Page: {session?.currentPage ?? 1}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            Button: {session?.currentButtonSerial ?? 0}/{session?.totalButtonsDetected ?? 0}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            Downloads: {session?.downloadState.completedCount ?? 0}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Individual Session Controls */}
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {!isRunningOrWaiting && !isPausedOrRecovered && (
                        <button
                          type="button"
                          onClick={() => onStartWindow(win.id)}
                          disabled={!assignment.workflowId || !assignment.tabId}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white transition-colors whitespace-nowrap"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Start
                        </button>
                      )}
                      {isRunningOrWaiting && session && (
                        <button
                          type="button"
                          onClick={() => onPauseSession(session.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors whitespace-nowrap"
                        >
                          <Pause className="w-3.5 h-3.5" />
                          Pause
                        </button>
                      )}
                      {isPausedOrRecovered && session && (
                        <button
                          type="button"
                          onClick={() => onResumeSession(session.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Resume
                        </button>
                      )}
                      {session && (isRunningOrWaiting || isPausedOrRecovered) && (
                        <button
                          type="button"
                          onClick={() => onStopSession(session.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors whitespace-nowrap"
                        >
                          <Square className="w-3 h-3" />
                          Stop
                        </button>
                      )}
                      {session && (
                        <button
                          type="button"
                          onClick={() => onResetSession(session.id)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Reset
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onViewDetails(win.id)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View Details
                      </button>
                    </div>
                  </div>

                  {/* Progress Bar & Active Step */}
                  {session && (
                    <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800/80">
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="text-slate-600 dark:text-slate-400 truncate pr-4">
                          {session.waitState.active
                            ? session.waitState.label
                            : session.currentActionLabel}
                        </span>
                        <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300 shrink-0">
                          {session.progressPercent}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all duration-200 ${
                            session.status === 'failed'
                              ? 'bg-red-600'
                              : session.status === 'paused' || session.status === 'waiting'
                                ? 'bg-amber-500'
                                : session.status === 'completed'
                                  ? 'bg-emerald-600'
                                  : 'bg-blue-600'
                          }`}
                          style={{ width: `${session.progressPercent}%` }}
                        />
                      </div>
                      {session.error && (
                        <p className="text-xs text-red-700 dark:text-red-400 mt-2">
                          Error: {session.error}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Expanded Configuration & Tabs Drawer */}
                {isExpanded && (
                  <div className="px-5 py-4 bg-slate-50/70 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                          Assigned Workflow
                        </label>
                        <select
                          value={assignment.workflowId}
                          onChange={(e) => onAssignWindow(win.id, e.target.value, assignment.tabId)}
                          className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                        >
                          {workflows.map((wf) => (
                            <option key={wf.id} value={wf.id}>
                              {wf.name} ({wf.actions.length} steps)
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                          Target Main Tab
                        </label>
                        <select
                          value={assignment.tabId}
                          onChange={(e) => onAssignWindow(win.id, assignment.workflowId, Number(e.target.value))}
                          className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                        >
                          {win.tabs.map((tab) => (
                            <option key={tab.id} value={tab.id}>
                              Tab #{tab.id} — {tab.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <div className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
                        Open Tabs in {win.label} ({win.tabs.length})
                      </div>
                      <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900">
                        {win.tabs.map((t) => (
                          <div
                            key={t.id}
                            className="px-3.5 py-2.5 flex items-center justify-between gap-4 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                                {t.title}
                              </div>
                              <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                {t.url}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 shrink-0 font-mono tabular-nums">
                              <span>Tab #{t.id}</span>
                              {t.active && (
                                <>
                                  <span>·</span>
                                  <span className="text-blue-700 dark:text-blue-400 font-sans font-medium">
                                    Active
                                  </span>
                                </>
                              )}
                              {t.automationOwned && (
                                <>
                                  <span>·</span>
                                  <span className="text-emerald-700 dark:text-emerald-400 font-sans font-medium">
                                    Child Tab
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Chrome Profile Isolation Note */}
      <div className="flex items-start gap-3 px-4 py-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-600 dark:text-slate-400">
        <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="font-medium text-slate-900 dark:text-slate-200">
            Chrome Profile Scope:
          </strong>{' '}
          ChromeFlow detects and isolates all browser windows belonging to the active Chrome profile using distinct Window IDs and Tab IDs. Separate Chrome profiles maintain isolated extension sandboxes and require installing the extension separately in each profile.
        </p>
      </div>
    </div>
  );
};
