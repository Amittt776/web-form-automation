/**
 * Chrome Storage settings, workflow repository, variable store, and permission helper.
 */

export const DEFAULT_SETTINGS = {
  defaultTimeoutMs: 15000,
  defaultPollingIntervalMs: 350,
  unlimitedWaitEnabled: false,
  retryPolicy: {
    maxRetries: 3,
    retryDelayMs: 1500,
    unlimitedRetries: false,
    defaultOnError: 'pause', // 'retry' | 'skip' | 'wait_longer' | 'pause' | 'stop' | 'continue'
  },
  maxConcurrentTabs: 3,
  backgroundTabBehavior: {
    openInBackground: true,
    keepOriginalTabActive: true,
    processingMode: 'sequential', // 'sequential' | 'concurrent'
    waitForTabLoad: true,
    returnToParentTab: true,
  },
  defaultCloseAutomationTabs: true,
  downloadTimeoutMs: 60000,
  overlayHandling: {
    mode: 'MODE_A', // 'MODE_A' | 'MODE_B' | 'MODE_C'
    selectors: ['.loading-overlay', '.spinner-backdrop', '[aria-busy="true"]', '.modal-backdrop'],
    maxWaitMs: 20000,
  },
  sessionRecovery: {
    enabled: true,
    autoResumeSafeSteps: false,
    checkpointIntervalSec: 5,
  },
  logRetentionDays: 14,
  theme: 'light',
};

const KEYS = {
  SETTINGS: 'cf_settings',
  WORKFLOWS: 'cf_workflows',
  VARIABLES: 'cf_variables',
  ACTIVE_SESSIONS: 'cf_active_sessions',
  AUTHORIZED_ORIGINS: 'cf_authorized_origins',
};

export async function getSettings() {
  const result = await chrome.storage.local.get(KEYS.SETTINGS);
  return {
    ...DEFAULT_SETTINGS,
    ...(result[KEYS.SETTINGS] || {}),
    retryPolicy: {
      ...DEFAULT_SETTINGS.retryPolicy,
      ...(result[KEYS.SETTINGS]?.retryPolicy || {}),
    },
    backgroundTabBehavior: {
      ...DEFAULT_SETTINGS.backgroundTabBehavior,
      ...(result[KEYS.SETTINGS]?.backgroundTabBehavior || {}),
    },
    overlayHandling: {
      ...DEFAULT_SETTINGS.overlayHandling,
      ...(result[KEYS.SETTINGS]?.overlayHandling || {}),
    },
    sessionRecovery: {
      ...DEFAULT_SETTINGS.sessionRecovery,
      ...(result[KEYS.SETTINGS]?.sessionRecovery || {}),
    },
  };
}

export async function saveSettings(partial) {
  const current = await getSettings();
  const merged = {
    ...current,
    ...partial,
    retryPolicy: { ...current.retryPolicy, ...(partial.retryPolicy || {}) },
    backgroundTabBehavior: {
      ...current.backgroundTabBehavior,
      ...(partial.backgroundTabBehavior || {}),
    },
    overlayHandling: { ...current.overlayHandling, ...(partial.overlayHandling || {}) },
    sessionRecovery: { ...current.sessionRecovery, ...(partial.sessionRecovery || {}) },
  };
  await chrome.storage.local.set({ [KEYS.SETTINGS]: merged });
  return merged;
}

export async function getWorkflows() {
  const result = await chrome.storage.local.get(KEYS.WORKFLOWS);
  return Array.isArray(result[KEYS.WORKFLOWS]) ? result[KEYS.WORKFLOWS] : [];
}

export async function saveWorkflows(workflows) {
  await chrome.storage.local.set({ [KEYS.WORKFLOWS]: workflows });
  return workflows;
}

export async function upsertWorkflow(workflow) {
  const list = await getWorkflows();
  const idx = list.findIndex((w) => w.id === workflow.id);
  const updated = { ...workflow, updatedAt: Date.now() };
  if (idx >= 0) {
    list[idx] = updated;
  } else {
    list.push({ ...updated, createdAt: updated.createdAt || Date.now() });
  }
  await saveWorkflows(list);
  return updated;
}

export async function deleteWorkflow(workflowId) {
  const list = await getWorkflows();
  const filtered = list.filter((w) => w.id !== workflowId);
  await saveWorkflows(filtered);
  return filtered;
}

export async function getGlobalVariables() {
  const result = await chrome.storage.local.get(KEYS.VARIABLES);
  return result[KEYS.VARIABLES] || {};
}

export async function saveGlobalVariables(vars) {
  await chrome.storage.local.set({ [KEYS.VARIABLES]: vars });
  return vars;
}

export async function persistSessionsSnapshot(sessionsObj) {
  await chrome.storage.local.set({ [KEYS.ACTIVE_SESSIONS]: sessionsObj });
}

export async function loadSessionsSnapshot() {
  const result = await chrome.storage.local.get(KEYS.ACTIVE_SESSIONS);
  return result[KEYS.ACTIVE_SESSIONS] || {};
}

export async function getAuthorizedOrigins() {
  const perms = await chrome.permissions.getAll();
  return perms.origins || [];
}

export async function requestOriginPermission(originPattern) {
  // Normalize e.g. https://portal.gov.example/*
  const normalized = normalizeOriginPattern(originPattern);
  const granted = await chrome.permissions.request({ origins: [normalized] });
  return { granted, origin: normalized };
}

export async function revokeOriginPermission(originPattern) {
  const removed = await chrome.permissions.remove({ origins: [originPattern] });
  return { removed, origin: originPattern };
}

export function normalizeOriginPattern(input) {
  const trimmed = String(input || '').trim();
  if (!trimmed) throw new Error('Origin URL is required.');
  if (trimmed.endsWith('/*')) return trimmed;
  try {
    const parsed = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`);
    return `${parsed.origin}/*`;
  } catch {
    throw new Error(`Invalid website URL: ${trimmed}`);
  }
}
