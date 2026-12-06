/**
 * Window Manager: detects and tracks all Chrome windows in the current profile.
 * Note: Chrome Extension APIs only observe windows in the current Chrome profile.
 * Separate Chrome profiles require separate extension installations.
 */

export class WindowManager {
  constructor(onChangeCallback) {
    this.onChange = onChangeCallback || (() => {});
    this.dashboardTabId = null;
    this.bindListeners();
  }

  bindListeners() {
    chrome.windows.onCreated.addListener(() => this.onChange('window_created'));
    chrome.windows.onRemoved.addListener((windowId) => this.onChange('window_removed', { windowId }));
    chrome.windows.onFocusChanged.addListener((windowId) =>
      this.onChange('window_focused', { windowId })
    );
  }

  setDashboardTabId(tabId) {
    this.dashboardTabId = tabId;
  }

  async getAllWindowsWithTabs() {
    const windows = await chrome.windows.getAll({ populate: true, windowTypes: ['normal'] });
    const dashboardUrlPrefix = chrome.runtime.getURL('dashboard/');

    return windows.map((win, index) => {
      const tabs = (win.tabs || [])
        .filter((t) => !String(t.url || '').startsWith(dashboardUrlPrefix))
        .map((t) => ({
          id: t.id,
          windowId: t.windowId,
          index: t.index,
          title: t.title || 'Untitled Tab',
          url: t.url || '',
          active: Boolean(t.active),
          status: t.status || 'complete',
          openerTabId: t.openerTabId ?? null,
          favIconUrl: t.favIconUrl || '',
        }));

      return {
        id: win.id,
        label: `Chrome Window ${index + 1}`,
        focused: Boolean(win.focused),
        state: win.state || 'normal',
        incognito: Boolean(win.incognito),
        tabCount: tabs.length,
        tabs,
      };
    });
  }

  async focusWindow(windowId) {
    return chrome.windows.update(windowId, { focused: true });
  }

  async windowExists(windowId) {
    try {
      await chrome.windows.get(windowId);
      return true;
    } catch {
      return false;
    }
  }
}
