import React, { useState } from 'react';
import {
  AppWindow,
  ExternalLink,
  Play,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  AutomationSession,
  BrowserWindowInfo,
  WorkflowDefinition,
} from '../types/automation';

interface BrowserWindowsViewProps {
  isExtensionRuntime: boolean;
  windows: BrowserWindowInfo[];
  sessions: AutomationSession[];
  workflows: WorkflowDefinition[];
  onRefresh: () => void;
  onFocusWindow: (windowId: number) => void;
  onActivateTab: (tabId: number) => void;
  onOpenTab: (windowId: number, url: string, openInBackground: boolean, parentTabId: number | null) => void;
  onCloseAutomationTab: (tabId: number) => void;
  onAddLocalWindow: () => void;
  onRunWorkflowOnTab: (workflowId: string, windowId: number, tabId: number) => void;
}

export const BrowserWindowsView: React.FC<BrowserWindowsViewProps> = ({
  isExtensionRuntime,
  windows,
  sessions,
  workflows,
  onRefresh,
  onFocusWindow,
  onActivateTab,
  onOpenTab,
  onCloseAutomationTab,
  onAddLocalWindow,
  onRunWorkflowOnTab,
}) => {
  const [newTabUrl, setNewTabUrl] = useState('https://records.agency.gov/record/detail');
  const [openInBg, setOpenInBg] = useState(true);
  const [selectedWorkflowId, setSelectedWorkflowId] = useState(workflows[0]?.id || '');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
            Browser Windows & Tabs
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Inspect active Chrome windows in this profile, manage automation-owned child tabs, and launch workflows on specific tabs.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!isExtensionRuntime && (
            <button
              type="button"
              onClick={onAddLocalWindow}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Window
            </button>
          )}
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Sync Windows
          </button>
        </div>
      </div>

      {/* Quick Launch & Open Tab Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
        <div className="lg:col-span-4">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
            Quick-Run Workflow Selection
          </label>
          <select
            value={selectedWorkflowId}
            onChange={(e) => setSelectedWorkflowId(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
          >
            {workflows.map((wf) => (
              <option key={wf.id} value={wf.id}>
                {wf.name}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-5">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
            New Automation Tab URL
          </label>
          <input
            type="text"
            value={newTabUrl}
            onChange={(e) => setNewTabUrl(e.target.value)}
            className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="lg:col-span-3 flex items-center gap-2 pb-1">
          <input
            id="open-tab-bg-toggle"
            type="checkbox"
            checked={openInBg}
            onChange={(e) => setOpenInBg(e.target.checked)}
            className="rounded border-slate-300 dark:border-slate-700 text-blue-600"
          />
          <label htmlFor="open-tab-bg-toggle" className="text-xs text-slate-700 dark:text-slate-300">
            Open new tabs in background
          </label>
        </div>
      </div>

      {/* Windows Grid */}
      <div className="space-y-4">
        {windows.map((win) => {
          const activeWinSessions = sessions.filter(
            (s) => s.windowId === win.id && ['running', 'waiting', 'paused'].includes(s.status)
          );
          const activeTab = win.tabs.find((t) => t.active) || win.tabs[0];

          return (
            <div
              key={win.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <AppWindow className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {win.label}
                      </h2>
                      <span className="text-xs font-mono tabular-nums text-slate-400">
                        ID {win.id}
                      </span>
                      <span className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {win.tabs.length} tabs
                      </span>
                      {activeWinSessions.length > 0 && (
                        <>
                          <span className="text-slate-300 dark:text-slate-700">·</span>
                          <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {activeWinSessions.length} active session
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onFocusWindow(win.id)}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    Focus Window
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenTab(win.id, newTabUrl, openInBg, activeTab?.id ?? null)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Open Child Tab
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-5 w-24">Tab ID</th>
                      <th className="py-2.5 px-3">Title & URL</th>
                      <th className="py-2.5 px-3 w-40">Relationship</th>
                      <th className="py-2.5 px-5 text-right w-56">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                    {win.tabs.map((tab) => (
                      <tr
                        key={tab.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-5 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          #{tab.id}
                        </td>
                        <td className="py-3 px-3 max-w-md">
                          <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {tab.title}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {tab.url}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-slate-600 dark:text-slate-400">
                          <div className="flex flex-col gap-0.5">
                            <span>{tab.active ? 'Active Tab' : 'Background Tab'}</span>
                            <span className="text-[11px] text-slate-400">
                              {tab.automationOwned
                                ? `Automation Child${tab.openerTabId ? ` (Parent #${tab.openerTabId})` : ''}`
                                : 'User-Owned Tab'}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-5 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => onActivateTab(tab.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                              title="Switch to this tab"
                            >
                              <ExternalLink className="w-3 h-3" />
                              Switch
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                selectedWorkflowId && onRunWorkflowOnTab(selectedWorkflowId, win.id, tab.id)
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
                              title="Run selected workflow on this tab"
                            >
                              <Play className="w-3 h-3" />
                              Run
                            </button>
                            {tab.automationOwned && (
                              <button
                                type="button"
                                onClick={() => onCloseAutomationTab(tab.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap"
                                title="Close automation-owned child tab"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
