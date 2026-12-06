import React, { useState } from 'react';
import { Plus, Save, ShieldCheck, Trash2 } from 'lucide-react';
import { ExtensionSettings, OverlayMode } from '../types/automation';

interface SettingsViewProps {
  settings: ExtensionSettings;
  authorizedOrigins: string[];
  onSaveSettings: (next: ExtensionSettings) => void;
  onRequestOriginPermission: (origin: string) => void;
  onRevokeOriginPermission: (origin: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  authorizedOrigins,
  onSaveSettings,
  onRequestOriginPermission,
  onRevokeOriginPermission,
}) => {
  const [draft, setDraft] = useState<ExtensionSettings>(() => JSON.parse(JSON.stringify(settings)));
  const [overlayInput, setOverlayInput] = useState(
    (settings.overlayHandling.selectors || []).join(', ')
  );
  const [newOrigin, setNewOrigin] = useState('');

  const handleSave = () => {
    const selectors = overlayInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    onSaveSettings({
      ...draft,
      overlayHandling: { ...draft.overlayHandling, selectors },
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
            Extension Settings & Permissions
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Configure waiting defaults, retry policy, background tab concurrency, loading overlay behavior, recovery checkpoints, and authorized websites.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSave}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
        >
          <Save className="w-3.5 h-3.5" />
          Save Settings
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Waiting & Timeouts */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Waiting Engine & Download Timeouts
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Default Action Timeout (ms)</label>
              <input
                type="number"
                min={1000}
                value={draft.defaultTimeoutMs}
                onChange={(e) =>
                  setDraft({ ...draft, defaultTimeoutMs: Number(e.target.value || 15000) })
                }
                className="w-full px-3 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Polling Interval (ms)</label>
              <input
                type="number"
                min={150}
                value={draft.defaultPollingIntervalMs}
                onChange={(e) =>
                  setDraft({ ...draft, defaultPollingIntervalMs: Number(e.target.value || 350) })
                }
                className="w-full px-3 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Download Timeout (ms)</label>
              <input
                type="number"
                min={5000}
                value={draft.downloadTimeoutMs}
                onChange={(e) =>
                  setDraft({ ...draft, downloadTimeoutMs: Number(e.target.value || 60000) })
                }
                className="w-full px-3 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 pt-5">
              <input
                type="checkbox"
                checked={draft.unlimitedWaitEnabled}
                onChange={(e) => setDraft({ ...draft, unlimitedWaitEnabled: e.target.checked })}
              />
              Allow unlimited wait mode globally
            </label>
          </div>
        </section>

        {/* Retry & Error Policy */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Retry & Error Handling Policy
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Max Retries</label>
              <input
                type="number"
                min={0}
                disabled={draft.retryPolicy.unlimitedRetries}
                value={draft.retryPolicy.maxRetries}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    retryPolicy: { ...draft.retryPolicy, maxRetries: Number(e.target.value || 0) },
                  })
                }
                className="w-full px-3 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-40"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Retry Delay (ms)</label>
              <input
                type="number"
                min={200}
                value={draft.retryPolicy.retryDelayMs}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    retryPolicy: { ...draft.retryPolicy, retryDelayMs: Number(e.target.value || 1500) },
                  })
                }
                className="w-full px-3 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Default Action on Error</label>
              <select
                value={draft.retryPolicy.defaultOnError}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    retryPolicy: { ...draft.retryPolicy, defaultOnError: e.target.value as any },
                  })
                }
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="pause">Pause session</option>
                <option value="retry">Retry</option>
                <option value="skip">Skip step</option>
                <option value="wait_longer">Wait longer</option>
                <option value="continue">Continue</option>
                <option value="stop">Stop session</option>
              </select>
            </div>
            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 pt-5">
              <input
                type="checkbox"
                checked={draft.retryPolicy.unlimitedRetries}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    retryPolicy: { ...draft.retryPolicy, unlimitedRetries: e.target.checked },
                  })
                }
              />
              Explicitly permit unlimited retries
            </label>
          </div>
        </section>

        {/* Background Tab Behavior */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Background Tab Processing Defaults
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Maximum Concurrent Child Tabs</label>
              <input
                type="number"
                min={1}
                max={12}
                value={draft.maxConcurrentTabs}
                onChange={(e) =>
                  setDraft({ ...draft, maxConcurrentTabs: Math.max(1, Number(e.target.value || 1)) })
                }
                className="w-full px-3 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Child Tab Scheduling</label>
              <select
                value={draft.backgroundTabBehavior.processingMode}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    backgroundTabBehavior: {
                      ...draft.backgroundTabBehavior,
                      processingMode: e.target.value as 'sequential' | 'concurrent',
                    },
                  })
                }
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="sequential">One child tab at a time</option>
                <option value="concurrent">Multiple child tabs simultaneously</option>
              </select>
            </div>
            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={draft.backgroundTabBehavior.openInBackground}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    backgroundTabBehavior: {
                      ...draft.backgroundTabBehavior,
                      openInBackground: e.target.checked,
                    },
                  })
                }
              />
              Open new tabs in background
            </label>
            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={draft.backgroundTabBehavior.keepOriginalTabActive}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    backgroundTabBehavior: {
                      ...draft.backgroundTabBehavior,
                      keepOriginalTabActive: e.target.checked,
                    },
                  })
                }
              />
              Keep original parent tab active
            </label>
            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={draft.defaultCloseAutomationTabs}
                onChange={(e) =>
                  setDraft({ ...draft, defaultCloseAutomationTabs: e.target.checked })
                }
              />
              Close completed automation-owned tabs
            </label>
            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={draft.backgroundTabBehavior.returnToParentTab}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    backgroundTabBehavior: {
                      ...draft.backgroundTabBehavior,
                      returnToParentTab: e.target.checked,
                    },
                  })
                }
              />
              Return to parent tab after child completes
            </label>
          </div>
        </section>

        {/* Loading Overlay & Persistent Recovery */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Overlay Handling & Persistent Recovery
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Default Overlay Mode</label>
              <select
                value={draft.overlayHandling.mode}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    overlayHandling: {
                      ...draft.overlayHandling,
                      mode: e.target.value as OverlayMode,
                    },
                  })
                }
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="MODE_A">MODE A — Wait for overlay to disappear</option>
                <option value="MODE_B">MODE B — DOM interaction mode</option>
                <option value="MODE_C">MODE C — Wait and retry</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Log Retention (days)</label>
              <input
                type="number"
                min={1}
                max={365}
                value={draft.logRetentionDays}
                onChange={(e) =>
                  setDraft({ ...draft, logRetentionDays: Number(e.target.value || 14) })
                }
                className="w-full px-3 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-slate-500 mb-1">
                Overlay CSS Selectors (comma-separated)
              </label>
              <input
                type="text"
                value={overlayInput}
                onChange={(e) => setOverlayInput(e.target.value)}
                className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Checkpoint Interval (sec)</label>
              <input
                type="number"
                min={2}
                value={draft.sessionRecovery.checkpointIntervalSec}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    sessionRecovery: {
                      ...draft.sessionRecovery,
                      checkpointIntervalSec: Number(e.target.value || 5),
                    },
                  })
                }
                className="w-full px-3 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="space-y-2 pt-2">
              <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={draft.sessionRecovery.enabled}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      sessionRecovery: { ...draft.sessionRecovery, enabled: e.target.checked },
                    })
                  }
                />
                Enable MV3 service-worker restart recovery
              </label>
              <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={draft.sessionRecovery.autoResumeSafeSteps}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      sessionRecovery: {
                        ...draft.sessionRecovery,
                        autoResumeSafeSteps: e.target.checked,
                      },
                    })
                  }
                />
                Auto-resume verified safe checkpoints
              </label>
            </div>
          </div>
        </section>
      </div>

      {/* Website Permission Management (Optional Host Permissions) */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Website Permission Management (Optional Host Permissions)
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              ChromeFlow requests access only to websites you explicitly authorize. No passwords, cookies, or authentication tokens are stored, and CAPTCHA/OTP checks are never bypassed.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={newOrigin}
            onChange={(e) => setNewOrigin(e.target.value)}
            placeholder="https://portal.agency.gov/*"
            className="flex-1 min-w-[240px] px-3 py-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
          />
          <button
            type="button"
            onClick={() => {
              if (!newOrigin.trim()) return;
              onRequestOriginPermission(newOrigin.trim());
              setNewOrigin('');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Authorize Website
          </button>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
          {authorizedOrigins.length === 0 ? (
            <div className="p-4 text-xs text-slate-500">No websites authorized yet.</div>
          ) : (
            authorizedOrigins.map((origin) => (
              <div
                key={origin}
                className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
              >
                <span className="font-mono text-slate-800 dark:text-slate-200">{origin}</span>
                <button
                  type="button"
                  onClick={() => onRevokeOriginPermission(origin)}
                  className="inline-flex items-center gap-1 text-red-700 dark:text-red-400 hover:underline whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Revoke
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Chrome Extension Deployment Quick Guide */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2 text-xs text-slate-600 dark:text-slate-400">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Loading into Chrome (Manifest V3)
        </h2>
        <ol className="list-decimal list-inside space-y-1 leading-relaxed">
          <li>
            Build the dashboard bundle into the extension directory with{' '}
            <code className="font-mono text-slate-800 dark:text-slate-200">
              npm run build:extension
            </code>
            .
          </li>
          <li>
            Open <code className="font-mono text-slate-800 dark:text-slate-200">chrome://extensions</code>{' '}
            in Google Chrome and enable Developer Mode.
          </li>
          <li>
            Click <strong className="font-medium text-slate-800 dark:text-slate-200">Load unpacked</strong>{' '}
            and select the <code className="font-mono text-slate-800 dark:text-slate-200">extension/</code>{' '}
            directory containing <code className="font-mono text-slate-800 dark:text-slate-200">manifest.json</code>.
          </li>
          <li>
            Click the ChromeFlow toolbar icon to open this centralized dashboard as a dedicated extension page.
          </li>
        </ol>
      </section>
    </div>
  );
};
