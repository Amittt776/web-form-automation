/**
 * Advanced Waiting Engine: supports fixed delays, DOM conditions, loading overlays,
 * download initiation/completion, adjustable polling, live waiting timers, and timeout policies.
 */

import { getSettings } from '../storage/settings.js';

export function abortableSleep(ms, signal) {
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

export class WaitEngine {
  constructor({ tabManager, downloadManager, sessionManager }) {
    this.tabManager = tabManager;
    this.downloadManager = downloadManager;
    this.sessionManager = sessionManager;
  }

  async executeWait(sessionId, tabId, waitConfig = {}) {
    const mode = waitConfig.mode || 'none';
    if (mode === 'none') return { outcome: 'satisfied' };

    const settings = await getSettings();
    const signal = this.sessionManager.getSignal(sessionId);
    const timeoutMs =
      mode === 'indefinite' || waitConfig.unlimitedWait || settings.unlimitedWaitEnabled
        ? 0
        : Number(waitConfig.timeoutMs ?? settings.defaultTimeoutMs ?? 15000);
    const pollingIntervalMs = Number(
      waitConfig.pollingIntervalMs ?? settings.defaultPollingIntervalMs ?? 350
    );
    const condition = waitConfig.condition || 'fixedDelay';
    const label = waitConfig.label || `Waiting (${condition})`;

    await this.sessionManager.updateSession(
      sessionId,
      {
        status: 'waiting',
        waitState: {
          active: true,
          label,
          startedAt: Date.now(),
          timeoutMs,
        },
      },
      false
    );

    try {
      if (mode === 'fixedSeconds' || condition === 'fixedDelay') {
        const delayMs = Number(waitConfig.delayMs ?? (waitConfig.seconds ?? 1) * 1000);
        await abortableSleep(delayMs, signal);
        return { outcome: 'satisfied' };
      }

      if (condition === 'downloadStarts' || condition === 'downloadCompletes') {
        const dlMode = condition === 'downloadStarts' ? 'start' : 'complete';
        const record = await this.downloadManager.waitForDownload({
          sessionId,
          mode: dlMode,
          timeoutMs: timeoutMs || settings.downloadTimeoutMs || 60000,
        });
        return { outcome: 'satisfied', download: record };
      }

      // Content-script DOM/URL/Text/Overlay wait
      const res = await this.tabManager.sendToTab(tabId, {
        type: 'CF_WAIT_CONDITION',
        options: {
          condition,
          selector: waitConfig.selector || null,
          text: waitConfig.text || '',
          overlaySelectors: waitConfig.overlaySelectors || settings.overlayHandling.selectors,
          timeoutMs,
          unlimitedWait: mode === 'indefinite' || Boolean(waitConfig.unlimitedWait),
          pollingIntervalMs,
        },
      });

      if (!res?.ok) {
        throw new Error(res?.error || 'WAIT_TIMEOUT');
      }
      return { outcome: 'satisfied', result: res };
    } catch (err) {
      if (String(err?.message || '').includes('SESSION_STOPPED')) {
        throw err;
      }
      const onTimeout = waitConfig.onTimeout || 'pause';
      await this.sessionManager.log(
        sessionId,
        `Wait condition "${condition}" timed out (${err.message}). Policy: ${onTimeout}.`,
        'warn'
      );

      if (onTimeout === 'continue') return { outcome: 'continue' };
      if (onTimeout === 'skip') return { outcome: 'skip' };
      if (onTimeout === 'retry') return { outcome: 'retry' };
      if (onTimeout === 'pause') {
        await this.sessionManager.pauseSession(sessionId, `Paused on wait timeout: ${condition}`);
        await this.sessionManager.waitIfPaused(sessionId);
        return { outcome: 'resumed' };
      }
      throw err;
    } finally {
      const current = this.sessionManager.getSession(sessionId);
      if (current && current.status === 'waiting') {
        await this.sessionManager.updateSession(
          sessionId,
          {
            status: 'running',
            waitState: { active: false, label: '', startedAt: null, timeoutMs: 0 },
          },
          false
        );
      }
    }
  }
}
