/**
 * Tab Manager: manages automation-owned tabs, parent-child tab mapping,
 * background/foreground tab creation, content-script injection, and safe closing.
 */

const CONTENT_SCRIPT_FILES = [
  'content/selector-engine.js',
  'content/dom-observer.js',
  'content/page-interactions.js',
  'content/element-picker.js',
  'content/content.js',
];

export class TabManager {
  constructor(onEventCallback) {
    this.onEvent = onEventCallback || (() => {});
    // Track ONLY tabs created or explicitly claimed as automation child tabs
    this.automationOwnedTabs = new Map(); // tabId -> { sessionId, windowId, parentTabId, actionId, createdAt }
    // Track pending "expect new tab from parentTabId" waiters
    this.newTabWaiters = new Map(); // parentTabId -> Array<{ resolve, reject, timer, sessionId, actionId }>
    this.bindListeners();
  }

  bindListeners() {
    chrome.tabs.onCreated.addListener((tab) => this.handleTabCreated(tab));
    chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
      this.onEvent('tab_updated', { tabId, changeInfo, tab });
    });
    chrome.tabs.onRemoved.addListener((tabId, removeInfo) => {
      const owned = this.automationOwnedTabs.get(tabId);
      if (owned) {
        this.automationOwnedTabs.delete(tabId);
      }
      this.onEvent('tab_removed', { tabId, removeInfo, owned });
    });
    chrome.tabs.onActivated.addListener((activeInfo) => {
      this.onEvent('tab_activated', activeInfo);
    });
  }

  handleTabCreated(tab) {
    const openerId = tab.openerTabId;
    if (openerId && this.newTabWaiters.has(openerId)) {
      const waiters = this.newTabWaiters.get(openerId);
      const waiter = waiters.shift();
      if (waiters.length === 0) {
        this.newTabWaiters.delete(openerId);
      }
      if (waiter) {
        clearTimeout(waiter.timer);
        this.registerAutomationTab(tab.id, {
          sessionId: waiter.sessionId,
          windowId: tab.windowId,
          parentTabId: openerId,
          actionId: waiter.actionId,
        });
        waiter.resolve(tab);
      }
    }
    this.onEvent('tab_created', { tab });
  }

  registerAutomationTab(tabId, meta) {
    this.automationOwnedTabs.set(tabId, {
      ...meta,
      createdAt: Date.now(),
    });
  }

  restoreOwnedTabs(entries) {
    for (const [tabId, meta] of entries) {
      this.automationOwnedTabs.set(Number(tabId), meta);
    }
  }

  serializeOwnedTabs() {
    return Array.from(this.automationOwnedTabs.entries());
  }

  isAutomationOwned(tabId) {
    return this.automationOwnedTabs.has(tabId);
  }

  getChildTabsForSession(sessionId) {
    const result = [];
    for (const [tabId, meta] of this.automationOwnedTabs.entries()) {
      if (meta.sessionId === sessionId) {
        result.push({ tabId, ...meta });
      }
    }
    return result;
  }

  async tabExists(tabId) {
    try {
      await chrome.tabs.get(tabId);
      return true;
    } catch {
      return false;
    }
  }

  async openTab({ windowId, url, openInBackground = true, parentTabId = null, sessionId, actionId }) {
    const tab = await chrome.tabs.create({
      windowId,
      url,
      active: !openInBackground,
      openerTabId: parentTabId ?? undefined,
    });
    this.registerAutomationTab(tab.id, {
      sessionId,
      windowId,
      parentTabId,
      actionId,
    });
    return tab;
  }

  waitForNewChildTab({ parentTabId, sessionId, actionId, timeoutMs = 10000 }) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const list = this.newTabWaiters.get(parentTabId) || [];
        const remaining = list.filter((w) => w.timer !== timer);
        if (remaining.length) {
          this.newTabWaiters.set(parentTabId, remaining);
        } else {
          this.newTabWaiters.delete(parentTabId);
        }
        reject(new Error(`NEW_TAB_NOT_DETECTED: Timed out waiting for child tab after ${timeoutMs}ms`));
      }, timeoutMs);

      const waiter = { resolve, reject, timer, sessionId, actionId };
      const existing = this.newTabWaiters.get(parentTabId) || [];
      existing.push(waiter);
      this.newTabWaiters.set(parentTabId, existing);
    });
  }

  async waitForTabLoad(tabId, timeoutMs = 20000) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.status === 'complete' && tab.url && tab.url !== 'about:blank') {
      return tab;
    }

    return new Promise((resolve, reject) => {
      let finished = false;
      const timer = setTimeout(() => {
        if (!finished) {
          finished = true;
          chrome.tabs.onUpdated.removeListener(listener);
          reject(new Error(`TAB_LOAD_TIMEOUT: Tab ${tabId} did not finish loading within ${timeoutMs}ms`));
        }
      }, timeoutMs);

      const listener = (updatedTabId, changeInfo, updatedTab) => {
        if (updatedTabId === tabId && changeInfo.status === 'complete') {
          finished = true;
          clearTimeout(timer);
          chrome.tabs.onUpdated.removeListener(listener);
          resolve(updatedTab);
        }
      };

      chrome.tabs.onUpdated.addListener(listener);
    });
  }

  async activateTab(tabId) {
    const tab = await chrome.tabs.update(tabId, { active: true });
    if (tab?.windowId) {
      await chrome.windows.update(tab.windowId, { focused: false }).catch(() => {});
    }
    return tab;
  }

  async closeAutomationTab(tabId) {
    if (!this.isAutomationOwned(tabId)) {
      throw new Error(
        `SAFETY_GUARD: Refused to close tab ${tabId} because it is not owned by an automation session.`
      );
    }
    this.automationOwnedTabs.delete(tabId);
    if (await this.tabExists(tabId)) {
      await chrome.tabs.remove(tabId);
    }
    return true;
  }

  async ensureContentScripts(tabId) {
    try {
      const response = await chrome.tabs.sendMessage(tabId, { type: 'CF_PING' });
      if (response?.ok) return true;
    } catch {
      // Not injected yet — inject cleanly via chrome.scripting
    }

    const tab = await chrome.tabs.get(tabId);
    if (!tab.url || (!tab.url.startsWith('http://') && !tab.url.startsWith('https://'))) {
      throw new Error(`RESTRICTED_PAGE: Cannot automate browser internal page (${tab.url || 'unknown'}).`);
    }

    const originPattern = `${new URL(tab.url).origin}/*`;
    const hasPerm = await chrome.permissions.contains({ origins: [originPattern] });
    if (!hasPerm) {
      throw new Error(
        `PERMISSION_REQUIRED: Grant website permission for ${originPattern} in Settings before automating this site.`
      );
    }

    await chrome.scripting.executeScript({
      target: { tabId },
      files: CONTENT_SCRIPT_FILES,
    });
    return true;
  }

  async sendToTab(tabId, message) {
    await this.ensureContentScripts(tabId);
    return chrome.tabs.sendMessage(tabId, message);
  }
}
