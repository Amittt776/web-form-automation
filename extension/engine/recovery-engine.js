/**
 * Persistent Execution Recovery Engine: runs whenever the Manifest V3 Service Worker
 * restarts or wakes from suspension. Reconstructs sessions from IndexedDB checkpoints,
 * validates that windows & tabs still exist, and resumes only when safe.
 */

import { deleteCheckpoint, getAllCheckpoints } from '../storage/database.js';
import { getSettings } from '../storage/settings.js';

export class RecoveryEngine {
  constructor({ tabManager, windowManager, sessionManager, workflowEngine }) {
    this.tabManager = tabManager;
    this.windowManager = windowManager;
    this.sessionManager = sessionManager;
    this.workflowEngine = workflowEngine;
  }

  async recoverAfterRestart() {
    const settings = await getSettings();
    if (!settings.sessionRecovery?.enabled) return [];

    const checkpoints = await getAllCheckpoints().catch(() => []);
    const recoveredSessions = [];

    for (const cp of checkpoints) {
      if (!cp || !['running', 'waiting', 'paused', 'recovered'].includes(cp.status)) {
        continue;
      }

      // Restore automation-owned tab tracking first
      if (Array.isArray(cp.ownedTabsSnapshot)) {
        this.tabManager.restoreOwnedTabs(cp.ownedTabsSnapshot);
      }

      const winExists = await this.windowManager.windowExists(cp.windowId);
      const tabExists = await this.tabManager.tabExists(cp.mainTabId);

      if (!winExists || !tabExists) {
        await this.sessionManager.log(
          cp.sessionId,
          `Recovery skipped for "${cp.workflowName}": Window #${cp.windowId} or Tab #${cp.mainTabId} no longer exists.`,
          'warn'
        );
        await deleteCheckpoint(cp.sessionId).catch(() => {});
        continue;
      }

      const restored = this.sessionManager.restoreSessionObject({
        ...cp,
        status: 'recovered',
      });

      await this.sessionManager.log(
        restored.id,
        `Recovered session "${restored.workflowName}" after service worker restart (Page ${restored.currentPage}, Button #${restored.currentButtonSerial}). Awaiting safe resume.`,
        'warn'
      );

      // Only auto-resume if user explicitly enabled autoResumeSafeSteps and session was actively running
      if (settings.sessionRecovery.autoResumeSafeSteps && cp.status === 'running') {
        await this.sessionManager.resumeSession(restored.id);
        this.workflowEngine.runSession(restored.id, { resumingFromCheckpoint: true }).catch(() => {});
      }

      recoveredSessions.push(restored);
    }

    this.sessionManager.emitChange();
    return recoveredSessions;
  }
}
