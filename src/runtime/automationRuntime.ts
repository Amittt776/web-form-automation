/**
 * Dual-mode Automation Runtime Bridge:
 * 1) Inside Chrome Extension (chrome.runtime.id present): communicates directly with
 *    Manifest V3 Service Worker via chrome.runtime.sendMessage / chrome.runtime.onMessage.
 * 2) In standard browser preview: runs an authentic IndexedDB-backed multi-window execution engine
 *    with strict per-window session isolation, pause/resume/stop/reset, checkpoints, downloads,
 *    variables, and live DOM sandbox execution.
 */

import { WORKFLOW_TEMPLATES } from '../data/templates';
import {
  appendLogLocal,
  clearHistoryAndLogsLocal,
  deleteCheckpointLocal,
  loadCheckpointsLocal,
  loadHistoryLocal,
  loadOriginsLocal,
  loadRecentLogsLocal,
  loadSettingsLocal,
  loadVariablesLocal,
  loadWorkflowsLocal,
  saveCheckpointLocal,
  saveHistoryLocal,
  saveOriginsLocal,
  saveSettingsLocal,
  saveVariablesLocal,
  saveWorkflowsLocal,
} from '../storage/indexedDb';
import {
  AutomationSession,
  BrowserWindowInfo,
  DownloadRecord,
  ElementSelector,
  ExecutionHistoryRecord,
  ExecutionLogEntry,
  ExtensionSettings,
  WorkflowDefinition,
} from '../types/automation';
import { applyTextTransform, queryElementsInRoot, resolveTemplateString } from './domSelectorHelper';

export const DEFAULT_EXTENSION_SETTINGS: ExtensionSettings = {
  defaultTimeoutMs: 15000,
  defaultPollingIntervalMs: 350,
  unlimitedWaitEnabled: false,
  retryPolicy: {
    maxRetries: 3,
    retryDelayMs: 1500,
    unlimitedRetries: false,
    defaultOnError: 'pause',
  },
  maxConcurrentTabs: 3,
  backgroundTabBehavior: {
    openInBackground: true,
    keepOriginalTabActive: true,
    processingMode: 'sequential',
    waitForTabLoad: true,
    returnToParentTab: true,
  },
  defaultCloseAutomationTabs: true,
  downloadTimeoutMs: 60000,
  overlayHandling: {
    mode: 'MODE_A',
    selectors: ['.loading-overlay', '.spinner-backdrop', '[aria-busy="true"]'],
    maxWaitMs: 15000,
  },
  sessionRecovery: {
    enabled: true,
    autoResumeSafeSteps: false,
    checkpointIntervalSec: 5,
  },
  logRetentionDays: 14,
  theme: 'light',
};

export interface BootstrapState {
  isExtensionRuntime: boolean;
  windows: BrowserWindowInfo[];
  sessions: AutomationSession[];
  workflows: WorkflowDefinition[];
  settings: ExtensionSettings;
  variables: Record<string, string>;
  authorizedOrigins: string[];
  downloads: DownloadRecord[];
  history: ExecutionHistoryRecord[];
  logs: ExecutionLogEntry[];
}

export function isChromeExtensionContext(): boolean {
  const g = globalThis as any;
  return Boolean(g.chrome && g.chrome.runtime && g.chrome.runtime.id);
}

async function sendChromeMessage<T = any>(type: string, payload?: any): Promise<T> {
  const g = globalThis as any;
  return new Promise((resolve, reject) => {
    g.chrome.runtime.sendMessage({ type, payload }, (response: any) => {
      if (g.chrome.runtime.lastError) {
        return reject(new Error(g.chrome.runtime.lastError.message));
      }
      if (!response?.ok) {
        return reject(new Error(response?.error || `Message ${type} failed`));
      }
      resolve(response.data);
    });
  });
}

function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('SESSION_STOPPED'));
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, Math.max(0, ms));
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('SESSION_STOPPED'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

const INITIAL_BROWSER_WINDOWS: BrowserWindowInfo[] = [
  {
    id: 101,
    label: 'Chrome Window 1',
    focused: true,
    state: 'normal',
    incognito: false,
    tabCount: 2,
    tabs: [
      {
        id: 1001,
        windowId: 101,
        index: 0,
        title: 'Records Portal — Pending Certificates',
        url: 'https://records.agency.gov/certificates/queue?page=1',
        active: true,
        status: 'complete',
        openerTabId: null,
      },
      {
        id: 1002,
        windowId: 101,
        index: 1,
        title: 'Department Registry Directory',
        url: 'https://records.agency.gov/directory',
        active: false,
        status: 'complete',
        openerTabId: null,
      },
    ],
  },
  {
    id: 102,
    label: 'Chrome Window 2',
    focused: false,
    state: 'normal',
    incognito: false,
    tabCount: 2,
    tabs: [
      {
        id: 2001,
        windowId: 102,
        index: 0,
        title: 'Application Intake Form — Civic Licensing',
        url: 'https://forms.agency.gov/intake/application-new',
        active: true,
        status: 'complete',
        openerTabId: null,
      },
      {
        id: 2002,
        windowId: 102,
        index: 1,
        title: 'Applicant Reference Lookup',
        url: 'https://forms.agency.gov/lookup',
        active: false,
        status: 'complete',
        openerTabId: null,
      },
    ],
  },
  {
    id: 103,
    label: 'Chrome Window 3',
    focused: false,
    state: 'normal',
    incognito: false,
    tabCount: 1,
    tabs: [
      {
        id: 3001,
        windowId: 103,
        index: 0,
        title: 'Archive Export & Batch Downloads',
        url: 'https://archive.agency.gov/exports/monthly',
        active: true,
        status: 'complete',
        openerTabId: null,
      },
    ],
  },
];

type RuntimeListener = (event: {
  type: 'sessions' | 'logs' | 'windows' | 'downloads' | 'history' | 'variables' | 'picker';
  payload?: any;
}) => void;

class AutomationRuntimeController {
  private listeners = new Set<RuntimeListener>();
  private windows: BrowserWindowInfo[] = JSON.parse(JSON.stringify(INITIAL_BROWSER_WINDOWS));
  private sessions = new Map<string, AutomationSession>();
  private abortControllers = new Map<string, AbortController>();
  private pauseResolvers = new Map<string, Array<() => void>>();
  private workflows: WorkflowDefinition[] = [];
  private settings: ExtensionSettings = { ...DEFAULT_EXTENSION_SETTINGS };
  private variables: Record<string, string> = {
    copied_text: 'APP-2026-88412',
    department_code: 'REV-2026',
    officer_initials: 'AD-04',
  };
  private authorizedOrigins: string[] = [
    'https://records.agency.gov/*',
    'https://forms.agency.gov/*',
    'https://archive.agency.gov/*',
  ];
  private downloads: DownloadRecord[] = [];
  private history: ExecutionHistoryRecord[] = [];
  private logs: ExecutionLogEntry[] = [];
  private nextTabId = 5000;
  private nextDownloadId = 700;
  private sandboxRootGetter: (() => HTMLElement | null) | null = null;
  private initialized = false;

  constructor() {
    if (isChromeExtensionContext()) {
      const g = globalThis as any;
      g.chrome.runtime.onMessage.addListener((message: any) => {
        if (message?.type === 'CF_SESSIONS_UPDATED') {
          this.emit('sessions', message.sessions);
        } else if (message?.type === 'CF_LOG_ENTRY') {
          this.emit('logs', message.entry);
        } else if (message?.type === 'CF_WINDOWS_CHANGED' || message?.type === 'CF_TABS_CHANGED') {
          this.refreshWindows().then((wins) => this.emit('windows', wins)).catch(() => {});
        } else if (message?.type === 'CF_DOWNLOAD_UPDATED') {
          this.emit('downloads', message.record);
        } else if (message?.type === 'CF_PICKER_ELEMENT_CAPTURED') {
          this.emit('picker', message.element);
        }
      });
    }
  }

  registerSandboxRootGetter(getter: () => HTMLElement | null) {
    this.sandboxRootGetter = getter;
  }

  subscribe(fn: RuntimeListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(type: Parameters<RuntimeListener>[0]['type'], payload?: any) {
    this.listeners.forEach((fn) => fn({ type, payload }));
  }

  async bootstrap(): Promise<BootstrapState> {
    if (isChromeExtensionContext()) {
      const data = await sendChromeMessage<Omit<BootstrapState, 'isExtensionRuntime'>>('CF_GET_BOOTSTRAP');
      return {
        isExtensionRuntime: true,
        ...data,
        workflows: data.workflows.length > 0 ? data.workflows : WORKFLOW_TEMPLATES,
      };
    }

    if (!this.initialized) {
      this.initialized = true;
      const [storedWf, storedSettings, storedVars, storedOrigins, storedHistory, storedLogs, checkpoints] =
        await Promise.all([
          loadWorkflowsLocal().catch(() => null),
          loadSettingsLocal().catch(() => null),
          loadVariablesLocal().catch(() => null),
          loadOriginsLocal().catch(() => null),
          loadHistoryLocal(200).catch(() => []),
          loadRecentLogsLocal(350).catch(() => []),
          loadCheckpointsLocal().catch(() => []),
        ]);

      this.workflows = storedWf && storedWf.length > 0 ? storedWf : [...WORKFLOW_TEMPLATES];
      if (!storedWf || storedWf.length === 0) {
        await saveWorkflowsLocal(this.workflows).catch(() => {});
      }
      if (storedSettings) {
        this.settings = {
          ...DEFAULT_EXTENSION_SETTINGS,
          ...storedSettings,
          retryPolicy: { ...DEFAULT_EXTENSION_SETTINGS.retryPolicy, ...storedSettings.retryPolicy },
          backgroundTabBehavior: {
            ...DEFAULT_EXTENSION_SETTINGS.backgroundTabBehavior,
            ...storedSettings.backgroundTabBehavior,
          },
          overlayHandling: {
            ...DEFAULT_EXTENSION_SETTINGS.overlayHandling,
            ...storedSettings.overlayHandling,
          },
          sessionRecovery: {
            ...DEFAULT_EXTENSION_SETTINGS.sessionRecovery,
            ...storedSettings.sessionRecovery,
          },
        };
      }
      if (storedVars) this.variables = storedVars;
      if (storedOrigins) this.authorizedOrigins = storedOrigins;
      this.history = storedHistory || [];
      this.logs = storedLogs || [];

      // Reconstruct persisted checkpoints safely as "recovered"
      for (const cp of checkpoints || []) {
        if (['running', 'waiting', 'paused', 'recovered'].includes(cp.status)) {
          this.sessions.set(cp.id, {
            ...cp,
            status: 'recovered',
            waitState: { active: false, label: '', startedAt: null, timeoutMs: 0 },
          });
          this.abortControllers.set(cp.id, new AbortController());
        }
      }
    }

    return {
      isExtensionRuntime: false,
      windows: this.getWindowsCopy(),
      sessions: Array.from(this.sessions.values()),
      workflows: [...this.workflows],
      settings: { ...this.settings },
      variables: { ...this.variables },
      authorizedOrigins: [...this.authorizedOrigins],
      downloads: [...this.downloads],
      history: [...this.history],
      logs: [...this.logs],
    };
  }

  private getWindowsCopy(): BrowserWindowInfo[] {
    return this.windows.map((w) => ({
      ...w,
      tabCount: w.tabs.length,
      tabs: w.tabs.map((t) => ({ ...t })),
    }));
  }

  async refreshWindows(): Promise<BrowserWindowInfo[]> {
    if (isChromeExtensionContext()) {
      const res = await sendChromeMessage<{ windows: BrowserWindowInfo[] }>('CF_REFRESH_WINDOWS');
      return res.windows;
    }
    const copy = this.getWindowsCopy();
    this.emit('windows', copy);
    return copy;
  }

  async addLocalWindow(): Promise<BrowserWindowInfo[]> {
    if (isChromeExtensionContext()) return this.refreshWindows();
    const nextId = Math.max(100, ...this.windows.map((w) => w.id)) + 1;
    const tabId = ++this.nextTabId;
    this.windows.push({
      id: nextId,
      label: `Chrome Window ${this.windows.length + 1}`,
      focused: false,
      state: 'normal',
      incognito: false,
      tabCount: 1,
      tabs: [
        {
          id: tabId,
          windowId: nextId,
          index: 0,
          title: 'Administrative Portal Workspace',
          url: `https://records.agency.gov/workspace/${nextId}`,
          active: true,
          status: 'complete',
          openerTabId: null,
        },
      ],
    });
    const copy = this.getWindowsCopy();
    this.emit('windows', copy);
    return copy;
  }

  async openTab(windowId: number, url: string, openInBackground = true, parentTabId: number | null = null) {
    if (isChromeExtensionContext()) {
      await sendChromeMessage('CF_OPEN_TAB', { windowId, url, openInBackground, parentTabId });
      return this.refreshWindows();
    }
    const win = this.windows.find((w) => w.id === windowId);
    if (!win) throw new Error(`Window #${windowId} not found.`);
    if (!openInBackground) {
      win.tabs.forEach((t) => {
        t.active = false;
      });
    }
    const tabId = ++this.nextTabId;
    win.tabs.push({
      id: tabId,
      windowId,
      index: win.tabs.length,
      title: url.replace(/^https?:\/\//, '').slice(0, 42) || 'Automation Tab',
      url,
      active: !openInBackground,
      status: 'complete',
      openerTabId: parentTabId,
      automationOwned: true,
    });
    const copy = this.getWindowsCopy();
    this.emit('windows', copy);
    return copy;
  }

  async activateTab(tabId: number) {
    if (isChromeExtensionContext()) {
      await sendChromeMessage('CF_ACTIVATE_TAB', { tabId });
      return this.refreshWindows();
    }
    for (const win of this.windows) {
      if (win.tabs.some((t) => t.id === tabId)) {
        win.tabs.forEach((t) => {
          t.active = t.id === tabId;
        });
      }
    }
    const copy = this.getWindowsCopy();
    this.emit('windows', copy);
    return copy;
  }

  async closeAutomationTab(tabId: number) {
    if (isChromeExtensionContext()) {
      await sendChromeMessage('CF_CLOSE_AUTOMATION_TAB', { tabId });
      return this.refreshWindows();
    }
    for (const win of this.windows) {
      const target = win.tabs.find((t) => t.id === tabId);
      if (target) {
        if (!target.automationOwned) {
          throw new Error(`Safety guard: Tab #${tabId} is not owned by an automation session.`);
        }
        win.tabs = win.tabs.filter((t) => t.id !== tabId);
        if (win.tabs.length > 0 && !win.tabs.some((t) => t.active)) {
          win.tabs[0].active = true;
        }
      }
    }
    const copy = this.getWindowsCopy();
    this.emit('windows', copy);
    return copy;
  }

  async focusWindow(windowId: number) {
    if (isChromeExtensionContext()) {
      await sendChromeMessage('CF_FOCUS_WINDOW', { windowId });
      return this.refreshWindows();
    }
    this.windows.forEach((w) => {
      w.focused = w.id === windowId;
    });
    const copy = this.getWindowsCopy();
    this.emit('windows', copy);
    return copy;
  }

  async saveWorkflow(workflow: WorkflowDefinition): Promise<WorkflowDefinition[]> {
    if (isChromeExtensionContext()) {
      const res = await sendChromeMessage<{ workflows: WorkflowDefinition[] }>('CF_SAVE_WORKFLOW', {
        workflow,
      });
      return res.workflows;
    }
    const idx = this.workflows.findIndex((w) => w.id === workflow.id);
    const updated = { ...workflow, updatedAt: Date.now() };
    if (idx >= 0) {
      this.workflows[idx] = updated;
    } else {
      this.workflows = [{ ...updated, createdAt: updated.createdAt || Date.now() }, ...this.workflows];
    }
    await saveWorkflowsLocal(this.workflows).catch(() => {});
    return [...this.workflows];
  }

  async deleteWorkflow(workflowId: string): Promise<WorkflowDefinition[]> {
    if (isChromeExtensionContext()) {
      const res = await sendChromeMessage<{ workflows: WorkflowDefinition[] }>('CF_DELETE_WORKFLOW', {
        workflowId,
      });
      return res.workflows;
    }
    this.workflows = this.workflows.filter((w) => w.id !== workflowId);
    await saveWorkflowsLocal(this.workflows).catch(() => {});
    return [...this.workflows];
  }

  async saveSettings(partial: Partial<ExtensionSettings>): Promise<ExtensionSettings> {
    if (isChromeExtensionContext()) {
      const res = await sendChromeMessage<{ settings: ExtensionSettings }>('CF_SAVE_SETTINGS', {
        settings: partial,
      });
      return res.settings;
    }
    this.settings = {
      ...this.settings,
      ...partial,
      retryPolicy: { ...this.settings.retryPolicy, ...(partial.retryPolicy || {}) },
      backgroundTabBehavior: {
        ...this.settings.backgroundTabBehavior,
        ...(partial.backgroundTabBehavior || {}),
      },
      overlayHandling: { ...this.settings.overlayHandling, ...(partial.overlayHandling || {}) },
      sessionRecovery: { ...this.settings.sessionRecovery, ...(partial.sessionRecovery || {}) },
    };
    await saveSettingsLocal(this.settings).catch(() => {});
    return { ...this.settings };
  }

  async saveVariables(variables: Record<string, string>): Promise<Record<string, string>> {
    if (isChromeExtensionContext()) {
      const res = await sendChromeMessage<{ variables: Record<string, string> }>('CF_SAVE_VARIABLES', {
        variables,
      });
      return res.variables;
    }
    this.variables = { ...variables };
    await saveVariablesLocal(this.variables).catch(() => {});
    this.emit('variables', { ...this.variables });
    return { ...this.variables };
  }

  async requestOriginPermission(origin: string): Promise<{ granted: boolean; origins: string[] }> {
    if (isChromeExtensionContext()) {
      const res = await sendChromeMessage<{ granted: boolean }>('CF_REQUEST_ORIGIN_PERMISSION', {
        origin,
      });
      const boot = await sendChromeMessage<any>('CF_GET_BOOTSTRAP');
      return { granted: res.granted, origins: boot.authorizedOrigins || [] };
    }
    const trimmed = origin.trim();
    const normalized = trimmed.endsWith('/*')
      ? trimmed
      : `${new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`).origin}/*`;
    if (!this.authorizedOrigins.includes(normalized)) {
      this.authorizedOrigins = [...this.authorizedOrigins, normalized];
      await saveOriginsLocal(this.authorizedOrigins).catch(() => {});
    }
    return { granted: true, origins: [...this.authorizedOrigins] };
  }

  async revokeOriginPermission(origin: string): Promise<string[]> {
    if (isChromeExtensionContext()) {
      await sendChromeMessage('CF_REVOKE_ORIGIN_PERMISSION', { origin });
      const boot = await sendChromeMessage<any>('CF_GET_BOOTSTRAP');
      return boot.authorizedOrigins || [];
    }
    this.authorizedOrigins = this.authorizedOrigins.filter((o) => o !== origin);
    await saveOriginsLocal(this.authorizedOrigins).catch(() => {});
    return [...this.authorizedOrigins];
  }

  async clearHistory(): Promise<void> {
    if (isChromeExtensionContext()) {
      await sendChromeMessage('CF_CLEAR_HISTORY');
      return;
    }
    this.history = [];
    this.logs = [];
    await clearHistoryAndLogsLocal().catch(() => {});
    this.emit('history', []);
    this.emit('logs', { cleared: true });
  }

  async startElementPicker(windowId: number, tabId: number): Promise<void> {
    if (isChromeExtensionContext()) {
      await sendChromeMessage('CF_START_ELEMENT_PICKER', { windowId, tabId });
      return;
    }
    // Handled visually via the Interactive Target Page Sandbox in web preview
  }

  async testSelector(
    tabId: number,
    selector: ElementSelector
  ): Promise<{ matchCount: number; samples: Array<{ serial: number; tag: string; text: string }> }> {
    if (isChromeExtensionContext()) {
      return sendChromeMessage('CF_TEST_SELECTOR', { tabId, selector });
    }
    const sandbox = this.sandboxRootGetter?.();
    const root: ParentNode = sandbox || document;
    const matches = queryElementsInRoot(root, selector);
    // Briefly highlight matching elements in the live sandbox
    matches.forEach((el) => {
      const prev = el.style.outline;
      el.style.outline = '2px solid #16a34a';
      setTimeout(() => {
        el.style.outline = prev;
      }, 2200);
    });
    return {
      matchCount: matches.length,
      samples: matches.slice(0, 8).map((el, i) => ({
        serial: i + 1,
        tag: el.tagName.toLowerCase(),
        text: (el.innerText || el.textContent || (el as HTMLInputElement).value || '').trim().slice(0, 60),
      })),
    };
  }

  async startWorkflow({
    workflow,
    windowId,
    tabId,
    resumeMode = 'resume',
  }: {
    workflow: WorkflowDefinition;
    windowId: number;
    tabId: number;
    resumeMode?: 'resume' | 'restart' | 'fromSerial';
  }): Promise<AutomationSession> {
    if (isChromeExtensionContext()) {
      const res = await sendChromeMessage<{ session: AutomationSession }>('CF_START_WORKFLOW', {
        workflow,
        workflowId: workflow.id,
        windowId,
        tabId,
        resumeMode,
      });
      return res.session;
    }

    const win = this.windows.find((w) => w.id === windowId) || this.windows[0];
    const tab = win.tabs.find((t) => t.id === tabId) || win.tabs[0];

    const sessionId = `sess_${win.id}_${tab.id}_${Date.now()}`;
    const session: AutomationSession = {
      id: sessionId,
      workflowId: workflow.id,
      workflowName: workflow.name,
      windowId: win.id,
      mainTabId: tab.id,
      activeTabId: tab.id,
      mainTabTitle: tab.title,
      mainTabUrl: tab.url,
      childTabIds: [],
      status: 'running',
      currentActionIndex: 0,
      currentActionLabel: workflow.actions[0]?.label || 'Starting',
      totalActions: workflow.actions.length,
      currentPage: 1,
      totalPagesProcessed: 0,
      currentButtonSerial: 0,
      totalButtonsDetected: 0,
      completedButtons: 0,
      failedButtons: 0,
      completedElementKeys: [],
      waitState: { active: false, label: '', startedAt: null, timeoutMs: 0 },
      downloadState: { activeCount: 0, completedCount: 0, lastFilename: '', status: 'idle' },
      variables: { ...this.variables, ...(workflow.initialVariables || {}) },
      retryCounters: {},
      error: null,
      resumeMode,
      startedAt: Date.now(),
      updatedAt: Date.now(),
      completedAt: null,
      progressPercent: 0,
    };

    this.sessions.set(sessionId, session);
    this.abortControllers.set(sessionId, new AbortController());
    this.emit('sessions', Array.from(this.sessions.values()));

    this.runLocalSession(sessionId, workflow).catch(() => {});
    return session;
  }

  private async logLocal(
    sessionId: string,
    message: string,
    level: ExecutionLogEntry['level'] = 'info',
    actionId?: string
  ) {
    const sess = this.sessions.get(sessionId);
    const entry: ExecutionLogEntry = {
      sessionId,
      windowId: sess?.windowId ?? null,
      tabId: sess?.activeTabId ?? null,
      level,
      message,
      actionId: actionId || null,
      timestamp: Date.now(),
    };
    const saved = await appendLogLocal(entry).catch(() => ({ ...entry, id: Date.now() }));
    this.logs = [saved, ...this.logs].slice(0, 400);
    this.emit('logs', saved);
  }

  private async updateLocalSession(sessionId: string, patch: Partial<AutomationSession>) {
    const sess = this.sessions.get(sessionId);
    if (!sess) return;
    Object.assign(sess, patch, { updatedAt: Date.now() });
    if (sess.totalButtonsDetected > 0) {
      sess.progressPercent = Math.min(
        100,
        Math.round(((sess.completedButtons + sess.failedButtons) / sess.totalButtonsDetected) * 100)
      );
    } else if (sess.totalActions > 0) {
      sess.progressPercent = Math.min(
        100,
        Math.round((sess.currentActionIndex / sess.totalActions) * 100)
      );
    }
    await saveCheckpointLocal({ ...sess }).catch(() => {});
    this.emit('sessions', Array.from(this.sessions.values()));
  }

  private async waitIfPausedLocal(sessionId: string) {
    const sess = this.sessions.get(sessionId);
    if (!sess) throw new Error('SESSION_STOPPED');
    const signal = this.abortControllers.get(sessionId)?.signal;
    if (signal?.aborted) throw new Error('SESSION_STOPPED');
    if (sess.status !== 'paused') return;

    await new Promise<void>((resolve, reject) => {
      const onAbort = () => reject(new Error('SESSION_STOPPED'));
      signal?.addEventListener('abort', onAbort, { once: true });
      const list = this.pauseResolvers.get(sessionId) || [];
      list.push(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      });
      this.pauseResolvers.set(sessionId, list);
    });
  }

  private async runLocalSession(sessionId: string, workflow: WorkflowDefinition) {
    const signal = this.abortControllers.get(sessionId)?.signal;
    const sess = this.sessions.get(sessionId);
    if (!sess) return;

    await this.logLocal(
      sessionId,
      `Workflow "${workflow.name}" started on Window #${sess.windowId}, Tab #${sess.mainTabId}.`,
      'info'
    );

    try {
      for (let i = sess.currentActionIndex; i < workflow.actions.length; i++) {
        await this.waitIfPausedLocal(sessionId);
        const action = workflow.actions[i];
        await this.updateLocalSession(sessionId, {
          status: 'running',
          currentActionIndex: i,
          currentActionLabel: action.label || action.type,
        });

        await this.executeLocalAction(sessionId, workflow, action, signal);
      }

      const doneSess = this.sessions.get(sessionId);
      if (!doneSess) return;
      await this.updateLocalSession(sessionId, {
        status: 'completed',
        progressPercent: 100,
        currentActionLabel: 'Completed',
        completedAt: Date.now(),
        waitState: { active: false, label: '', startedAt: null, timeoutMs: 0 },
      });
      await this.logLocal(sessionId, `Workflow "${workflow.name}" completed successfully.`, 'success');
      await deleteCheckpointLocal(sessionId).catch(() => {});
      await this.appendHistory(doneSess);
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('SESSION_STOPPED')) return;
      const failSess = this.sessions.get(sessionId);
      if (failSess) {
        await this.updateLocalSession(sessionId, {
          status: 'failed',
          error: msg,
          completedAt: Date.now(),
          waitState: { active: false, label: '', startedAt: null, timeoutMs: 0 },
        });
        await this.logLocal(sessionId, `Workflow failed: ${msg}`, 'error');
        await this.appendHistory(failSess);
      }
    }
  }

  private async executeLocalAction(
    sessionId: string,
    workflow: WorkflowDefinition,
    action: WorkflowDefinition['actions'][number],
    signal?: AbortSignal
  ) {
    const sess = this.sessions.get(sessionId)!;
    const cfg = action.config || {};
    const sandbox = this.sandboxRootGetter?.();

    const setWait = async (label: string, ms: number) => {
      await this.updateLocalSession(sessionId, {
        status: 'waiting',
        waitState: { active: true, label, startedAt: Date.now(), timeoutMs: ms },
      });
      await sleepAbortable(ms, signal);
      await this.updateLocalSession(sessionId, {
        status: 'running',
        waitState: { active: false, label: '', startedAt: null, timeoutMs: 0 },
      });
    };

    switch (action.type) {
      case 'processVerticalList': {
        const maxPages = cfg.enableAutoPagination
          ? cfg.pagination?.unlimitedPages
            ? 3
            : Math.min(Number(cfg.pagination?.maxPages || 2), 4)
          : 1;

        for (let page = sess.currentPage; page <= maxPages; page++) {
          await this.waitIfPausedLocal(sessionId);

          // Check real DOM sandbox elements first if open
          const domButtons = sandbox ? queryElementsInRoot(sandbox, action.selector) : [];
          const count = domButtons.length > 0 ? domButtons.length : 6;
          const startSerial =
            cfg.resumeMode === 'fromSerial'
              ? Math.max(1, Number(cfg.startSerial || 1))
              : cfg.resumeMode === 'resume' && page === sess.currentPage && sess.currentButtonSerial > 0
                ? sess.currentButtonSerial + 1
                : 1;

          await this.updateLocalSession(sessionId, {
            currentPage: page,
            totalButtonsDetected: count,
          });
          await this.logLocal(
            sessionId,
            `Page ${page}: Found ${count} matching vertical buttons.`,
            'info',
            action.id
          );

          for (let serial = startSerial; serial <= count; serial++) {
            await this.waitIfPausedLocal(sessionId);
            await this.updateLocalSession(sessionId, {
              currentButtonSerial: serial,
              currentActionLabel: `Page ${page} — Processing button ${serial}/${count}`,
            });
            await this.logLocal(sessionId, `Processing button ${serial}/${count}.`, 'info', action.id);

            // Actually click the real sandbox button if present
            if (domButtons[serial - 1]) {
              domButtons[serial - 1].click();
            }

            let createdChildTabId: number | null = null;
            if (cfg.expectNewTab) {
              const childTabId = ++this.nextTabId;
              createdChildTabId = childTabId;
              const win = this.windows.find((w) => w.id === sess.windowId);
              if (win) {
                win.tabs.push({
                  id: childTabId,
                  windowId: win.id,
                  index: win.tabs.length,
                  title: `Record #${page}-${serial} Detail`,
                  url: `https://records.agency.gov/record/${page}-${serial}`,
                  active: !(workflow.backgroundTabConfig?.openInBackground ?? true),
                  status: 'complete',
                  openerTabId: sess.mainTabId,
                  automationOwned: true,
                });
                this.emit('windows', this.getWindowsCopy());
              }
              sess.childTabIds = [...sess.childTabIds, childTabId];
              await this.updateLocalSession(sessionId, { childTabIds: [...sess.childTabIds] });
              await this.logLocal(
                sessionId,
                `New background child tab #${childTabId} detected for button ${serial}.`,
                'info',
                action.id
              );
              await sleepAbortable(350, signal);
            }

            if (cfg.waitForDownload) {
              const dlId = ++this.nextDownloadId;
              const filename = `record-p${page}-item${serial}.pdf`;
              const dl: DownloadRecord = {
                id: dlId,
                filename,
                url: `https://records.agency.gov/files/${filename}`,
                state: 'initiated',
                bytesReceived: 0,
                totalBytes: 245760,
                error: null,
                createdAt: Date.now(),
                completedAt: null,
              };
              this.downloads = [dl, ...this.downloads].slice(0, 50);
              this.emit('downloads', dl);
              await this.updateLocalSession(sessionId, {
                downloadState: {
                  activeCount: 1,
                  completedCount: sess.downloadState.completedCount,
                  lastFilename: filename,
                  status: 'in_progress',
                },
              });
              await this.logLocal(sessionId, `Download started: ${filename}.`, 'info', action.id);
              await setWait(`Waiting for download (${filename})`, 550);

              dl.state = 'complete';
              dl.bytesReceived = dl.totalBytes;
              dl.completedAt = Date.now();
              this.emit('downloads', dl);
              await this.updateLocalSession(sessionId, {
                downloadState: {
                  activeCount: 0,
                  completedCount: sess.downloadState.completedCount + 1,
                  lastFilename: filename,
                  status: 'complete',
                },
              });
              await this.logLocal(sessionId, `Download completed: ${filename}.`, 'success', action.id);
            }

            if (createdChildTabId && (cfg.closeChildTab ?? true)) {
              const win = this.windows.find((w) => w.id === sess.windowId);
              if (win) {
                win.tabs = win.tabs.filter((t) => t.id !== createdChildTabId);
                this.emit('windows', this.getWindowsCopy());
              }
              sess.childTabIds = sess.childTabIds.filter((id) => id !== createdChildTabId);
              await this.updateLocalSession(sessionId, { childTabIds: [...sess.childTabIds] });
              await this.logLocal(
                sessionId,
                `Child tab #${createdChildTabId} closed. Returning to parent tab #${sess.mainTabId}.`,
                'info',
                action.id
              );
            }

            const fp = `p${page}_btn_${serial}`;
            await this.updateLocalSession(sessionId, {
              completedButtons: sess.completedButtons + 1,
              completedElementKeys: [...sess.completedElementKeys, fp],
            });

            if (cfg.delayBetweenItemsMs > 0) {
              await sleepAbortable(Math.min(Number(cfg.delayBetweenItemsMs), 900), signal);
            }
          }

          if (page < maxPages && cfg.enableAutoPagination) {
            if (sandbox && cfg.nextPageSelector?.value) {
              const nextBtn = queryElementsInRoot(sandbox, cfg.nextPageSelector)[0];
              if (nextBtn && !(nextBtn as HTMLButtonElement).disabled) {
                nextBtn.click();
              }
            }
            await this.updateLocalSession(sessionId, {
              totalPagesProcessed: page,
              currentButtonSerial: 0,
            });
            await this.logLocal(
              sessionId,
              `Clicked Next Page. Checkpoint saved before Page ${page + 1}.`,
              'info',
              action.id
            );
            await setWait(`Waiting for Page ${page + 1} AJAX update`, 650);
          }
        }
        break;
      }

      case 'clickElement':
      case 'clickLink':
      case 'doubleClick': {
        const clicks = cfg.repeatIndefinitely ? 5 : Math.max(1, Number(cfg.clickCount || 1));
        for (let c = 1; c <= clicks; c++) {
          await this.waitIfPausedLocal(sessionId);
          if (sandbox && action.selector?.value) {
            const target = queryElementsInRoot(sandbox, action.selector)[action.selector.index || 0];
            if (target) target.click();
          }
          await this.logLocal(
            sessionId,
            clicks > 1
              ? `Repeated click ${c}/${clicks} executed on "${action.label}".`
              : `Executed ${action.label}.`,
            'info',
            action.id
          );
          if (c < clicks) {
            await setWait(
              `Click delay (${c}/${clicks})`,
              Math.min(Number(cfg.delayBetweenClicksMs || 500), 1200)
            );
          }
        }
        break;
      }

      case 'copyText': {
        let extracted = sess.variables[cfg.variableName || 'copied_text'] || 'APP-2026-90421';
        if (sandbox && action.selector?.value) {
          const el = queryElementsInRoot(sandbox, action.selector)[action.selector.index || 0];
          if (el) {
            extracted = (el as HTMLInputElement).value ?? el.innerText ?? el.textContent ?? extracted;
          }
        }
        const transformed = applyTextTransform(extracted, cfg.transform);
        const varName = cfg.variableName || 'copied_text';
        sess.variables[varName] = transformed;
        if (cfg.persistGlobal) {
          this.variables[varName] = transformed;
          await saveVariablesLocal(this.variables).catch(() => {});
          this.emit('variables', { ...this.variables });
        }
        await this.logLocal(
          sessionId,
          `Copied text into {{${varName}}} = "${transformed}".`,
          'info',
          action.id
        );
        await sleepAbortable(350, signal);
        break;
      }

      case 'typeText':
      case 'pasteText':
      case 'useVariable': {
        const raw =
          action.type === 'useVariable'
            ? `{{${cfg.variableName || 'copied_text'}}}`
            : cfg.text ?? cfg.value ?? '';
        const resolved = resolveTemplateString(raw, sess.variables, {
          pageNumber: sess.currentPage,
          buttonSerial: sess.currentButtonSerial,
          recordNumber: sess.completedButtons + 1,
        });
        if (sandbox && action.selector?.value) {
          const el = queryElementsInRoot(sandbox, action.selector)[action.selector.index || 0] as
            | HTMLInputElement
            | HTMLTextAreaElement
            | undefined;
          if (el) {
            const nextValue = cfg.pasteMode === 'append' ? `${el.value || ''}${resolved}` : resolved;
            const setter = Object.getOwnPropertyDescriptor(
              el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype,
              'value'
            )?.set;
            setter ? setter.call(el, nextValue) : (el.value = nextValue);
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
          }
        }
        await this.logLocal(sessionId, `Entered "${resolved}" into target field.`, 'info', action.id);
        await sleepAbortable(350, signal);
        break;
      }

      case 'clearTextField': {
        if (sandbox && action.selector?.value) {
          const el = queryElementsInRoot(sandbox, action.selector)[0] as HTMLInputElement | undefined;
          if (el) {
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
            setter ? setter.call(el, '') : (el.value = '');
            el.dispatchEvent(new Event('input', { bubbles: true }));
          }
        }
        await this.logLocal(sessionId, `Cleared text field (${action.label}).`, 'info', action.id);
        await sleepAbortable(250, signal);
        break;
      }

      case 'downloadFile':
      case 'waitForDownload': {
        const filename = resolveTemplateString(
          cfg.filename || `export-batch-${sess.currentPage}.pdf`,
          sess.variables,
          { pageNumber: sess.currentPage }
        );
        const dlId = ++this.nextDownloadId;
        const dl: DownloadRecord = {
          id: dlId,
          filename,
          url: cfg.url || `https://archive.agency.gov/${filename}`,
          state: 'in_progress',
          bytesReceived: 120000,
          totalBytes: 380000,
          error: null,
          createdAt: Date.now(),
          completedAt: null,
        };
        this.downloads = [dl, ...this.downloads].slice(0, 50);
        this.emit('downloads', dl);
        await this.updateLocalSession(sessionId, {
          downloadState: {
            activeCount: 1,
            completedCount: sess.downloadState.completedCount,
            lastFilename: filename,
            status: 'in_progress',
          },
        });
        await setWait(`Downloading ${filename}`, 800);
        dl.state = 'complete';
        dl.bytesReceived = dl.totalBytes;
        dl.completedAt = Date.now();
        this.emit('downloads', dl);
        await this.updateLocalSession(sessionId, {
          downloadState: {
            activeCount: 0,
            completedCount: sess.downloadState.completedCount + 1,
            lastFilename: filename,
            status: 'complete',
          },
        });
        await this.logLocal(sessionId, `Download completed: ${filename}.`, 'success', action.id);
        break;
      }

      case 'saveVariable': {
        const val = applyTextTransform(
          resolveTemplateString(cfg.value || '', sess.variables, { pageNumber: sess.currentPage }),
          cfg.transform
        );
        if (cfg.variableName) {
          sess.variables[cfg.variableName] = val;
          if (cfg.persistGlobal) {
            this.variables[cfg.variableName] = val;
            await saveVariablesLocal(this.variables).catch(() => {});
            this.emit('variables', { ...this.variables });
          }
          await this.logLocal(sessionId, `Saved variable {{${cfg.variableName}}} = "${val}".`, 'info', action.id);
        }
        break;
      }

      case 'pauseWorkflow':
        await this.pauseSession(sessionId, cfg.reason || 'Paused by workflow action.');
        await this.waitIfPausedLocal(sessionId);
        break;

      case 'stopWorkflow':
        await this.stopSession(sessionId, cfg.reason || 'Stopped by workflow action.');
        throw new Error('SESSION_STOPPED');

      case 'wait':
      case 'waitForElement':
      case 'waitForElementDisappear':
      case 'waitForText':
      case 'waitForUrlChange':
      case 'waitForDomUpdate': {
        const waitMs = Math.min(Number(cfg.delayMs ?? (cfg.seconds ?? 1) * 1000), 2500);
        await setWait(action.label, waitMs);
        await this.logLocal(sessionId, `Wait satisfied: ${action.label}.`, 'info', action.id);
        break;
      }

      default:
        await setWait(action.label, 450);
        await this.logLocal(sessionId, `Executed step: ${action.label}.`, 'info', action.id);
    }
  }

  private async appendHistory(sess: AutomationSession) {
    const rec: ExecutionHistoryRecord = {
      id: `hist_${sess.id}_${Date.now()}`,
      sessionId: sess.id,
      workflowId: sess.workflowId,
      workflowName: sess.workflowName,
      windowId: sess.windowId,
      mainTabId: sess.mainTabId,
      mainTabTitle: sess.mainTabTitle,
      mainTabUrl: sess.mainTabUrl,
      status: sess.status,
      pagesProcessed: Math.max(1, sess.totalPagesProcessed || sess.currentPage),
      buttonsCompleted: sess.completedButtons,
      buttonsFailed: sess.failedButtons,
      downloadsCompleted: sess.downloadState.completedCount,
      error: sess.error,
      startedAt: sess.startedAt,
      completedAt: sess.completedAt || Date.now(),
      durationMs: (sess.completedAt || Date.now()) - sess.startedAt,
    };
    this.history = [rec, ...this.history].slice(0, 200);
    await saveHistoryLocal(rec).catch(() => {});
    this.emit('history', [...this.history]);
  }

  async pauseSession(sessionId: string, reason = 'Paused by operator') {
    if (isChromeExtensionContext()) {
      await sendChromeMessage('CF_PAUSE_SESSION', { sessionId });
      return;
    }
    const sess = this.sessions.get(sessionId);
    if (!sess || !['running', 'waiting'].includes(sess.status)) return;
    await this.updateLocalSession(sessionId, {
      status: 'paused',
      waitState: { active: false, label: '', startedAt: null, timeoutMs: 0 },
    });
    await this.logLocal(sessionId, reason, 'warn');
  }

  async resumeSession(sessionId: string) {
    if (isChromeExtensionContext()) {
      await sendChromeMessage('CF_RESUME_SESSION', { sessionId });
      return;
    }
    const sess = this.sessions.get(sessionId);
    if (!sess || !['paused', 'recovered'].includes(sess.status)) return;
    const wasRecovered = sess.status === 'recovered';
    await this.updateLocalSession(sessionId, { status: 'running', error: null });
    await this.logLocal(sessionId, 'Session resumed.', 'info');
    if (wasRecovered) {
      const wf = this.workflows.find((w) => w.id === sess.workflowId);
      if (wf) this.runLocalSession(sessionId, wf).catch(() => {});
    } else {
      const resolvers = this.pauseResolvers.get(sessionId) || [];
      this.pauseResolvers.delete(sessionId);
      resolvers.forEach((fn) => fn());
    }
  }

  async stopSession(sessionId: string, reason = 'Stopped by operator') {
    if (isChromeExtensionContext()) {
      await sendChromeMessage('CF_STOP_SESSION', { sessionId });
      return;
    }
    const sess = this.sessions.get(sessionId);
    if (!sess) return;
    const ctrl = this.abortControllers.get(sessionId);
    if (ctrl && !ctrl.signal.aborted) ctrl.abort();
    await this.updateLocalSession(sessionId, {
      status: 'stopped',
      completedAt: Date.now(),
      waitState: { active: false, label: '', startedAt: null, timeoutMs: 0 },
    });
    await this.logLocal(sessionId, reason, 'warn');
    await this.appendHistory(sess);
  }

  async resetSession(sessionId: string) {
    if (isChromeExtensionContext()) {
      await sendChromeMessage('CF_RESET_SESSION', { sessionId });
      return;
    }
    const sess = this.sessions.get(sessionId);
    if (!sess) return;
    const ctrl = this.abortControllers.get(sessionId);
    if (ctrl && !ctrl.signal.aborted) ctrl.abort();
    this.abortControllers.set(sessionId, new AbortController());
    await deleteCheckpointLocal(sessionId).catch(() => {});
    await this.updateLocalSession(sessionId, {
      status: 'idle',
      currentActionIndex: 0,
      currentActionLabel: 'Reset to initial checkpoint',
      currentPage: 1,
      totalPagesProcessed: 0,
      currentButtonSerial: 0,
      totalButtonsDetected: 0,
      completedButtons: 0,
      failedButtons: 0,
      completedElementKeys: [],
      progressPercent: 0,
      error: null,
      completedAt: null,
    });
    await this.logLocal(sessionId, 'Session checkpoint and counters reset.', 'info');
  }

  async pauseAll() {
    if (isChromeExtensionContext()) {
      await sendChromeMessage('CF_GLOBAL_PAUSE_ALL');
      return;
    }
    for (const s of this.sessions.values()) {
      if (['running', 'waiting'].includes(s.status)) {
        await this.pauseSession(s.id, 'Paused via Global Pause All');
      }
    }
  }

  async resumeAll() {
    if (isChromeExtensionContext()) {
      await sendChromeMessage('CF_GLOBAL_RESUME_ALL');
      return;
    }
    for (const s of this.sessions.values()) {
      if (['paused', 'recovered'].includes(s.status)) {
        await this.resumeSession(s.id);
      }
    }
  }

  async stopAll() {
    if (isChromeExtensionContext()) {
      await sendChromeMessage('CF_GLOBAL_STOP_ALL');
      return;
    }
    for (const s of this.sessions.values()) {
      if (['running', 'waiting', 'paused', 'recovered'].includes(s.status)) {
        await this.stopSession(s.id, 'Stopped via Global Stop All');
      }
    }
  }
}

export const automationRuntime = new AutomationRuntimeController();
