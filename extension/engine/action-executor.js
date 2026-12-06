/**
 * Action Executor: implements all 32 supported workflow actions, including
 * Repeated Click Automation (with in-flight lock), Vertical List Processing,
 * Pagination, Text/Form Copy-Paste, Downloads, Variables, Conditionals, and Loops.
 */

import { getSettings } from '../storage/settings.js';
import { abortableSleep } from './wait-engine.js';

export class ActionExecutor {
  constructor({
    tabManager,
    windowManager,
    downloadManager,
    sessionManager,
    waitEngine,
    variableManager,
    listProcessor,
    paginationEngine,
  }) {
    this.tabManager = tabManager;
    this.windowManager = windowManager;
    this.downloadManager = downloadManager;
    this.sessionManager = sessionManager;
    this.waitEngine = waitEngine;
    this.variableManager = variableManager;
    this.listProcessor = listProcessor;
    this.paginationEngine = paginationEngine;
    this.inFlightLocks = new Set(); // Prevents duplicate clicks while operation is in progress
  }

  async executeAction(sessionId, tabId, action) {
    const session = this.sessionManager.getSession(sessionId);
    const settings = await getSettings();
    const signal = this.sessionManager.getSignal(sessionId);
    const cfg = action.config || {};

    await this.sessionManager.waitIfPaused(sessionId);

    // Pre-action wait if configured
    if (action.preWait && action.preWait.mode && action.preWait.mode !== 'none') {
      const waitRes = await this.waitEngine.executeWait(sessionId, tabId, action.preWait);
      if (waitRes.outcome === 'skip') return { skipped: true };
    }

    const overlayConfig = {
      ...settings.overlayHandling,
      ...(action.overlayConfig || {}),
    };

    const resolveVal = (v) => this.variableManager.resolveTemplate(v, session);

    switch (action.type) {
      case 'clickElement':
      case 'clickLink':
      case 'doubleClick': {
        // Supports single click or Repeated Click Automation mode
        const repeatCount = cfg.repeatIndefinitely ? Infinity : Math.max(1, Number(cfg.clickCount || 1));
        const maxSuccesses = Number(cfg.stopAfterSuccesses || 0);
        let successes = 0;

        for (let attempt = 1; attempt <= repeatCount; attempt++) {
          await this.sessionManager.waitIfPaused(sessionId);
          const lockKey = `${sessionId}:${action.id}`;
          if (this.inFlightLocks.has(lockKey)) {
            await abortableSleep(200, signal);
            continue;
          }
          this.inFlightLocks.add(lockKey);

          try {
            const res = await this.tabManager.sendToTab(tabId, {
              type: 'CF_INTERACT',
              command: {
                actionType: action.type,
                selector: action.selector,
                overlayConfig,
              },
            });
            if (!res?.ok) throw new Error(res?.error || `Action ${action.type} failed.`);

            // Post-click repeated click waiting rules
            if (cfg.waitForSuccessMessage && cfg.successText) {
              await this.waitEngine.executeWait(sessionId, tabId, {
                mode: 'withTimeout',
                condition: 'textAppears',
                text: await resolveVal(cfg.successText),
                timeoutMs: cfg.waitTimeoutMs || settings.defaultTimeoutMs,
                onTimeout: cfg.continueWithoutSuccess ? 'continue' : 'pause',
              });
            }
            if (cfg.afterClickWait === 'domChanges') {
              await this.waitEngine.executeWait(sessionId, tabId, {
                mode: 'withTimeout',
                condition: 'domChanges',
                timeoutMs: cfg.waitTimeoutMs || settings.defaultTimeoutMs,
              });
            } else if (cfg.afterClickWait === 'urlChanges') {
              await this.waitEngine.executeWait(sessionId, tabId, {
                mode: 'withTimeout',
                condition: 'urlChanges',
                timeoutMs: cfg.waitTimeoutMs || settings.defaultTimeoutMs,
              });
            } else if (cfg.afterClickWait === 'buttonDisappears') {
              await this.waitEngine.executeWait(sessionId, tabId, {
                mode: 'withTimeout',
                condition: 'elementDisappears',
                selector: action.selector,
                timeoutMs: cfg.waitTimeoutMs || settings.defaultTimeoutMs,
              });
            } else if (cfg.afterClickWait === 'otherElementAppears' && cfg.otherSelector) {
              await this.waitEngine.executeWait(sessionId, tabId, {
                mode: 'withTimeout',
                condition: 'elementAppears',
                selector: cfg.otherSelector,
                timeoutMs: cfg.waitTimeoutMs || settings.defaultTimeoutMs,
              });
            }

            successes++;
            if (cfg.refreshAfterClick) {
              await chrome.tabs.reload(tabId);
              await this.tabManager.waitForTabLoad(tabId, settings.defaultTimeoutMs);
            }
            if (cfg.closeTabAfterClick && this.tabManager.isAutomationOwned(tabId)) {
              await this.tabManager.closeAutomationTab(tabId);
              break;
            }
            if (maxSuccesses > 0 && successes >= maxSuccesses) break;
            if (attempt < repeatCount && cfg.delayBetweenClicksMs > 0) {
              await abortableSleep(Number(cfg.delayBetweenClicksMs), signal);
            }
          } finally {
            this.inFlightLocks.delete(lockKey);
          }
        }
        return { ok: true, clicksCompleted: successes };
      }

      case 'typeText':
      case 'pasteText': {
        const textValue = await resolveVal(cfg.text ?? cfg.value ?? '');
        const res = await this.tabManager.sendToTab(tabId, {
          type: 'CF_INTERACT',
          command: {
            actionType: action.type,
            selector: action.selector,
            value: textValue,
            options: { pasteMode: cfg.pasteMode || 'replace' },
            overlayConfig,
          },
        });
        if (!res?.ok) throw new Error(res?.error || `Failed ${action.type}`);
        return res;
      }

      case 'clearTextField':
      case 'scrollToElement':
      case 'scrollPage': {
        const res = await this.tabManager.sendToTab(tabId, {
          type: 'CF_INTERACT',
          command: {
            actionType: action.type,
            selector: action.selector,
            options: cfg,
            overlayConfig,
          },
        });
        if (!res?.ok) throw new Error(res?.error || `Failed ${action.type}`);
        return res;
      }

      case 'copyText': {
        const res = await this.tabManager.sendToTab(tabId, {
          type: 'CF_INTERACT',
          command: {
            actionType: 'copyText',
            selector: action.selector,
            overlayConfig,
          },
        });
        if (!res?.ok) throw new Error(res?.error || 'Failed to copy text.');
        const varName = cfg.variableName || 'copied_text';
        const saved = await this.variableManager.setVariable(session, varName, res.copiedText, {
          persistGlobal: Boolean(cfg.persistGlobal),
          transform: cfg.transform,
        });
        await this.sessionManager.log(
          sessionId,
          `Copied text into {{${varName}}} (${saved.slice(0, 60)}).`,
          'info',
          action.id
        );
        return { copied: saved, variableName: varName };
      }

      case 'wait':
        return this.waitEngine.executeWait(sessionId, tabId, {
          mode: 'fixedSeconds',
          condition: 'fixedDelay',
          delayMs: Number(cfg.delayMs ?? (cfg.seconds ?? 2) * 1000),
          label: `Fixed delay (${cfg.seconds ?? 2}s)`,
        });

      case 'waitForElement':
        return this.waitEngine.executeWait(sessionId, tabId, {
          mode: cfg.unlimitedWait ? 'indefinite' : 'withTimeout',
          condition: 'elementAppears',
          selector: action.selector,
          timeoutMs: cfg.timeoutMs || settings.defaultTimeoutMs,
          onTimeout: cfg.onTimeout || 'pause',
        });

      case 'waitForElementDisappear':
        return this.waitEngine.executeWait(sessionId, tabId, {
          mode: cfg.unlimitedWait ? 'indefinite' : 'withTimeout',
          condition: 'elementDisappears',
          selector: action.selector,
          timeoutMs: cfg.timeoutMs || settings.defaultTimeoutMs,
          onTimeout: cfg.onTimeout || 'pause',
        });

      case 'waitForText':
        return this.waitEngine.executeWait(sessionId, tabId, {
          mode: cfg.unlimitedWait ? 'indefinite' : 'withTimeout',
          condition: 'textAppears',
          selector: action.selector,
          text: await resolveVal(cfg.text || ''),
          timeoutMs: cfg.timeoutMs || settings.defaultTimeoutMs,
          onTimeout: cfg.onTimeout || 'pause',
        });

      case 'waitForUrlChange':
        return this.waitEngine.executeWait(sessionId, tabId, {
          mode: cfg.unlimitedWait ? 'indefinite' : 'withTimeout',
          condition: 'urlChanges',
          timeoutMs: cfg.timeoutMs || settings.defaultTimeoutMs,
          onTimeout: cfg.onTimeout || 'pause',
        });

      case 'waitForDomUpdate':
        return this.waitEngine.executeWait(sessionId, tabId, {
          mode: cfg.unlimitedWait ? 'indefinite' : 'withTimeout',
          condition: 'domChanges',
          timeoutMs: cfg.timeoutMs || settings.defaultTimeoutMs,
          onTimeout: cfg.onTimeout || 'pause',
        });

      case 'refreshPage':
      case 'reloadPage': {
        await chrome.tabs.reload(tabId, { bypassCache: Boolean(cfg.bypassCache) });
        await this.tabManager.waitForTabLoad(tabId, cfg.timeoutMs || settings.defaultTimeoutMs);
        return { reloaded: true };
      }

      case 'navigateToUrl': {
        const targetUrl = await resolveVal(cfg.url || '');
        if (!targetUrl) throw new Error('Navigate URL is empty.');
        await chrome.tabs.update(tabId, { url: targetUrl });
        await this.tabManager.waitForTabLoad(tabId, cfg.timeoutMs || settings.defaultTimeoutMs);
        return { navigatedTo: targetUrl };
      }

      case 'openNewTab': {
        const targetUrl = await resolveVal(cfg.url || 'about:blank');
        const created = await this.tabManager.openTab({
          windowId: session.windowId,
          url: targetUrl,
          openInBackground: cfg.openInBackground ?? settings.backgroundTabBehavior.openInBackground,
          parentTabId: tabId,
          sessionId,
          actionId: action.id,
        });
        if (cfg.waitForLoad !== false && targetUrl !== 'about:blank') {
          await this.tabManager.waitForTabLoad(created.id, settings.defaultTimeoutMs);
        }
        if (cfg.switchToNewTab) {
          await this.sessionManager.updateSession(sessionId, { activeTabId: created.id });
        }
        return { tabId: created.id };
      }

      case 'closeAutomationTab': {
        const targetTabId = cfg.targetTabId || tabId;
        await this.tabManager.closeAutomationTab(targetTabId);
        await this.sessionManager.updateSession(sessionId, { activeTabId: session.mainTabId });
        return { closedTabId: targetTabId };
      }

      case 'switchToParentTab': {
        await this.tabManager.activateTab(session.mainTabId);
        await this.sessionManager.updateSession(sessionId, { activeTabId: session.mainTabId });
        return { activeTabId: session.mainTabId };
      }

      case 'downloadFile': {
        const url = await resolveVal(cfg.url || '');
        const filename = await resolveVal(cfg.filename || '');
        if (url) {
          const downloadId = await this.downloadManager.initiateDownload({ url, filename });
          await this.sessionManager.log(sessionId, `Download initiated (ID #${downloadId}).`, 'info', action.id);
          return { downloadId };
        }
        // Otherwise trigger via element click
        const clickRes = await this.tabManager.sendToTab(tabId, {
          type: 'CF_INTERACT',
          command: { actionType: 'clickElement', selector: action.selector, overlayConfig },
        });
        if (!clickRes?.ok) throw new Error(clickRes?.error || 'Download trigger click failed.');
        return { triggeredByClick: true };
      }

      case 'waitForDownload': {
        const dlMode = cfg.waitMode === 'start' ? 'start' : 'complete';
        const record = await this.downloadManager.waitForDownload({
          sessionId,
          mode: dlMode,
          timeoutMs: cfg.timeoutMs || settings.downloadTimeoutMs || 60000,
        });
        await this.sessionManager.updateSession(sessionId, {
          downloadState: {
            activeCount: dlMode === 'start' ? 1 : 0,
            completedCount:
              (session.downloadState?.completedCount || 0) + (dlMode === 'complete' ? 1 : 0),
            lastFilename: record.filename,
            status: record.state,
          },
        });
        await this.sessionManager.log(
          sessionId,
          `Download ${dlMode === 'start' ? 'started' : 'completed'}: ${record.filename}`,
          dlMode === 'complete' ? 'success' : 'info',
          action.id
        );
        if (dlMode === 'complete' && cfg.closeTabAfterDownload && this.tabManager.isAutomationOwned(tabId)) {
          await this.tabManager.closeAutomationTab(tabId);
          await this.sessionManager.updateSession(sessionId, { activeTabId: session.mainTabId });
        }
        return { download: record };
      }

      case 'clickNextPage':
        return this.paginationEngine.clickNextPage(sessionId, tabId, action);

      case 'processVerticalList': {
        const result = await this.listProcessor.processList(sessionId, tabId, action);
        // Optional integrated auto-pagination loop
        if (cfg.enableAutoPagination && cfg.nextPageSelector?.value) {
          while (true) {
            await this.sessionManager.waitIfPaused(sessionId);
            const pageRes = await this.paginationEngine.clickNextPage(sessionId, tabId, {
              id: `${action.id}_next`,
              selector: cfg.nextPageSelector,
              config: cfg.pagination || {},
            });
            if (!pageRes.hasNextPage) break;
            await this.listProcessor.processList(sessionId, tabId, action);
          }
        }
        return result;
      }

      case 'saveVariable': {
        const resolved = await resolveVal(cfg.value ?? '');
        const saved = await this.variableManager.setVariable(session, cfg.variableName, resolved, {
          persistGlobal: Boolean(cfg.persistGlobal),
          transform: cfg.transform,
        });
        return { variableName: cfg.variableName, value: saved };
      }

      case 'useVariable': {
        const resolved = await resolveVal(`{{${cfg.variableName || 'copied_text'}}}`);
        if (action.selector?.value) {
          return this.executeAction(sessionId, tabId, {
            ...action,
            type: 'pasteText',
            config: { ...cfg, value: resolved },
          });
        }
        return { value: resolved };
      }

      case 'conditionalAction': {
        const left = await resolveVal(cfg.leftOperand ?? '');
        const right = await resolveVal(cfg.rightOperand ?? '');
        let passed = false;
        if (cfg.conditionType === 'elementExists') {
          const test = await this.tabManager.sendToTab(tabId, {
            type: 'CF_TEST_SELECTOR_IN_PAGE',
            selector: action.selector,
          });
          passed = Boolean(test?.ok && test.matchCount > 0);
        } else if (cfg.conditionType === 'contains') {
          passed = left.includes(right);
        } else if (cfg.conditionType === 'notEquals') {
          passed = left !== right;
        } else {
          passed = left === right;
        }

        const branch = passed ? cfg.thenActions || [] : cfg.elseActions || [];
        for (const subAction of branch) {
          await this.executeAction(sessionId, tabId, subAction);
        }
        return { passed, executedBranch: passed ? 'then' : 'else' };
      }

      case 'repeatAction': {
        const times = cfg.repeatIndefinitely ? Infinity : Math.max(1, Number(cfg.iterations || 1));
        for (let i = 0; i < times; i++) {
          await this.sessionManager.waitIfPaused(sessionId);
          if (cfg.targetAction) {
            await this.executeAction(sessionId, tabId, cfg.targetAction);
          }
          if (cfg.delayMs > 0) await abortableSleep(Number(cfg.delayMs), signal);
        }
        return { repeated: times };
      }

      case 'repeatActionSequence': {
        const times = cfg.repeatIndefinitely ? Infinity : Math.max(1, Number(cfg.iterations || 1));
        const subActions = cfg.actions || [];
        for (let i = 0; i < times; i++) {
          await this.sessionManager.waitIfPaused(sessionId);
          for (const sub of subActions) {
            await this.executeAction(sessionId, tabId, sub);
          }
          if (cfg.delayMs > 0) await abortableSleep(Number(cfg.delayMs), signal);
        }
        return { repeatedSequence: times };
      }

      case 'pauseWorkflow':
        await this.sessionManager.pauseSession(sessionId, cfg.reason || 'Paused by workflow action.');
        await this.sessionManager.waitIfPaused(sessionId);
        return { paused: true };

      case 'stopWorkflow':
        await this.sessionManager.stopSession(sessionId, cfg.reason || 'Stopped by workflow action.');
        throw new Error('SESSION_STOPPED');

      default:
        throw new Error(`Unsupported action type: ${action.type}`);
    }
  }
}
