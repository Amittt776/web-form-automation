/**
 * Automatic Pagination Engine: clicks Next Page buttons, detects page changes or AJAX updates,
 * prevents duplicate page processing via page fingerprints, and checkpoints every page transition.
 */

import { getSettings } from '../storage/settings.js';
import { abortableSleep } from './wait-engine.js';

export class PaginationEngine {
  constructor({ tabManager, sessionManager, waitEngine }) {
    this.tabManager = tabManager;
    this.sessionManager = sessionManager;
    this.waitEngine = waitEngine;
  }

  async clickNextPage(sessionId, tabId, action) {
    const session = this.sessionManager.getSession(sessionId);
    const settings = await getSettings();
    const signal = this.sessionManager.getSignal(sessionId);
    const cfg = action.config || {};

    const maxPages = cfg.unlimitedPages ? Infinity : Number(cfg.maxPages || 10);
    if (session.currentPage >= maxPages) {
      await this.sessionManager.log(
        sessionId,
        `Reached configured page limit (${maxPages}). Stopping pagination.`,
        'info',
        action.id
      );
      return { hasNextPage: false, reason: 'max_pages_reached' };
    }

    // Record current page fingerprint to prevent double-processing
    const beforeFpRes = await this.tabManager.sendToTab(tabId, { type: 'CF_PAGE_FINGERPRINT' });
    const beforeFingerprint = beforeFpRes?.fingerprint || '';

    // Inspect Next Page button presence & enabled state
    const testRes = await this.tabManager.sendToTab(tabId, {
      type: 'CF_TEST_SELECTOR_IN_PAGE',
      selector: action.selector,
    });

    if (!testRes?.ok || testRes.matchCount === 0) {
      if (cfg.stopWhenDisappears !== false) {
        await this.sessionManager.log(
          sessionId,
          'Next Page button disappeared. Pagination complete.',
          'info',
          action.id
        );
        return { hasNextPage: false, reason: 'next_disappeared' };
      }
      throw new Error('PAGINATION_FAILURE: Next Page button not found.');
    }

    const firstMatch = testRes.samples?.[0];
    if (firstMatch?.disabled && cfg.stopWhenDisabled !== false) {
      await this.sessionManager.log(
        sessionId,
        'Next Page button is disabled. Pagination complete.',
        'info',
        action.id
      );
      return { hasNextPage: false, reason: 'next_disabled' };
    }

    // Click Next Page
    const clickRes = await this.tabManager.sendToTab(tabId, {
      type: 'CF_INTERACT',
      command: {
        actionType: 'clickNextPage',
        selector: action.selector,
        overlayConfig: settings.overlayHandling,
      },
    });
    if (!clickRes?.ok) {
      throw new Error(`PAGINATION_FAILURE: ${clickRes?.error || 'Could not click Next Page'}`);
    }

    // Wait for page transition according to configured mode
    const waitMode = cfg.waitMode || 'ajaxUpdate';
    if (waitMode === 'pageChange') {
      await this.waitEngine.executeWait(sessionId, tabId, {
        mode: 'withTimeout',
        condition: 'urlChanges',
        timeoutMs: cfg.pageChangeTimeoutMs || settings.defaultTimeoutMs,
      });
    } else if (waitMode === 'specificContent' && cfg.expectedText) {
      await this.waitEngine.executeWait(sessionId, tabId, {
        mode: 'withTimeout',
        condition: 'textAppears',
        text: cfg.expectedText,
        timeoutMs: cfg.pageChangeTimeoutMs || settings.defaultTimeoutMs,
      });
    } else {
      await this.waitEngine.executeWait(sessionId, tabId, {
        mode: 'withTimeout',
        condition: 'domChanges',
        timeoutMs: cfg.pageChangeTimeoutMs || settings.defaultTimeoutMs,
      });
    }

    if (cfg.delayBetweenPagesMs > 0) {
      await abortableSleep(cfg.delayBetweenPagesMs, signal);
    }

    // Verify new page is genuinely different (avoid processing same page twice)
    const afterFpRes = await this.tabManager.sendToTab(tabId, { type: 'CF_PAGE_FINGERPRINT' });
    const afterFingerprint = afterFpRes?.fingerprint || '';

    if (
      afterFingerprint &&
      (afterFingerprint === beforeFingerprint ||
        session.processedPageFingerprints.includes(afterFingerprint))
    ) {
      await this.sessionManager.log(
        sessionId,
        'Detected unchanged or already-processed page fingerprint after Next Page click. Stopping pagination.',
        'warn',
        action.id
      );
      return { hasNextPage: false, reason: 'duplicate_page_detected' };
    }

    const nextPage = session.currentPage + 1;
    await this.sessionManager.updateSession(sessionId, {
      currentPage: nextPage,
      totalPagesProcessed: (session.totalPagesProcessed || 0) + 1,
      currentButtonSerial: 0,
      processedPageFingerprints: [...session.processedPageFingerprints, beforeFingerprint].filter(Boolean),
    });

    await this.sessionManager.log(
      sessionId,
      `Transitioned to page ${nextPage}. Checkpoint saved.`,
      'info',
      action.id
    );

    return { hasNextPage: true, currentPage: nextPage };
  }
}
