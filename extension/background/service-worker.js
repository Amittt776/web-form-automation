/**
 * Manifest V3 Service Worker Entry Point
 * Initializes multi-window managers, workflow engine, persistent recovery,
 * chrome.alarms heartbeat, and dedicated dashboard launcher.
 */

import { DownloadManager } from './download-manager.js';
import { registerMessageRouter } from './message-router.js';
import { SessionManager } from './session-manager.js';
import { TabManager } from './tab-manager.js';
import { WindowManager } from './window-manager.js';
import { RecoveryEngine } from '../engine/recovery-engine.js';
import { WorkflowEngine } from '../engine/workflow-engine.js';
import { pruneOldLogs } from '../storage/database.js';
import { getSettings } from '../storage/settings.js';

const HEARTBEAT_ALARM = 'cf_checkpoint_heartbeat';
const LOG_PRUNE_ALARM = 'cf_log_retention_prune';

function broadcastToDashboards(message) {
  chrome.runtime.sendMessage(message).catch(() => {
    // No open dashboard listeners right now; safe to ignore
  });
}

const windowManager = new WindowManager((event, detail) => {
  broadcastToDashboards({ type: 'CF_WINDOWS_CHANGED', event, detail });
});

const tabManager = new TabManager((event, detail) => {
  if (event === 'tab_removed') {
    sessionManager.handleTabRemoved(detail.tabId, detail.owned);
  }
  broadcastToDashboards({ type: 'CF_TABS_CHANGED', event, detail });
});

const downloadManager = new DownloadManager((event, record) => {
  broadcastToDashboards({ type: 'CF_DOWNLOAD_UPDATED', event, record });
});

const sessionManager = new SessionManager({
  tabManager,
  windowManager,
  downloadManager,
  onStateChange: (msg) => broadcastToDashboards(msg),
});

const workflowEngine = new WorkflowEngine({
  tabManager,
  windowManager,
  downloadManager,
  sessionManager,
});

const recoveryEngine = new RecoveryEngine({
  tabManager,
  windowManager,
  sessionManager,
  workflowEngine,
});

registerMessageRouter({
  windowManager,
  tabManager,
  downloadManager,
  sessionManager,
  workflowEngine,
});

// Open or focus the dedicated centralized Dashboard page when clicking extension icon
chrome.action.onClicked.addListener(async () => {
  const dashboardUrl = chrome.runtime.getURL('dashboard/index.html');
  const existingTabs = await chrome.tabs.query({ url: dashboardUrl });
  if (existingTabs.length > 0) {
    const existing = existingTabs[0];
    await chrome.tabs.update(existing.id, { active: true });
    await chrome.windows.update(existing.windowId, { focused: true });
    windowManager.setDashboardTabId(existing.id);
  } else {
    const created = await chrome.tabs.create({ url: dashboardUrl, active: true });
    windowManager.setDashboardTabId(created.id);
  }
});

// Periodic alarms for MV3 checkpoint durability & log retention cleanup
async function ensureAlarms() {
  chrome.alarms.create(HEARTBEAT_ALARM, { periodInMinutes: 1 });
  chrome.alarms.create(LOG_PRUNE_ALARM, { periodInMinutes: 60 });
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === HEARTBEAT_ALARM) {
    for (const session of sessionManager.getAllSessions()) {
      if (['running', 'waiting', 'paused'].includes(session.status)) {
        await sessionManager.persistCheckpoint(session);
      }
    }
  } else if (alarm.name === LOG_PRUNE_ALARM) {
    const settings = await getSettings();
    await pruneOldLogs(settings.logRetentionDays || 14).catch(() => {});
  }
});

chrome.runtime.onInstalled.addListener(async () => {
  await ensureAlarms();
});

chrome.runtime.onStartup.addListener(async () => {
  await ensureAlarms();
  await recoveryEngine.recoverAfterRestart();
});

// Always run safe recovery check when service worker wakes from MV3 suspension
ensureAlarms();
recoveryEngine.recoverAfterRestart().catch(() => {});
