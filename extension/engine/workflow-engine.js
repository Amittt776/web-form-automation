/**
 * Workflow Engine: orchestrates isolated session runs, retries (never infinite without explicit flag),
 * error handling policies, and checkpointing after every step.
 */

import { getSettings } from '../storage/settings.js';
import { ActionExecutor } from './action-executor.js';
import { ListProcessor } from './list-processor.js';
import { PaginationEngine } from './pagination-engine.js';
import { VariableManager } from './variable-manager.js';
import { WaitEngine, abortableSleep } from './wait-engine.js';

export class WorkflowEngine {
  constructor({ tabManager, windowManager, downloadManager, sessionManager }) {
    this.tabManager = tabManager;
    this.windowManager = windowManager;
    this.downloadManager = downloadManager;
    this.sessionManager = sessionManager;

    this.variableManager = new VariableManager();
    this.waitEngine = new WaitEngine({ tabManager, downloadManager, sessionManager });
    this.paginationEngine = new PaginationEngine({
      tabManager,
      sessionManager,
      waitEngine: this.waitEngine,
    });
    this.actionExecutor = new ActionExecutor({
      tabManager,
      windowManager,
      downloadManager,
      sessionManager,
      waitEngine: this.waitEngine,
      variableManager: this.variableManager,
      listProcessor: null,
      paginationEngine: this.paginationEngine,
    });
    this.listProcessor = new ListProcessor({
      tabManager,
      downloadManager,
      sessionManager,
      actionExecutor: this.actionExecutor,
    });
    this.actionExecutor.listProcessor = this.listProcessor;
  }

  async runSession(sessionId, { resumingFromCheckpoint = false } = {}) {
    const session = this.sessionManager.getSession(sessionId);
    if (!session) return;

    const settings = await getSettings();
    const signal = this.sessionManager.getSignal(sessionId);
    const actions = session.workflow?.actions || [];

    await this.sessionManager.updateSession(sessionId, {
      status: 'running',
      error: null,
    });
    await this.sessionManager.log(
      sessionId,
      resumingFromCheckpoint
        ? `Resuming workflow "${session.workflowName}" from step ${session.currentActionIndex + 1}.`
        : `Workflow "${session.workflowName}" started on Window #${session.windowId}, Tab #${session.mainTabId}.`,
      'info'
    );

    try {
      for (let i = session.currentActionIndex; i < actions.length; i++) {
        await this.sessionManager.waitIfPaused(sessionId);

        // Verify main tab still exists before executing step
        const tabAlive = await this.tabManager.tabExists(session.activeTabId);
        if (!tabAlive) {
          throw new Error(`TAB_CLOSED_UNEXPECTEDLY: Target tab #${session.activeTabId} no longer exists.`);
        }

        const action = actions[i];
        await this.sessionManager.updateSession(sessionId, {
          currentActionIndex: i,
          currentActionLabel: action.label || action.type,
        });

        await this.executeWithRetry(sessionId, action, settings, signal);

        // Post-action wait if configured
        if (action.postWait && action.postWait.mode && action.postWait.mode !== 'none') {
          await this.waitEngine.executeWait(sessionId, session.activeTabId, action.postWait);
        }
      }

      await this.sessionManager.markCompleted(sessionId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('SESSION_STOPPED')) {
        return;
      }
      await this.sessionManager.markFailed(sessionId, err);
    }
  }

  async executeWithRetry(sessionId, action, settings, signal) {
    const session = this.sessionManager.getSession(sessionId);
    const policy = {
      ...settings.retryPolicy,
      ...(action.errorHandling || {}),
    };
    const maxRetries = policy.unlimitedRetries ? Infinity : Math.max(0, Number(policy.maxRetries ?? 3));
    let attempt = 0;

    while (true) {
      try {
        await this.actionExecutor.executeAction(sessionId, session.activeTabId, action);
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('SESSION_STOPPED')) throw err;

        // Security challenges (CAPTCHA/OTP) always pause immediately for human action
        if (msg.includes('SECURITY_CHALLENGE')) {
          await this.sessionManager.pauseSession(sessionId, msg);
          await this.sessionManager.waitIfPaused(sessionId);
          continue;
        }

        attempt++;
        session.retryCounters[action.id] = attempt;

        if (attempt <= maxRetries && policy.defaultOnError !== 'skip' && policy.defaultOnError !== 'stop') {
          await this.sessionManager.log(
            sessionId,
            `Step "${action.label || action.type}" failed (attempt ${attempt}/${maxRetries === Infinity ? '∞' : maxRetries}): ${msg}. Retrying...`,
            'warn',
            action.id
          );
          await abortableSleep(Number(policy.retryDelayMs || 1500), signal);
          continue;
        }

        // Apply configured failure policy after retries exhausted
        switch (policy.defaultOnError) {
          case 'skip':
          case 'continue':
            await this.sessionManager.log(
              sessionId,
              `Skipping failed step "${action.label || action.type}": ${msg}`,
              'warn',
              action.id
            );
            return;
          case 'wait_longer':
            await this.sessionManager.log(
              sessionId,
              `Waiting longer (10s) before retrying "${action.label || action.type}"...`,
              'warn',
              action.id
            );
            await abortableSleep(10000, signal);
            attempt = Math.max(0, attempt - 1);
            continue;
          case 'pause':
            await this.sessionManager.pauseSession(
              sessionId,
              `Paused on error at "${action.label || action.type}": ${msg}`
            );
            await this.sessionManager.waitIfPaused(sessionId);
            attempt = 0;
            continue;
          case 'stop':
          default:
            throw err;
        }
      }
    }
  }
}
