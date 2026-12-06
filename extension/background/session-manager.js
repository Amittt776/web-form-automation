/**
 * Session Manager: maintains strictly isolated automation sessions keyed by sessionId
 * and bound to explicit Chrome windowId and mainTabId. Stopping or pausing one session
 * never affects any other session.
 */

import {
  appendLog,
  deleteCheckpoint,
  saveCheckpoint,
  saveExecutionHistory,
} from '../storage/database.js';
import { getSettings, persistSessionsSnapshot } from '../storage/settings.js';

export class SessionManager {
  constructor({ tabManager, windowManager, downloadManager, onStateChange }) {
    this.tabManager = tabManager;
    this.windowManager = windowManager;
    this.downloadManager = downloadManager;
    this.onStateChange = onStateChange || (() => {});
    this.sessions = new Map(); // sessionId -> SessionObject
    this.abortControllers = new Map(); // sessionId -> AbortController
    this.pauseResolvers = new Map(); // sessionId -> Function[]
  }

  createSession({ workflow, windowId, mainTabId, mainTabTitle = '', mainTabUrl = '', resumeMode = 'resume' }) {
    const sessionId = `sess_${windowId}_${mainTabId}_${Date.now()}`;
    const session = {
      id: sessionId,
      workflowId: workflow.id,
      workflowName: workflow.name,
      workflow,
      windowId,
      mainTabId,
      activeTabId: mainTabId,
      mainTabTitle,
      mainTabUrl,
      childTabIds: [],
      status: 'idle', // 'idle' | 'running' | 'paused' | 'waiting' | 'completed' | 'failed' | 'stopped' | 'recovered'
      currentActionIndex: 0,
      currentActionLabel: 'Initializing',
      totalActions: workflow.actions?.length || 0,
      currentPage: 1,
      totalPagesProcessed: 0,
      currentButtonSerial: 0,
      totalButtonsDetected: 0,
      completedButtons: 0,
      failedButtons: 0,
      completedElementKeys: [],
      processedPageFingerprints: [],
      waitState: {
        active: false,
        label: '',
        startedAt: null,
        timeoutMs: 0,
      },
      downloadState: {
        activeCount: 0,
        completedCount: 0,
        lastFilename: '',
        status: 'idle',
      },
      variables: { ...(workflow.initialVariables || {}) },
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
    this.persistAll();
    this.emitChange();
    return session;
  }

  getSession(sessionId) {
    return this.sessions.get(sessionId) || null;
  }

  getAllSessions() {
    return Array.from(this.sessions.values());
  }

  getSessionsByWindow(windowId) {
    return this.getAllSessions().filter((s) => s.windowId === windowId);
  }

  getSignal(sessionId) {
    return this.abortControllers.get(sessionId)?.signal;
  }

  async log(sessionId, message, level = 'info', actionId = null) {
    const session = this.sessions.get(sessionId);
    const entry = {
      sessionId,
      windowId: session?.windowId ?? null,
      tabId: session?.activeTabId ?? null,
      level,
      message,
      actionId,
      timestamp: Date.now(),
    };
    await appendLog(entry).catch(() => {});
    this.onStateChange({ type: 'CF_LOG_ENTRY', entry });
  }

  async updateSession(sessionId, patch, saveCp = true) {
    const session = this.sessions.get(sessionId);
    if (!session) return null;
    Object.assign(session, patch, { updatedAt: Date.now() });

    // Compute child tabs owned by this session
    session.childTabIds = this.tabManager
      .getChildTabsForSession(sessionId)
      .map((item) => item.tabId);

    // Compute progress cleanly
    if (session.totalButtonsDetected > 0) {
      session.progressPercent = Math.min(
        100,
        Math.round(((session.completedButtons + session.failedButtons) / session.totalButtonsDetected) * 100)
      );
    } else if (session.totalActions > 0) {
      session.progressPercent = Math.min(
        100,
        Math.round((session.currentActionIndex / session.totalActions) * 100)
      );
    }

    if (saveCp) {
      await this.persistCheckpoint(session);
    }
    this.persistAll();
    this.emitChange();
    return session;
  }

  async persistCheckpoint(session) {
    const checkpoint = {
      sessionId: session.id,
      workflowId: session.workflowId,
      workflowName: session.workflowName,
      workflow: session.workflow,
      windowId: session.windowId,
      mainTabId: session.mainTabId,
      activeTabId: session.activeTabId,
      childTabIds: session.childTabIds,
      ownedTabsSnapshot: this.tabManager.serializeOwnedTabs(),
      status: session.status,
      currentActionIndex: session.currentActionIndex,
      currentActionLabel: session.currentActionLabel,
      currentPage: session.currentPage,
      totalPagesProcessed: session.totalPagesProcessed,
      currentButtonSerial: session.currentButtonSerial,
      totalButtonsDetected: session.totalButtonsDetected,
      completedButtons: session.completedButtons,
      failedButtons: session.failedButtons,
      completedElementKeys: session.completedElementKeys,
      processedPageFingerprints: session.processedPageFingerprints,
      variables: session.variables,
      retryCounters: session.retryCounters,
      startedAt: session.startedAt,
    };
    await saveCheckpoint(checkpoint).catch(() => {});
  }

  async persistAll() {
    const obj = {};
    for (const [id, session] of this.sessions.entries()) {
      obj[id] = {
        ...session,
        workflow: undefined, // Full workflow is stored in IndexedDB checkpoint to stay within chrome.storage quotas
      };
    }
    await persistSessionsSnapshot(obj).catch(() => {});
  }

  async waitIfPaused(sessionId) {
    const session = this.sessions.get(sessionId);
    if (!session) throw new Error('SESSION_NOT_FOUND');

    const signal = this.getSignal(sessionId);
    if (signal?.aborted) {
      throw new Error('SESSION_STOPPED');
    }

    if (session.status !== 'paused') return;

    await new Promise((resolve, reject) => {
      const onAbort = () => reject(new Error('SESSION_STOPPED'));
      signal?.addEventListener('abort', onAbort, { once: true });

      const resolvers = this.pauseResolvers.get(sessionId) || [];
      resolvers.push(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      });
      this.pauseResolvers.set(sessionId, resolvers);
    });
  }

  async pauseSession(sessionId, reason = 'Paused by user') {
    const session = this.sessions.get(sessionId);
    if (!session || !['running', 'waiting'].includes(session.status)) return session;
    await this.updateSession(sessionId, {
      status: 'paused',
      waitState: { active: false, label: '', startedAt: null, timeoutMs: 0 },
    });
    await this.log(sessionId, reason, 'warn');
    return session;
  }

  async resumeSession(sessionId) {
    const session = this.sessions.get(sessionId);
    if (!session || !['paused', 'recovered'].includes(session.status)) return session;
    await this.updateSession(sessionId, { status: 'running', error: null });
    await this.log(sessionId, 'Workflow resumed.', 'info');
    const resolvers = this.pauseResolvers.get(sessionId) || [];
    this.pauseResolvers.delete(sessionId);
    resolvers.forEach((fn) => fn());
    return session;
  }

  async stopSession(sessionId, reason = 'Stopped by user') {
    const session = this.sessions.get(sessionId);
    if (!session) return null;
    const ctrl = this.abortControllers.get(sessionId);
    if (ctrl && !ctrl.signal.aborted) {
      ctrl.abort();
    }
    await this.updateSession(sessionId, {
      status: 'stopped',
      completedAt: Date.now(),
      waitState: { active: false, label: '', startedAt: null, timeoutMs: 0 },
    });
    await this.log(sessionId, reason, 'warn');
    await this.recordHistory(session);
    return session;
  }

  async resetSession(sessionId) {
    const session = this.sessions.get(sessionId);
    if (!session) return null;
    const ctrl = this.abortControllers.get(sessionId);
    if (ctrl && !ctrl.signal.aborted) {
      ctrl.abort();
    }
    this.abortControllers.set(sessionId, new AbortController());
    await deleteCheckpoint(sessionId).catch(() => {});
    await this.updateSession(sessionId, {
      status: 'idle',
      currentActionIndex: 0,
      currentActionLabel: 'Reset to start',
      currentPage: 1,
      totalPagesProcessed: 0,
      currentButtonSerial: 0,
      totalButtonsDetected: 0,
      completedButtons: 0,
      failedButtons: 0,
      completedElementKeys: [],
      processedPageFingerprints: [],
      retryCounters: {},
      error: null,
      progressPercent: 0,
      completedAt: null,
    });
    await this.log(sessionId, 'Session checkpoint and counters reset.', 'info');
    return session;
  }

  async markCompleted(sessionId) {
    const session = this.sessions.get(sessionId);
    if (!session) return null;
    await this.updateSession(sessionId, {
      status: 'completed',
      progressPercent: 100,
      completedAt: Date.now(),
      currentActionLabel: 'Completed',
      waitState: { active: false, label: '', startedAt: null, timeoutMs: 0 },
    });
    await this.log(sessionId, 'Workflow completed successfully.', 'success');
    await this.recordHistory(session);
    await deleteCheckpoint(sessionId).catch(() => {});
    return session;
  }

  async markFailed(sessionId, err) {
    const session = this.sessions.get(sessionId);
    if (!session) return null;
    const message = err instanceof Error ? err.message : String(err);
    await this.updateSession(sessionId, {
      status: 'failed',
      error: message,
      completedAt: Date.now(),
      waitState: { active: false, label: '', startedAt: null, timeoutMs: 0 },
    });
    await this.log(sessionId, `Workflow failed: ${message}`, 'error');
    await this.recordHistory(session);
    return session;
  }

  async recordHistory(session) {
    const record = {
      id: `hist_${session.id}_${Date.now()}`,
      sessionId: session.id,
      workflowId: session.workflowId,
      workflowName: session.workflowName,
      windowId: session.windowId,
      mainTabId: session.mainTabId,
      mainTabTitle: session.mainTabTitle,
      mainTabUrl: session.mainTabUrl,
      status: session.status,
      pagesProcessed: session.totalPagesProcessed || session.currentPage,
      buttonsCompleted: session.completedButtons,
      buttonsFailed: session.failedButtons,
      downloadsCompleted: session.downloadState?.completedCount || 0,
      error: session.error,
      startedAt: session.startedAt,
      completedAt: session.completedAt || Date.now(),
      durationMs: (session.completedAt || Date.now()) - session.startedAt,
    };
    await saveExecutionHistory(record).catch(() => {});
  }

  async pauseAll() {
    for (const s of this.sessions.values()) {
      if (['running', 'waiting'].includes(s.status)) {
        await this.pauseSession(s.id, 'Paused via Global Pause All');
      }
    }
  }

  async resumeAll() {
    for (const s of this.sessions.values()) {
      if (['paused', 'recovered'].includes(s.status)) {
        await this.resumeSession(s.id);
      }
    }
  }

  async stopAll() {
    for (const s of this.sessions.values()) {
      if (['running', 'waiting', 'paused', 'recovered'].includes(s.status)) {
        await this.stopSession(s.id, 'Stopped via Global Stop All');
      }
    }
  }

  restoreSessionObject(checkpoint) {
    const session = {
      ...checkpoint,
      id: checkpoint.sessionId,
      totalActions: checkpoint.workflow?.actions?.length || 0,
      waitState: { active: false, label: '', startedAt: null, timeoutMs: 0 },
      downloadState: { activeCount: 0, completedCount: 0, lastFilename: '', status: 'idle' },
      error: null,
      updatedAt: Date.now(),
      completedAt: null,
      progressPercent: 0,
    };
    this.sessions.set(session.id, session);
    this.abortControllers.set(session.id, new AbortController());
    return session;
  }

  emitChange() {
    this.onStateChange({
      type: 'CF_SESSIONS_UPDATED',
      sessions: this.getAllSessions().map((s) => ({
        ...s,
        workflow: { id: s.workflowId, name: s.workflowName, actionsCount: s.totalActions },
      })),
    });
  }

  async handleTabRemoved(tabId, owned) {
    for (const session of this.sessions.values()) {
      if (session.mainTabId === tabId && ['running', 'waiting', 'paused'].includes(session.status)) {
        const settings = await getSettings();
        await this.pauseSession(
          session.id,
          `Main tab ${tabId} was closed unexpectedly. Session paused for safety (${settings.retryPolicy.defaultOnError}).`
        );
      } else if (owned && owned.sessionId === session.id) {
        await this.updateSession(session.id, {}, false);
      }
    }
  }
}
