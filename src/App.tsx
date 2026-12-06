import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AppWindow,
  BookTemplate,
  History,
  Layers,
  LayoutDashboard,
  Moon,
  Settings,
  Sun,
  Variable,
  Workflow,
} from 'lucide-react';
import { BrowserWindowsView } from './components/BrowserWindowsView';
import { DashboardOverview } from './components/DashboardOverview';
import { ExecutionHistoryView } from './components/ExecutionHistoryView';
import { LiveMonitor } from './components/LiveMonitor';
import { SettingsView } from './components/SettingsView';
import { TargetPageSandboxDrawer } from './components/TargetPageSandboxDrawer';
import { ConfirmDialog, ToastMessage, ToastStack } from './components/UiPrimitives';
import { VariablesView } from './components/VariablesView';
import { WorkflowBuilder } from './components/WorkflowBuilder';
import { WorkflowTemplatesView } from './components/WorkflowTemplatesView';
import {
  DEFAULT_EXTENSION_SETTINGS,
  automationRuntime,
} from './runtime/automationRuntime';
import {
  AutomationSession,
  BrowserWindowInfo,
  ElementSelector,
  ExecutionHistoryRecord,
  ExecutionLogEntry,
  ExtensionSettings,
  NavSection,
  WorkflowDefinition,
} from './types/automation';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'builder', label: 'Workflow Builder', icon: Workflow },
  { id: 'monitor', label: 'Live Monitor', icon: Activity },
  { id: 'windows', label: 'Browser Windows', icon: AppWindow },
  { id: 'templates', label: 'Workflow Templates', icon: BookTemplate },
  { id: 'history', label: 'Execution History', icon: History },
  { id: 'variables', label: 'Variables', icon: Variable },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [nav, setNav] = useState<NavSection>('dashboard');
  const [loading, setLoading] = useState(true);
  const [isExtensionRuntime, setIsExtensionRuntime] = useState(false);

  const [windows, setWindows] = useState<BrowserWindowInfo[]>([]);
  const [sessions, setSessions] = useState<AutomationSession[]>([]);
  const [workflows, setWorkflows] = useState<WorkflowDefinition[]>([]);
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_EXTENSION_SETTINGS);
  const [variables, setVariables] = useState<Record<string, string>>({});
  const [authorizedOrigins, setAuthorizedOrigins] = useState<string[]>([]);
  const [history, setHistory] = useState<ExecutionHistoryRecord[]>([]);
  const [logs, setLogs] = useState<ExecutionLogEntry[]>([]);

  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string>('');
  const [monitorFocusWindowId, setMonitorFocusWindowId] = useState<number | null>(null);
  const [windowAssignments, setWindowAssignments] = useState<
    Record<number, { workflowId: string; tabId: number }>
  >({});

  // Target Page Sandbox & Visual Picker state
  const [sandboxOpen, setSandboxOpen] = useState(false);
  const [pickerCallback, setPickerCallback] = useState<((sel: ElementSelector) => void) | null>(
    null
  );

  // Toasts & Confirmation Dialog
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    title: string;
    description: string;
    confirmLabel: string;
    destructive: boolean;
    onConfirm: () => void;
  }>({
    open: false,
    title: '',
    description: '',
    confirmLabel: 'Confirm',
    destructive: false,
    onConfirm: () => {},
  });

  const notify = useCallback(
    (kind: ToastMessage['kind'], title: string, detail?: string) => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, kind, title, detail }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  // Sync light/dark theme class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.theme === 'dark');
  }, [settings.theme]);

  // Bootstrap runtime & subscribe to live updates
  useEffect(() => {
    let mounted = true;
    automationRuntime
      .bootstrap()
      .then((boot) => {
        if (!mounted) return;
        setIsExtensionRuntime(boot.isExtensionRuntime);
        setWindows(boot.windows);
        setSessions(boot.sessions);
        setWorkflows(boot.workflows);
        setSettings(boot.settings);
        setVariables(boot.variables);
        setAuthorizedOrigins(boot.authorizedOrigins);
        setHistory(boot.history);
        setLogs(boot.logs);
        if (boot.workflows[0]) setSelectedWorkflowId(boot.workflows[0].id);

        // Create default workflow-to-window assignments
        const initialAssign: Record<number, { workflowId: string; tabId: number }> = {};
        boot.windows.forEach((w, idx) => {
          const wf = boot.workflows[idx % boot.workflows.length] || boot.workflows[0];
          const tab = w.tabs.find((t) => t.active) || w.tabs[0];
          if (wf && tab) {
            initialAssign[w.id] = { workflowId: wf.id, tabId: tab.id };
          }
        });
        setWindowAssignments(initialAssign);
        setLoading(false);
      })
      .catch((err) => {
        if (!mounted) return;
        notify('error', 'Failed to initialize automation runtime', err?.message);
        setLoading(false);
      });

    const unsub = automationRuntime.subscribe((evt) => {
      if (evt.type === 'sessions') setSessions(evt.payload);
      else if (evt.type === 'windows') setWindows(evt.payload);
      else if (evt.type === 'history') setHistory(evt.payload);
      else if (evt.type === 'variables') setVariables(evt.payload);
      else if (evt.type === 'logs') {
        if (evt.payload?.cleared) setLogs([]);
        else setLogs((prev) => [evt.payload, ...prev].slice(0, 400));
      } else if (evt.type === 'picker' && evt.payload?.selector) {
        setPickerCallback((cb: ((sel: ElementSelector) => void) | null) => {
          if (cb) cb(evt.payload.selector);
          return null;
        });
        notify('success', 'Selector captured from page', evt.payload.selector.value);
      }
    });

    return () => {
      mounted = false;
      unsub();
    };
  }, [notify]);

  const openConfirm = (opts: {
    title: string;
    description: string;
    confirmLabel?: string;
    destructive?: boolean;
    onConfirm: () => void;
  }) => {
    setConfirmDialog({
      open: true,
      title: opts.title,
      description: opts.description,
      confirmLabel: opts.confirmLabel || 'Confirm',
      destructive: Boolean(opts.destructive),
      onConfirm: () => {
        setConfirmDialog((prev) => ({ ...prev, open: false }));
        opts.onConfirm();
      },
    });
  };

  const handleToggleTheme = async () => {
    const nextTheme: 'light' | 'dark' = settings.theme === 'dark' ? 'light' : 'dark';
    const saved = await automationRuntime.saveSettings({ theme: nextTheme });
    setSettings(saved);
  };

  const handleAssignWindow = (windowId: number, workflowId: string, tabId: number) => {
    setWindowAssignments((prev) => ({ ...prev, [windowId]: { workflowId, tabId } }));
  };

  const handleStartWindow = async (windowId: number) => {
    const win = windows.find((w) => w.id === windowId);
    if (!win) return;
    const assign = windowAssignments[windowId];
    const wf = workflows.find((w) => w.id === assign?.workflowId) || workflows[0];
    const tabId = assign?.tabId || win.tabs[0]?.id;
    if (!wf || !tabId) {
      notify('warn', 'Cannot start workflow', 'Select both a workflow and a target tab.');
      return;
    }
    try {
      await automationRuntime.startWorkflow({ workflow: wf, windowId, tabId });
      notify('info', `Started "${wf.name}"`, `Window #${windowId} · Tab #${tabId}`);
    } catch (err: any) {
      notify('error', 'Failed to start workflow', err?.message);
    }
  };

  const handleStartAll = async () => {
    let started = 0;
    for (const win of windows) {
      const hasActive = sessions.some(
        (s) => s.windowId === win.id && ['running', 'waiting', 'paused'].includes(s.status)
      );
      if (hasActive) continue;
      const assign = windowAssignments[win.id];
      const wf = workflows.find((w) => w.id === assign?.workflowId) || workflows[0];
      const tabId = assign?.tabId || win.tabs[0]?.id;
      if (wf && tabId) {
        await automationRuntime.startWorkflow({ workflow: wf, windowId: win.id, tabId });
        started++;
      }
    }
    notify(
      started > 0 ? 'success' : 'info',
      started > 0 ? `Started ${started} window session${started === 1 ? '' : 's'}` : 'All windows already active'
    );
  };

  const handleStopAll = () => {
    openConfirm({
      title: 'Stop all active automation sessions?',
      description:
        'This will immediately halt every running, waiting, and paused workflow across all Chrome windows. Completed checkpoints remain saved in history.',
      confirmLabel: 'Stop All Sessions',
      destructive: true,
      onConfirm: async () => {
        await automationRuntime.stopAll();
        notify('warn', 'Stopped all active sessions');
      },
    });
  };

  const handleResetSession = (sessionId: string) => {
    openConfirm({
      title: 'Reset session checkpoint?',
      description:
        'Resetting clears the current page index, processed button serial memory, and retry counters for this window session.',
      confirmLabel: 'Reset Checkpoint',
      destructive: true,
      onConfirm: async () => {
        await automationRuntime.resetSession(sessionId);
        notify('info', 'Session checkpoint reset');
      },
    });
  };

  const handleDeleteWorkflow = (id: string) => {
    const wf = workflows.find((w) => w.id === id);
    openConfirm({
      title: `Delete "${wf?.name || 'workflow'}"?`,
      description: 'This removes the saved workflow definition permanently from local storage.',
      confirmLabel: 'Delete Workflow',
      destructive: true,
      onConfirm: async () => {
        const next = await automationRuntime.deleteWorkflow(id);
        setWorkflows(next);
        if (next[0]) setSelectedWorkflowId(next[0].id);
        notify('warn', 'Workflow deleted', wf?.name);
      },
    });
  };

  const handleActivateVisualPicker = async (
    windowId: number,
    tabId: number,
    onCaptured: (selector: ElementSelector) => void
  ) => {
    setPickerCallback(() => onCaptured);
    if (isExtensionRuntime) {
      try {
        await automationRuntime.startElementPicker(windowId, tabId);
        notify('info', 'Visual Picker active', 'Switch to the target tab and click an element.');
      } catch (err: any) {
        setPickerCallback(null);
        notify('error', 'Element Picker unavailable', err?.message);
      }
    } else {
      setSandboxOpen(true);
      notify('info', 'Visual Picker active', 'Hover and click an element in the Target Page Sandbox.');
    }
  };

  const activeNavLabel = NAV_ITEMS.find((i) => i.id === nav)?.label || 'Dashboard';

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Left Sidebar Navigation (248px fixed on desktop) */}
      <aside className="w-60 shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col justify-between sticky top-0 h-screen">
        <div>
          <div className="h-14 px-5 flex items-center border-b border-slate-200 dark:border-slate-800">
            <span className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              ChromeFlow Manager
            </span>
          </div>

          <nav className="p-3 space-y-0.5" aria-label="Primary Sidebar Navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = nav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'monitor') setMonitorFocusWindowId(null);
                    setNav(item.id);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
          {!isExtensionRuntime && (
            <button
              type="button"
              onClick={() => setSandboxOpen((prev) => !prev)}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Layers className="w-3.5 h-3.5" />
              {sandboxOpen ? 'Hide Target Sandbox' : 'Open Target Sandbox'}
            </button>
          )}
          <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            {isExtensionRuntime
              ? 'Connected to Chrome Manifest V3 Service Worker'
              : 'Local IndexedDB Runtime · Load /extension in Chrome'}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on Left, Single Utility Control on Right */}
        <header className="h-14 px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-6 sticky top-0 z-20">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 min-w-0">
            <span className="truncate">Automation Workspace</span>
            <span aria-hidden="true">/</span>
            <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
              {activeNavLabel}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label="Toggle light or dark theme"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              {settings.theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5" />
                  Light Theme
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5" />
                  Dark Theme
                </>
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto">
          {loading ? (
            <div className="space-y-4">
              <div className="h-10 w-64 bg-slate-200/70 dark:bg-slate-800 rounded-lg animate-pulse" />
              <div className="h-24 bg-slate-200/70 dark:bg-slate-800 rounded-xl animate-pulse" />
              <div className="h-44 bg-slate-200/70 dark:bg-slate-800 rounded-xl animate-pulse" />
            </div>
          ) : (
            <>
              {nav === 'dashboard' && (
                <DashboardOverview
                  windows={windows}
                  sessions={sessions}
                  workflows={workflows}
                  windowAssignments={windowAssignments}
                  onAssignWindow={handleAssignWindow}
                  onStartWindow={handleStartWindow}
                  onPauseSession={(id) => automationRuntime.pauseSession(id)}
                  onResumeSession={(id) => automationRuntime.resumeSession(id)}
                  onStopSession={(id) => automationRuntime.stopSession(id)}
                  onResetSession={handleResetSession}
                  onViewDetails={(wid) => {
                    setMonitorFocusWindowId(wid);
                    setNav('monitor');
                  }}
                  onStartAll={handleStartAll}
                  onPauseAll={async () => {
                    await automationRuntime.pauseAll();
                    notify('info', 'Paused all running sessions');
                  }}
                  onResumeAll={async () => {
                    await automationRuntime.resumeAll();
                    notify('info', 'Resumed all paused sessions');
                  }}
                  onStopAll={handleStopAll}
                  onRefresh={async () => {
                    const wins = await automationRuntime.refreshWindows();
                    setWindows(wins);
                    notify('info', 'Dashboard refreshed', `${wins.length} Chrome windows detected`);
                  }}
                />
              )}

              {nav === 'builder' && (
                <WorkflowBuilder
                  workflows={workflows}
                  windows={windows}
                  selectedWorkflowId={selectedWorkflowId}
                  onSelectWorkflow={setSelectedWorkflowId}
                  onSaveWorkflow={async (wf) => {
                    const updated = await automationRuntime.saveWorkflow(wf);
                    setWorkflows(updated);
                  }}
                  onDeleteWorkflow={handleDeleteWorkflow}
                  onRunWorkflow={async (wf, winId, tabId) => {
                    await automationRuntime.startWorkflow({ workflow: wf, windowId: winId, tabId });
                    setMonitorFocusWindowId(winId);
                    setNav('monitor');
                    notify('success', `Running "${wf.name}"`, `Window #${winId} · Tab #${tabId}`);
                  }}
                  onActivateVisualPicker={handleActivateVisualPicker}
                  onTestSelector={(tabId, sel) => automationRuntime.testSelector(tabId, sel)}
                  onNotify={notify}
                />
              )}

              {nav === 'monitor' && (
                <LiveMonitor
                  sessions={sessions}
                  logs={logs}
                  focusWindowId={monitorFocusWindowId}
                  onPauseSession={(id) => automationRuntime.pauseSession(id)}
                  onResumeSession={(id) => automationRuntime.resumeSession(id)}
                  onStopSession={(id) => automationRuntime.stopSession(id)}
                  onResetSession={handleResetSession}
                />
              )}

              {nav === 'windows' && (
                <BrowserWindowsView
                  isExtensionRuntime={isExtensionRuntime}
                  windows={windows}
                  sessions={sessions}
                  workflows={workflows}
                  onRefresh={async () => {
                    const wins = await automationRuntime.refreshWindows();
                    setWindows(wins);
                  }}
                  onFocusWindow={async (wid) => {
                    const wins = await automationRuntime.focusWindow(wid);
                    setWindows(wins);
                    notify('info', `Focused Window #${wid}`);
                  }}
                  onActivateTab={async (tid) => {
                    const wins = await automationRuntime.activateTab(tid);
                    setWindows(wins);
                    notify('info', `Activated Tab #${tid}`);
                  }}
                  onOpenTab={async (wid, url, bg, parentId) => {
                    const wins = await automationRuntime.openTab(wid, url, bg, parentId);
                    setWindows(wins);
                    notify('success', 'Opened automation child tab', bg ? 'Opened in background' : 'Opened in foreground');
                  }}
                  onCloseAutomationTab={async (tid) => {
                    try {
                      const wins = await automationRuntime.closeAutomationTab(tid);
                      setWindows(wins);
                      notify('info', `Closed automation tab #${tid}`);
                    } catch (err: any) {
                      notify('error', 'Close refused', err?.message);
                    }
                  }}
                  onAddLocalWindow={async () => {
                    const wins = await automationRuntime.addLocalWindow();
                    setWindows(wins);
                    notify('info', 'Added Chrome Window', `Total windows: ${wins.length}`);
                  }}
                  onRunWorkflowOnTab={async (wfId, wid, tid) => {
                    const wf = workflows.find((w) => w.id === wfId);
                    if (!wf) return;
                    await automationRuntime.startWorkflow({ workflow: wf, windowId: wid, tabId: tid });
                    setMonitorFocusWindowId(wid);
                    setNav('monitor');
                    notify('success', `Started "${wf.name}"`, `Window #${wid} · Tab #${tid}`);
                  }}
                />
              )}

              {nav === 'templates' && (
                <WorkflowTemplatesView
                  onUseTemplate={async (tpl) => {
                    const clone: WorkflowDefinition = {
                      ...JSON.parse(JSON.stringify(tpl)),
                      id: `wf_${Date.now()}`,
                      name: `${tpl.name} (Instance)`,
                      createdAt: Date.now(),
                      updatedAt: Date.now(),
                    };
                    const updated = await automationRuntime.saveWorkflow(clone);
                    setWorkflows(updated);
                    setSelectedWorkflowId(clone.id);
                    setNav('builder');
                    notify('success', 'Template loaded into Builder', clone.name);
                  }}
                />
              )}

              {nav === 'history' && (
                <ExecutionHistoryView
                  history={history}
                  onRequestClearHistory={() =>
                    openConfirm({
                      title: 'Clear all execution history and logs?',
                      description:
                        'This permanently removes all stored execution runs and timestamped logs from IndexedDB.',
                      confirmLabel: 'Clear History',
                      destructive: true,
                      onConfirm: async () => {
                        await automationRuntime.clearHistory();
                        setHistory([]);
                        setLogs([]);
                        notify('warn', 'Execution history cleared');
                      },
                    })
                  }
                />
              )}

              {nav === 'variables' && (
                <VariablesView
                  variables={variables}
                  onSaveVariables={async (next) => {
                    const saved = await automationRuntime.saveVariables(next);
                    setVariables(saved);
                    notify('success', 'Variables saved', `${Object.keys(saved).length} persistent variables`);
                  }}
                />
              )}

              {nav === 'settings' && (
                <SettingsView
                  settings={settings}
                  authorizedOrigins={authorizedOrigins}
                  onSaveSettings={async (next) => {
                    const saved = await automationRuntime.saveSettings(next);
                    setSettings(saved);
                    notify('success', 'Settings saved');
                  }}
                  onRequestOriginPermission={async (origin) => {
                    try {
                      const res = await automationRuntime.requestOriginPermission(origin);
                      setAuthorizedOrigins(res.origins);
                      notify(
                        res.granted ? 'success' : 'warn',
                        res.granted ? 'Website permission granted' : 'Permission declined',
                        origin
                      );
                    } catch (err: any) {
                      notify('error', 'Invalid website origin', err?.message);
                    }
                  }}
                  onRevokeOriginPermission={(origin) =>
                    openConfirm({
                      title: `Revoke access to ${origin}?`,
                      description:
                        'Workflows targeting tabs on this origin will no longer inject content scripts until re-authorized.',
                      confirmLabel: 'Revoke Access',
                      destructive: true,
                      onConfirm: async () => {
                        const origins = await automationRuntime.revokeOriginPermission(origin);
                        setAuthorizedOrigins(origins);
                        notify('warn', 'Origin permission revoked', origin);
                      },
                    })
                  }
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Live Target Page Sandbox Drawer for Visual Picker & Real DOM Testing */}
      <TargetPageSandboxDrawer
        open={sandboxOpen}
        pickerActive={Boolean(pickerCallback)}
        onClose={() => {
          setSandboxOpen(false);
          setPickerCallback(null);
        }}
        onRegisterRoot={(el) => automationRuntime.registerSandboxRootGetter(() => el)}
        onPickerCaptured={(selector) => {
          if (pickerCallback) {
            pickerCallback(selector);
          }
          setPickerCallback(null);
          notify('success', 'Element selector captured', `${selector.strategy}: ${selector.value}`);
        }}
        onCancelPicker={() => setPickerCallback(null)}
      />

      <ConfirmDialog
        open={confirmDialog.open}
        title={confirmDialog.title}
        description={confirmDialog.description}
        confirmLabel={confirmDialog.confirmLabel}
        destructive={confirmDialog.destructive}
        onConfirm={confirmDialog.onConfirm}
        onCancel={() => setConfirmDialog((prev) => ({ ...prev, open: false }))}
      />

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
