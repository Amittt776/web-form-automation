/**
 * Advanced Vertical List Processor: detects all matching vertical buttons/links,
 * tracks serial number checkpoints & stable fingerprints, handles child tabs
 * (sequential or concurrent), downloads, closing automation-owned tabs, and parent tab return.
 */

import { getSettings } from '../storage/settings.js';
import { abortableSleep } from './wait-engine.js';

function parseSerialSelection(selectionMode, selectedSerials, rangeStart, rangeEnd, total) {
  const all = Array.from({ length: total }, (_, i) => i + 1);
  if (selectionMode === 'selected') {
    const set = new Set(
      String(selectedSerials || '')
        .split(',')
        .map((n) => Number(n.trim()))
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= total)
    );
    return all.filter((s) => set.has(s));
  }
  if (selectionMode === 'range') {
    const start = Math.max(1, Number(rangeStart || 1));
    const end = Math.min(total, Number(rangeEnd || total));
    return all.filter((s) => s >= start && s <= end);
  }
  return all;
}

export class ListProcessor {
  constructor({ tabManager, downloadManager, sessionManager, actionExecutor }) {
    this.tabManager = tabManager;
    this.downloadManager = downloadManager;
    this.sessionManager = sessionManager;
    this.actionExecutor = actionExecutor;
  }

  async processList(sessionId, tabId, action) {
    const session = this.sessionManager.getSession(sessionId);
    const settings = await getSettings();
    const signal = this.sessionManager.getSignal(sessionId);
    const cfg = action.config || {};

    const scanRes = await this.tabManager.sendToTab(tabId, {
      type: 'CF_SCAN_LIST',
      selector: action.selector,
    });
    if (!scanRes?.ok) {
      throw new Error(scanRes?.error || 'Failed to scan vertical button list.');
    }

    const items = scanRes.items || [];
    await this.sessionManager.updateSession(sessionId, {
      totalButtonsDetected: items.length,
    });
    await this.sessionManager.log(
      sessionId,
      `Found ${items.length} vertical buttons on page ${session.currentPage}.`,
      'info',
      action.id
    );

    if (items.length === 0) return { processed: 0, total: 0 };

    const targetSerials = parseSerialSelection(
      cfg.selectionMode || 'all',
      cfg.selectedSerials,
      cfg.rangeStart,
      cfg.rangeEnd,
      items.length
    );

    // Determine start serial based on resume mode
    const resumeMode = cfg.resumeMode || session.resumeMode || 'resume';
    let startAfterSerial = 0;
    if (resumeMode === 'resume') {
      startAfterSerial = session.currentButtonSerial || 0;
    } else if (resumeMode === 'fromSerial') {
      startAfterSerial = Math.max(0, Number(cfg.startSerial || 1) - 1);
    }

    const pendingItems = items.filter((item) => {
      if (!targetSerials.includes(item.serial)) return false;
      if (resumeMode !== 'restart' && item.serial <= startAfterSerial) return false;
      if (cfg.skipCompleted !== false && session.completedElementKeys.includes(item.fingerprint)) {
        return false;
      }
      return true;
    });

    const bgCfg = {
      ...settings.backgroundTabBehavior,
      ...(cfg.backgroundTab || {}),
    };
    const concurrency =
      cfg.expectNewTab && bgCfg.processingMode === 'concurrent'
        ? Math.max(1, Number(bgCfg.maxConcurrentTabs ?? settings.maxConcurrentTabs ?? 3))
        : 1;

    if (concurrency === 1) {
      for (const item of pendingItems) {
        await this.sessionManager.waitIfPaused(sessionId);
        await this.processSingleItem(sessionId, tabId, action, item, bgCfg, settings);
        if (cfg.delayBetweenItemsMs > 0) {
          await abortableSleep(cfg.delayBetweenItemsMs, signal);
        }
      }
    } else {
      // Controlled concurrent child-tab pool
      const queue = [...pendingItems];
      const activeWorkers = new Set();

      const launchNext = async () => {
        while (queue.length > 0 && activeWorkers.size < concurrency) {
          await this.sessionManager.waitIfPaused(sessionId);
          const item = queue.shift();
          const workerPromise = this.processSingleItem(
            sessionId,
            tabId,
            action,
            item,
            bgCfg,
            settings
          ).finally(() => {
            activeWorkers.delete(workerPromise);
          });
          activeWorkers.add(workerPromise);
          if (cfg.delayBetweenItemsMs > 0) {
            await abortableSleep(cfg.delayBetweenItemsMs, signal);
          }
        }
      };

      while (queue.length > 0 || activeWorkers.size > 0) {
        await launchNext();
        if (activeWorkers.size > 0) {
          await Promise.race(activeWorkers);
        }
      }
    }

    return { processed: pendingItems.length, total: items.length };
  }

  async processSingleItem(sessionId, parentTabId, action, item, bgCfg, settings) {
    const session = this.sessionManager.getSession(sessionId);
    const cfg = action.config || {};

    await this.sessionManager.updateSession(sessionId, {
      currentButtonSerial: item.serial,
      currentActionLabel: `Processing button ${item.serial}/${session.totalButtonsDetected}`,
    });
    await this.sessionManager.log(
      sessionId,
      `Processing button ${item.serial} (${item.text || item.tag}).`,
      'info',
      action.id
    );

    const indexedSelector = {
      ...action.selector,
      index: item.index,
    };

    try {
      let childTabPromise = null;
      if (cfg.expectNewTab) {
        childTabPromise = this.tabManager.waitForNewChildTab({
          parentTabId,
          sessionId,
          actionId: action.id,
          timeoutMs: Number(cfg.newTabTimeoutMs || 10000),
        });
      }

      const clickRes = await this.tabManager.sendToTab(parentTabId, {
        type: 'CF_INTERACT',
        command: {
          actionType: 'clickElement',
          selector: indexedSelector,
          overlayConfig: settings.overlayHandling,
        },
      });
      if (!clickRes?.ok) {
        throw new Error(clickRes?.error || `Failed clicking button #${item.serial}`);
      }

      if (cfg.expectNewTab && childTabPromise) {
        const childTab = await childTabPromise;
        await this.sessionManager.log(
          sessionId,
          `New child tab detected (Tab #${childTab.id}) for button ${item.serial}.`,
          'info',
          action.id
        );

        // Keep original parent tab active when background processing is requested
        if (bgCfg.openInBackground && bgCfg.keepOriginalTabActive) {
          await this.tabManager.activateTab(parentTabId).catch(() => {});
        }

        if (bgCfg.waitForTabLoad !== false) {
          await this.tabManager.waitForTabLoad(childTab.id, settings.defaultTimeoutMs || 20000);
        }

        // Execute child actions on the child tab
        if (Array.isArray(cfg.childActions) && cfg.childActions.length > 0) {
          for (const childAction of cfg.childActions) {
            await this.sessionManager.waitIfPaused(sessionId);
            await this.actionExecutor.executeAction(sessionId, childTab.id, childAction);
          }
        }

        // Wait for download completion if configured
        if (cfg.waitForDownload) {
          await this.sessionManager.updateSession(sessionId, {
            downloadState: {
              ...session.downloadState,
              status: 'waiting',
            },
          });
          const dl = await this.downloadManager.waitForDownload({
            sessionId,
            mode: 'complete',
            timeoutMs: settings.downloadTimeoutMs || 60000,
          });
          await this.sessionManager.updateSession(sessionId, {
            downloadState: {
              activeCount: 0,
              completedCount: (session.downloadState?.completedCount || 0) + 1,
              lastFilename: dl.filename,
              status: 'complete',
            },
          });
          await this.sessionManager.log(
            sessionId,
            `Download completed: ${dl.filename}.`,
            'success',
            action.id
          );
        }

        if (cfg.closeChildTab ?? settings.defaultCloseAutomationTabs) {
          await this.tabManager.closeAutomationTab(childTab.id);
          await this.sessionManager.log(
            sessionId,
            `Child tab #${childTab.id} closed.`,
            'info',
            action.id
          );
        }

        if (bgCfg.returnToParentTab !== false) {
          await this.tabManager.activateTab(parentTabId).catch(() => {});
        }
      }

      const nextKeys = session.completedElementKeys.includes(item.fingerprint)
        ? session.completedElementKeys
        : [...session.completedElementKeys, item.fingerprint];

      await this.sessionManager.updateSession(sessionId, {
        completedButtons: session.completedButtons + 1,
        completedElementKeys: nextKeys,
      });
    } catch (err) {
      await this.sessionManager.updateSession(sessionId, {
        failedButtons: session.failedButtons + 1,
      });
      await this.sessionManager.log(
        sessionId,
        `Button ${item.serial} failed: ${err.message}`,
        'error',
        action.id
      );
      if (cfg.onItemError === 'stop' || cfg.onItemError === 'pause') {
        throw err;
      }
    }
  }
}
