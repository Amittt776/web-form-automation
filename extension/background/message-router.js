/**
 * Message Router: dispatches messages between Dashboard UI, Service Worker, and Content Scripts.
 */

import {
  clearExecutionHistory,
  getExecutionHistory,
  getLogsBySession,
  getRecentLogs,
} from '../storage/database.js';
import {
  deleteWorkflow,
  getAuthorizedOrigins,
  getGlobalVariables,
  getSettings,
  getWorkflows,
  requestOriginPermission,
  revokeOriginPermission,
  saveGlobalVariables,
  saveSettings,
  upsertWorkflow,
} from '../storage/settings.js';

export function registerMessageRouter({
  windowManager,
  tabManager,
  downloadManager,
  sessionManager,
  workflowEngine,
}) {
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    handleMessage(message, sender, {
      windowManager,
      tabManager,
      downloadManager,
      sessionManager,
      workflowEngine,
    })
      .then((data) => sendResponse({ ok: true, data }))
      .catch((err) => {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      });
    return true; // Async response channel
  });
}

async function handleMessage(message, sender, ctx) {
  const { windowManager, tabManager, downloadManager, sessionManager, workflowEngine } = ctx;
  const { type, payload = {} } = message || {};

  switch (type) {
    case 'CF_GET_BOOTSTRAP': {
      const [windows, workflows, settings, variables, origins, history, logs] = await Promise.all([
        windowManager.getAllWindowsWithTabs(),
        getWorkflows(),
        getSettings(),
        getGlobalVariables(),
        getAuthorizedOrigins(),
        getExecutionHistory(200),
        getRecentLogs(300),
      ]);
      return {
        windows,
        sessions: sessionManager.getAllSessions(),
        workflows,
        settings,
        variables,
        authorizedOrigins: origins,
        downloads: downloadManager.getActiveDownloads(),
        history,
        logs,
      };
    }

    case 'CF_REFRESH_WINDOWS': {
      const windows = await windowManager.getAllWindowsWithTabs();
      return { windows };
    }

    case 'CF_FOCUS_WINDOW': {
      await windowManager.focusWindow(payload.windowId);
      return { focused: true };
    }

    case 'CF_ACTIVATE_TAB': {
      await tabManager.activateTab(payload.tabId);
      return { activated: true };
    }

    case 'CF_OPEN_TAB': {
      const tab = await tabManager.openTab({
        windowId: payload.windowId,
        url: payload.url,
        openInBackground: payload.openInBackground ?? true,
        parentTabId: payload.parentTabId ?? null,
        sessionId: payload.sessionId || 'manual',
        actionId: 'manual_open',
      });
      return { tab };
    }

    case 'CF_CLOSE_AUTOMATION_TAB': {
      await tabManager.closeAutomationTab(payload.tabId);
      return { closed: true };
    }

    case 'CF_SAVE_WORKFLOW': {
      const saved = await upsertWorkflow(payload.workflow);
      return { workflow: saved, workflows: await getWorkflows() };
    }

    case 'CF_DELETE_WORKFLOW': {
      const workflows = await deleteWorkflow(payload.workflowId);
      return { workflows };
    }

    case 'CF_START_WORKFLOW': {
      const workflows = await getWorkflows();
      const workflow = payload.workflow || workflows.find((w) => w.id === payload.workflowId);
      if (!workflow) throw new Error('Workflow not found.');

      const tab = await chrome.tabs.get(payload.tabId);
      const session = sessionManager.createSession({
        workflow,
        windowId: payload.windowId ?? tab.windowId,
        mainTabId: tab.id,
        mainTabTitle: tab.title || '',
        mainTabUrl: tab.url || '',
        resumeMode: payload.resumeMode || 'resume',
      });

      // Launch asynchronously without blocking message response
      workflowEngine.runSession(session.id).catch(() => {});
      return { session };
    }

    case 'CF_PAUSE_SESSION':
      return { session: await sessionManager.pauseSession(payload.sessionId) };

    case 'CF_RESUME_SESSION': {
      const session = sessionManager.getSession(payload.sessionId);
      if (session?.status === 'recovered') {
        await sessionManager.resumeSession(payload.sessionId);
        workflowEngine.runSession(payload.sessionId, { resumingFromCheckpoint: true }).catch(() => {});
        return { session };
      }
      return { session: await sessionManager.resumeSession(payload.sessionId) };
    }

    case 'CF_STOP_SESSION':
      return { session: await sessionManager.stopSession(payload.sessionId) };

    case 'CF_RESET_SESSION':
      return { session: await sessionManager.resetSession(payload.sessionId) };

    case 'CF_GLOBAL_PAUSE_ALL':
      await sessionManager.pauseAll();
      return { ok: true };

    case 'CF_GLOBAL_RESUME_ALL':
      await sessionManager.resumeAll();
      return { ok: true };

    case 'CF_GLOBAL_STOP_ALL':
      await sessionManager.stopAll();
      return { ok: true };

    case 'CF_START_ALL_ASSIGNED': {
      const assignments = payload.assignments || [];
      const started = [];
      for (const item of assignments) {
        const workflows = await getWorkflows();
        const wf = workflows.find((w) => w.id === item.workflowId);
        if (!wf) continue;
        const tab = await chrome.tabs.get(item.tabId).catch(() => null);
        if (!tab) continue;
        const sess = sessionManager.createSession({
          workflow: wf,
          windowId: item.windowId ?? tab.windowId,
          mainTabId: tab.id,
          mainTabTitle: tab.title || '',
          mainTabUrl: tab.url || '',
        });
        workflowEngine.runSession(sess.id).catch(() => {});
        started.push(sess.id);
      }
      return { started };
    }

    case 'CF_START_ELEMENT_PICKER': {
      await tabManager.activateTab(payload.tabId);
      await windowManager.focusWindow(payload.windowId).catch(() => {});
      const res = await tabManager.sendToTab(payload.tabId, {
        type: 'CF_PICKER_START',
      });
      return res;
    }

    case 'CF_PICKER_RESULT': {
      // Forward picked element details from content script to open dashboard pages
      chrome.runtime
        .sendMessage({
          type: 'CF_PICKER_ELEMENT_CAPTURED',
          element: payload,
          tabId: sender?.tab?.id ?? null,
          windowId: sender?.tab?.windowId ?? null,
        })
        .catch(() => {});
      return { forwarded: true };
    }

    case 'CF_TEST_SELECTOR': {
      const res = await tabManager.sendToTab(payload.tabId, {
        type: 'CF_TEST_SELECTOR_IN_PAGE',
        selector: payload.selector,
      });
      return res;
    }

    case 'CF_SAVE_SETTINGS': {
      const settings = await saveSettings(payload.settings);
      return { settings };
    }

    case 'CF_SAVE_VARIABLES': {
      const variables = await saveGlobalVariables(payload.variables);
      return { variables };
    }

    case 'CF_GET_HISTORY':
      return { history: await getExecutionHistory(payload.limit || 200) };

    case 'CF_CLEAR_HISTORY':
      await clearExecutionHistory();
      return { cleared: true };

    case 'CF_GET_LOGS': {
      const logs = payload.sessionId
        ? await getLogsBySession(payload.sessionId, payload.limit || 500)
        : await getRecentLogs(payload.limit || 400);
      return { logs };
    }

    case 'CF_REQUEST_ORIGIN_PERMISSION':
      return requestOriginPermission(payload.origin);

    case 'CF_REVOKE_ORIGIN_PERMISSION':
      return revokeOriginPermission(payload.origin);

    default:
      throw new Error(`Unknown message type: ${type}`);
  }
}
