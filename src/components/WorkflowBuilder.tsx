import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Crosshair,
  Download,
  FlaskConical,
  GripVertical,
  Play,
  Plus,
  Save,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ACTION_CATALOG, SELECTOR_STRATEGIES, createActionFromCatalog } from '../data/actionCatalog';
import {
  ActionType,
  BrowserWindowInfo,
  ElementSelector,
  OverlayMode,
  WorkflowAction,
  WorkflowDefinition,
} from '../types/automation';

interface WorkflowBuilderProps {
  workflows: WorkflowDefinition[];
  windows: BrowserWindowInfo[];
  selectedWorkflowId: string;
  onSelectWorkflow: (id: string) => void;
  onSaveWorkflow: (wf: WorkflowDefinition) => void;
  onDeleteWorkflow: (id: string) => void;
  onRunWorkflow: (wf: WorkflowDefinition, windowId: number, tabId: number) => void;
  onActivateVisualPicker: (
    windowId: number,
    tabId: number,
    onCaptured: (selector: ElementSelector) => void
  ) => void;
  onTestSelector: (
    tabId: number,
    selector: ElementSelector
  ) => Promise<{ matchCount: number; samples: Array<{ serial: number; tag: string; text: string }> }>;
  onNotify: (kind: 'info' | 'success' | 'warn' | 'error', title: string, detail?: string) => void;
}

export const WorkflowBuilder: React.FC<WorkflowBuilderProps> = ({
  workflows,
  windows,
  selectedWorkflowId,
  onSelectWorkflow,
  onSaveWorkflow,
  onDeleteWorkflow,
  onRunWorkflow,
  onActivateVisualPicker,
  onTestSelector,
  onNotify,
}) => {
  const currentSource =
    workflows.find((w) => w.id === selectedWorkflowId) || workflows[0] || null;

  const [draft, setDraft] = useState<WorkflowDefinition | null>(() =>
    currentSource ? JSON.parse(JSON.stringify(currentSource)) : null
  );
  const [selectedActionId, setSelectedActionId] = useState<string>(
    currentSource?.actions[0]?.id || ''
  );
  const [targetWindowId, setTargetWindowId] = useState<number>(windows[0]?.id || 0);
  const [targetTabId, setTargetTabId] = useState<number>(windows[0]?.tabs[0]?.id || 0);
  const [showAddActionModal, setShowAddActionModal] = useState(false);
  const [actionSearch, setActionSearch] = useState('');
  const [actionCategory, setActionCategory] = useState<string>('All');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [testResult, setTestResult] = useState<{
    matchCount: number;
    samples: Array<{ serial: number; tag: string; text: string }>;
  } | null>(null);
  const [inspectorTab, setInspectorTab] = useState<'general' | 'waiting' | 'overlay' | 'errors'>('general');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sync draft when user picks another workflow from the list
  const loadWorkflowIntoDraft = (wf: WorkflowDefinition) => {
    onSelectWorkflow(wf.id);
    setDraft(JSON.parse(JSON.stringify(wf)));
    setSelectedActionId(wf.actions[0]?.id || '');
    setTestResult(null);
  };

  const activeWindow = windows.find((w) => w.id === targetWindowId) || windows[0];
  const effectiveTabId =
    activeWindow?.tabs.some((t) => t.id === targetTabId)
      ? targetTabId
      : activeWindow?.tabs[0]?.id || 0;

  const selectedAction = useMemo(
    () => draft?.actions.find((a) => a.id === selectedActionId) || null,
    [draft, selectedActionId]
  );

  const updateDraft = (patch: Partial<WorkflowDefinition>) => {
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const updateSelectedAction = (updater: (action: WorkflowAction) => WorkflowAction) => {
    if (!draft || !selectedActionId) return;
    setDraft({
      ...draft,
      actions: draft.actions.map((a) => (a.id === selectedActionId ? updater(a) : a)),
    });
  };

  const handleCreateNewWorkflow = () => {
    const wf: WorkflowDefinition = {
      id: `wf_${Date.now()}`,
      name: 'Untitled Automation Workflow',
      description: 'Custom visual workflow sequence.',
      category: 'Custom',
      backgroundTabConfig: {
        openInBackground: true,
        keepOriginalTabActive: true,
        processingMode: 'sequential',
        maxConcurrentTabs: 3,
        waitForTabLoad: true,
        closeCompletedChildTabs: true,
        returnToParentTab: true,
      },
      initialVariables: {},
      actions: [createActionFromCatalog('clickElement')],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    onSaveWorkflow(wf);
    loadWorkflowIntoDraft(wf);
    onNotify('success', 'Workflow created', wf.name);
  };

  const handleDuplicateWorkflow = () => {
    if (!draft) return;
    const copy: WorkflowDefinition = {
      ...JSON.parse(JSON.stringify(draft)),
      id: `wf_${Date.now()}`,
      name: `${draft.name} (Copy)`,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    onSaveWorkflow(copy);
    loadWorkflowIntoDraft(copy);
    onNotify('success', 'Workflow duplicated', copy.name);
  };

  const handleExportJson = () => {
    if (!draft) return;
    const blob = new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${draft.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('info', 'Exported workflow JSON', a.download);
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        if (!parsed.name || !Array.isArray(parsed.actions)) {
          throw new Error('Invalid workflow JSON schema.');
        }
        const imported: WorkflowDefinition = {
          ...parsed,
          id: `wf_imp_${Date.now()}`,
          updatedAt: Date.now(),
          createdAt: Date.now(),
        };
        onSaveWorkflow(imported);
        loadWorkflowIntoDraft(imported);
        onNotify('success', 'Workflow imported', imported.name);
      } catch (err: any) {
        onNotify('error', 'Import failed', err?.message || 'Could not parse JSON file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleAddAction = (type: ActionType) => {
    if (!draft) return;
    const newAction = createActionFromCatalog(type);
    const nextActions = [...draft.actions, newAction];
    setDraft({ ...draft, actions: nextActions });
    setSelectedActionId(newAction.id);
    setShowAddActionModal(false);
    setTestResult(null);
  };

  const handleDuplicateAction = (action: WorkflowAction) => {
    if (!draft) return;
    const copy: WorkflowAction = {
      ...JSON.parse(JSON.stringify(action)),
      id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label: `${action.label} (Copy)`,
    };
    const idx = draft.actions.findIndex((a) => a.id === action.id);
    const next = [...draft.actions];
    next.splice(idx + 1, 0, copy);
    setDraft({ ...draft, actions: next });
    setSelectedActionId(copy.id);
  };

  const handleRemoveAction = (id: string) => {
    if (!draft) return;
    const next = draft.actions.filter((a) => a.id !== id);
    setDraft({ ...draft, actions: next });
    if (selectedActionId === id) {
      setSelectedActionId(next[0]?.id || '');
    }
  };

  const moveAction = (from: number, to: number) => {
    if (!draft || to < 0 || to >= draft.actions.length || from === to) return;
    const copy = [...draft.actions];
    const [item] = copy.splice(from, 1);
    copy.splice(to, 0, item);
    setDraft({ ...draft, actions: copy });
  };

  const handleTestCurrentSelector = async () => {
    if (!selectedAction?.selector?.value) {
      onNotify('warn', 'Enter a selector first', 'Provide a selector value or use Visual Picker.');
      return;
    }
    try {
      const res = await onTestSelector(effectiveTabId, selectedAction.selector);
      setTestResult(res);
      onNotify(
        res.matchCount > 0 ? 'success' : 'warn',
        `Selector matched ${res.matchCount} element${res.matchCount === 1 ? '' : 's'}`,
        res.matchCount === 0
          ? 'Open the Target Test Page or verify selector strategy.'
          : 'Matching elements were highlighted.'
      );
    } catch (err: any) {
      onNotify('error', 'Selector test failed', err?.message);
    }
  };

  const categories = ['All', ...Array.from(new Set(ACTION_CATALOG.map((a) => a.category)))];
  const filteredCatalog = ACTION_CATALOG.filter((item) => {
    if (actionCategory !== 'All' && item.category !== actionCategory) return false;
    if (!actionSearch.trim()) return true;
    const q = actionSearch.toLowerCase();
    return (
      item.label.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q)
    );
  });

  if (!draft) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">No workflows saved yet.</p>
        <button
          type="button"
          onClick={handleCreateNewWorkflow}
          className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
        >
          <Plus className="w-3.5 h-3.5" />
          Create First Workflow
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
            Visual Workflow Builder
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Assemble, reorder, and configure 32 browser automation actions without writing JavaScript.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleImportJson}
            className="hidden"
          />
          <button
            type="button"
            onClick={handleCreateNewWorkflow}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New
          </button>
          <button
            type="button"
            onClick={handleDuplicateWorkflow}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5" />
            Duplicate
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            Import JSON
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => {
              onSaveWorkflow(draft);
              onNotify('success', 'Workflow saved', draft.name);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            Save Workflow
          </button>
        </div>
      </div>

      {/* Workflow Selector & Run Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
        <div className="lg:col-span-3">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
            Active Workflow
          </label>
          <select
            value={draft.id}
            onChange={(e) => {
              const found = workflows.find((w) => w.id === e.target.value);
              if (found) loadWorkflowIntoDraft(found);
            }}
            className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
          >
            {workflows.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-3">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
            Workflow Name
          </label>
          <input
            type="text"
            value={draft.name}
            onChange={(e) => updateDraft({ name: e.target.value })}
            className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="lg:col-span-2">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
            Target Window
          </label>
          <select
            value={activeWindow?.id || 0}
            onChange={(e) => {
              const winId = Number(e.target.value);
              setTargetWindowId(winId);
              const w = windows.find((x) => x.id === winId);
              if (w?.tabs[0]) setTargetTabId(w.tabs[0].id);
            }}
            className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
          >
            {windows.map((w) => (
              <option key={w.id} value={w.id}>
                {w.label}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
            Target Tab
          </label>
          <select
            value={effectiveTabId}
            onChange={(e) => setTargetTabId(Number(e.target.value))}
            className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
          >
            {(activeWindow?.tabs || []).map((t) => (
              <option key={t.id} value={t.id}>
                #{t.id} {t.title}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2 flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onSaveWorkflow(draft);
              if (activeWindow && effectiveTabId) {
                onRunWorkflow(draft, activeWindow.id, effectiveTabId);
              }
            }}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            Run Now
          </button>
          {workflows.length > 1 && (
            <button
              type="button"
              onClick={() => onDeleteWorkflow(draft.id)}
              title="Delete workflow"
              className="p-2 rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Main Split: Action Sequence (Left) + Action Configuration Panel (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Action Sequence List */}
        <div className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Action Sequence
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {draft.actions.length} steps · Drag rows to reorder
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddActionModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Action
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[540px] overflow-y-auto">
            {draft.actions.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No actions in this workflow yet. Click Add Action to begin.
              </div>
            ) : (
              draft.actions.map((action, index) => {
                const active = action.id === selectedActionId;
                const cat = ACTION_CATALOG.find((c) => c.type === action.type);
                return (
                  <div
                    key={action.id}
                    draggable
                    onDragStart={() => setDragIndex(index)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIndex !== null) moveAction(dragIndex, index);
                      setDragIndex(null);
                    }}
                    onClick={() => {
                      setSelectedActionId(action.id);
                      setTestResult(null);
                    }}
                    className={`px-3.5 py-3 flex items-center gap-2.5 cursor-pointer transition-colors ${
                      active
                        ? 'bg-blue-50/70 dark:bg-blue-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <GripVertical className="w-4 h-4 text-slate-400 shrink-0 cursor-grab" />
                    <span className="w-6 text-xs font-mono tabular-nums text-slate-400 shrink-0">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {action.label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {cat?.label || action.type}
                        {action.selector?.value ? ` · ${action.selector.strategy}: ${action.selector.value}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          moveAction(index, index - 1);
                        }}
                        disabled={index === 0}
                        aria-label="Move step up"
                        className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          moveAction(index, index + 1);
                        }}
                        disabled={index === draft.actions.length - 1}
                        aria-label="Move step down"
                        className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDuplicateAction(action);
                        }}
                        aria-label="Duplicate step"
                        className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveAction(action.id);
                        }}
                        aria-label="Remove step"
                        className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Workflow Background Tab Settings Footer */}
          <div className="px-4 py-3.5 bg-slate-50/70 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Workflow Child-Tab Processing
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={draft.backgroundTabConfig.openInBackground}
                  onChange={(e) =>
                    updateDraft({
                      backgroundTabConfig: {
                        ...draft.backgroundTabConfig,
                        openInBackground: e.target.checked,
                      },
                    })
                  }
                />
                Open child tabs in background
              </label>
              <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={draft.backgroundTabConfig.keepOriginalTabActive}
                  onChange={(e) =>
                    updateDraft({
                      backgroundTabConfig: {
                        ...draft.backgroundTabConfig,
                        keepOriginalTabActive: e.target.checked,
                      },
                    })
                  }
                />
                Keep original tab active
              </label>
              <div>
                <span className="block text-[11px] text-slate-500 mb-1">Child Tab Mode</span>
                <select
                  value={draft.backgroundTabConfig.processingMode}
                  onChange={(e) =>
                    updateDraft({
                      backgroundTabConfig: {
                        ...draft.backgroundTabConfig,
                        processingMode: e.target.value as 'sequential' | 'concurrent',
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
                >
                  <option value="sequential">Sequential (1 at a time)</option>
                  <option value="concurrent">Concurrent Pool</option>
                </select>
              </div>
              <div>
                <span className="block text-[11px] text-slate-500 mb-1">Max Simultaneous Tabs</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={draft.backgroundTabConfig.maxConcurrentTabs}
                  onChange={(e) =>
                    updateDraft({
                      backgroundTabConfig: {
                        ...draft.backgroundTabConfig,
                        maxConcurrentTabs: Math.max(1, Number(e.target.value || 1)),
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Action Configuration Panel */}
        <div className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {!selectedAction ? (
            <div className="p-12 text-center text-xs text-slate-500 dark:text-slate-400">
              Select an action from the sequence to configure its selector, parameters, wait conditions, overlay mode, and error policy.
            </div>
          ) : (
            <div>
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Action Configuration
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {ACTION_CATALOG.find((a) => a.type === selectedAction.type)?.description}
                  </p>
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {(
                    [
                      { id: 'general', label: 'Parameters' },
                      { id: 'waiting', label: 'Waiting' },
                      { id: 'overlay', label: 'Overlay' },
                      { id: 'errors', label: 'Error Policy' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setInspectorTab(t.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        inspectorTab === t.id
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-5 space-y-5">
                {inspectorTab === 'general' && (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                          Step Label
                        </label>
                        <input
                          type="text"
                          value={selectedAction.label}
                          onChange={(e) =>
                            updateSelectedAction((a) => ({ ...a, label: e.target.value }))
                          }
                          className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                          Action Type
                        </label>
                        <select
                          value={selectedAction.type}
                          onChange={(e) => {
                            const replacement = createActionFromCatalog(e.target.value as ActionType);
                            updateSelectedAction((a) => ({
                              ...replacement,
                              id: a.id,
                            }));
                          }}
                          className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                        >
                          {ACTION_CATALOG.map((cat) => (
                            <option key={cat.type} value={cat.type}>
                              {cat.category} — {cat.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Element Selector Section */}
                    {(selectedAction.selector ||
                      ACTION_CATALOG.find((c) => c.type === selectedAction.type)?.requiresSelector) && (
                      <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            Target Element Selector
                          </h3>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                onActivateVisualPicker(activeWindow?.id || 0, effectiveTabId, (captured) => {
                                  updateSelectedAction((a) => ({
                                    ...a,
                                    selector: {
                                      ...(a.selector || { strategy: 'css', value: '', index: 0 }),
                                      ...captured,
                                    },
                                  }));
                                })
                              }
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 whitespace-nowrap"
                            >
                              <Crosshair className="w-3.5 h-3.5" />
                              Visual Picker
                            </button>
                            <button
                              type="button"
                              onClick={handleTestCurrentSelector}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                            >
                              <FlaskConical className="w-3.5 h-3.5" />
                              Test Selector
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                          <div className="md:col-span-4">
                            <label className="block text-[11px] text-slate-500 mb-1">Strategy</label>
                            <select
                              value={selectedAction.selector?.strategy || 'css'}
                              onChange={(e) =>
                                updateSelectedAction((a) => ({
                                  ...a,
                                  selector: {
                                    ...(a.selector || { value: '', index: 0 }),
                                    strategy: e.target.value as ElementSelector['strategy'],
                                  },
                                }))
                              }
                              className="w-full px-2.5 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                            >
                              {SELECTOR_STRATEGIES.map((s) => (
                                <option key={s.value} value={s.value}>
                                  {s.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="md:col-span-6">
                            <label className="block text-[11px] text-slate-500 mb-1">Selector Value</label>
                            <input
                              type="text"
                              value={selectedAction.selector?.value || ''}
                              placeholder={
                                SELECTOR_STRATEGIES.find(
                                  (s) => s.value === (selectedAction.selector?.strategy || 'css')
                                )?.placeholder
                              }
                              onChange={(e) =>
                                updateSelectedAction((a) => ({
                                  ...a,
                                  selector: {
                                    ...(a.selector || { strategy: 'css', index: 0 }),
                                    value: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-2.5 py-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                            />
                          </div>

                          <div className="md:col-span-2">
                            <label className="block text-[11px] text-slate-500 mb-1">Index</label>
                            <input
                              type="number"
                              min={0}
                              value={selectedAction.selector?.index ?? 0}
                              onChange={(e) =>
                                updateSelectedAction((a) => ({
                                  ...a,
                                  selector: {
                                    ...(a.selector || { strategy: 'css', value: '' }),
                                    index: Math.max(0, Number(e.target.value || 0)),
                                  },
                                }))
                              }
                              className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                            />
                          </div>
                        </div>

                        {testResult && (
                          <div className="text-xs px-3 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                            <div className="font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                              Match preview: {testResult.matchCount} element
                              {testResult.matchCount === 1 ? '' : 's'} matched
                            </div>
                            {testResult.samples.length > 0 && (
                              <div className="mt-1.5 space-y-1 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                                {testResult.samples.slice(0, 4).map((s) => (
                                  <div key={s.serial} className="truncate">
                                    #{s.serial} &lt;{s.tag}&gt; {s.text ? `"${s.text}"` : ''}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Action-Specific Controls */}
                    <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
                      <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Action Settings
                      </h3>

                      {/* Repeated Click Automation Panel */}
                      {['clickElement', 'clickLink', 'doubleClick'].includes(selectedAction.type) && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">
                              Number of Clicks
                            </label>
                            <input
                              type="number"
                              min={1}
                              disabled={Boolean(selectedAction.config.repeatIndefinitely)}
                              value={selectedAction.config.clickCount ?? 1}
                              onChange={(e) =>
                                updateSelectedAction((a) => ({
                                  ...a,
                                  config: { ...a.config, clickCount: Number(e.target.value || 1) },
                                }))
                              }
                              className="w-full px-2.5 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-40"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">
                              Delay Between Clicks (ms)
                            </label>
                            <input
                              type="number"
                              min={0}
                              value={selectedAction.config.delayBetweenClicksMs ?? 500}
                              onChange={(e) =>
                                updateSelectedAction((a) => ({
                                  ...a,
                                  config: {
                                    ...a.config,
                                    delayBetweenClicksMs: Number(e.target.value || 0),
                                  },
                                }))
                              }
                              className="w-full px-2.5 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">
                              After-Click Wait Behavior
                            </label>
                            <select
                              value={selectedAction.config.afterClickWait || 'none'}
                              onChange={(e) =>
                                updateSelectedAction((a) => ({
                                  ...a,
                                  config: { ...a.config, afterClickWait: e.target.value },
                                }))
                              }
                              className="w-full px-2.5 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                            >
                              <option value="none">Click again immediately (after delay)</option>
                              <option value="domChanges">Wait for DOM changes</option>
                              <option value="urlChanges">Wait for URL change</option>
                              <option value="buttonDisappears">Wait for button to disappear</option>
                              <option value="otherElementAppears">Wait for another element</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">
                              Stop After N Successes (0 = no cap)
                            </label>
                            <input
                              type="number"
                              min={0}
                              value={selectedAction.config.stopAfterSuccesses ?? 0}
                              onChange={(e) =>
                                updateSelectedAction((a) => ({
                                  ...a,
                                  config: {
                                    ...a.config,
                                    stopAfterSuccesses: Number(e.target.value || 0),
                                  },
                                }))
                              }
                              className="w-full px-2.5 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                            />
                          </div>

                          <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                              <input
                                type="checkbox"
                                checked={Boolean(selectedAction.config.repeatIndefinitely)}
                                onChange={(e) =>
                                  updateSelectedAction((a) => ({
                                    ...a,
                                    config: { ...a.config, repeatIndefinitely: e.target.checked },
                                  }))
                                }
                              />
                              Repeat indefinitely until stopped
                            </label>
                            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                              <input
                                type="checkbox"
                                checked={Boolean(selectedAction.config.waitForSuccessMessage)}
                                onChange={(e) =>
                                  updateSelectedAction((a) => ({
                                    ...a,
                                    config: { ...a.config, waitForSuccessMessage: e.target.checked },
                                  }))
                                }
                              />
                              Wait for success message
                            </label>
                            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                              <input
                                type="checkbox"
                                checked={Boolean(selectedAction.config.refreshAfterClick)}
                                onChange={(e) =>
                                  updateSelectedAction((a) => ({
                                    ...a,
                                    config: { ...a.config, refreshAfterClick: e.target.checked },
                                  }))
                                }
                              />
                              Refresh page after every click
                            </label>
                            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                              <input
                                type="checkbox"
                                checked={Boolean(selectedAction.config.closeTabAfterClick)}
                                onChange={(e) =>
                                  updateSelectedAction((a) => ({
                                    ...a,
                                    config: { ...a.config, closeTabAfterClick: e.target.checked },
                                  }))
                                }
                              />
                              Close automation tab after click
                            </label>
                          </div>

                          {selectedAction.config.waitForSuccessMessage && (
                            <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className="block text-[11px] text-slate-500 mb-1">
                                  Expected Success Text
                                </label>
                                <input
                                  type="text"
                                  value={selectedAction.config.successText || ''}
                                  onChange={(e) =>
                                    updateSelectedAction((a) => ({
                                      ...a,
                                      config: { ...a.config, successText: e.target.value },
                                    }))
                                  }
                                  placeholder="e.g. Approved successfully"
                                  className="w-full px-2.5 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                                />
                              </div>
                              <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 pt-5">
                                <input
                                  type="checkbox"
                                  checked={Boolean(selectedAction.config.continueWithoutSuccess)}
                                  onChange={(e) =>
                                    updateSelectedAction((a) => ({
                                      ...a,
                                      config: {
                                        ...a.config,
                                        continueWithoutSuccess: e.target.checked,
                                      },
                                    }))
                                  }
                                />
                                Continue if success text does not appear
                              </label>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Vertical List Processor + Pagination Panel */}
                      {selectedAction.type === 'processVerticalList' && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">
                              Button Selection Scope
                            </label>
                            <select
                              value={selectedAction.config.selectionMode || 'all'}
                              onChange={(e) =>
                                updateSelectedAction((a) => ({
                                  ...a,
                                  config: { ...a.config, selectionMode: e.target.value },
                                }))
                              }
                              className="w-full px-2.5 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                            >
                              <option value="all">Process all matching buttons</option>
                              <option value="selected">Selected serial numbers (e.g. 1,3,5)</option>
                              <option value="range">Range of serial numbers</option>
                            </select>
                          </div>

                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">
                              Checkpoint Resume Behavior
                            </label>
                            <select
                              value={selectedAction.config.resumeMode || 'resume'}
                              onChange={(e) =>
                                updateSelectedAction((a) => ({
                                  ...a,
                                  config: { ...a.config, resumeMode: e.target.value },
                                }))
                              }
                              className="w-full px-2.5 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                            >
                              <option value="resume">Resume from last processed button</option>
                              <option value="restart">Restart from first button</option>
                              <option value="fromSerial">Start from specific serial number</option>
                            </select>
                          </div>

                          {selectedAction.config.selectionMode === 'selected' && (
                            <div className="md:col-span-2">
                              <label className="block text-[11px] text-slate-500 mb-1">
                                Selected Serial Numbers (comma-separated)
                              </label>
                              <input
                                type="text"
                                value={selectedAction.config.selectedSerials || ''}
                                placeholder="1, 2, 5, 8"
                                onChange={(e) =>
                                  updateSelectedAction((a) => ({
                                    ...a,
                                    config: { ...a.config, selectedSerials: e.target.value },
                                  }))
                                }
                                className="w-full px-2.5 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                              />
                            </div>
                          )}

                          {selectedAction.config.selectionMode === 'range' && (
                            <>
                              <div>
                                <label className="block text-[11px] text-slate-500 mb-1">Start Serial</label>
                                <input
                                  type="number"
                                  min={1}
                                  value={selectedAction.config.rangeStart ?? 1}
                                  onChange={(e) =>
                                    updateSelectedAction((a) => ({
                                      ...a,
                                      config: { ...a.config, rangeStart: Number(e.target.value || 1) },
                                    }))
                                  }
                                  className="w-full px-2.5 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] text-slate-500 mb-1">End Serial</label>
                                <input
                                  type="number"
                                  min={1}
                                  value={selectedAction.config.rangeEnd ?? 15}
                                  onChange={(e) =>
                                    updateSelectedAction((a) => ({
                                      ...a,
                                      config: { ...a.config, rangeEnd: Number(e.target.value || 15) },
                                    }))
                                  }
                                  className="w-full px-2.5 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                                />
                              </div>
                            </>
                          )}

                          {selectedAction.config.resumeMode === 'fromSerial' && (
                            <div>
                              <label className="block text-[11px] text-slate-500 mb-1">
                                Start From Serial #
                              </label>
                              <input
                                type="number"
                                min={1}
                                value={selectedAction.config.startSerial ?? 1}
                                onChange={(e) =>
                                  updateSelectedAction((a) => ({
                                    ...a,
                                    config: { ...a.config, startSerial: Number(e.target.value || 1) },
                                  }))
                                }
                                className="w-full px-2.5 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                              />
                            </div>
                          )}

                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">
                              Delay Between Items (ms)
                            </label>
                            <input
                              type="number"
                              min={0}
                              value={selectedAction.config.delayBetweenItemsMs ?? 700}
                              onChange={(e) =>
                                updateSelectedAction((a) => ({
                                  ...a,
                                  config: {
                                    ...a.config,
                                    delayBetweenItemsMs: Number(e.target.value || 0),
                                  },
                                }))
                              }
                              className="w-full px-2.5 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                            />
                          </div>

                          <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                              <input
                                type="checkbox"
                                checked={selectedAction.config.skipCompleted !== false}
                                onChange={(e) =>
                                  updateSelectedAction((a) => ({
                                    ...a,
                                    config: { ...a.config, skipCompleted: e.target.checked },
                                  }))
                                }
                              />
                              Skip already-completed records
                            </label>
                            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                              <input
                                type="checkbox"
                                checked={Boolean(selectedAction.config.expectNewTab)}
                                onChange={(e) =>
                                  updateSelectedAction((a) => ({
                                    ...a,
                                    config: { ...a.config, expectNewTab: e.target.checked },
                                  }))
                                }
                              />
                              Detect & process child tab per button
                            </label>
                            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                              <input
                                type="checkbox"
                                checked={Boolean(selectedAction.config.waitForDownload)}
                                onChange={(e) =>
                                  updateSelectedAction((a) => ({
                                    ...a,
                                    config: { ...a.config, waitForDownload: e.target.checked },
                                  }))
                                }
                              />
                              Wait for download completion
                            </label>
                            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                              <input
                                type="checkbox"
                                checked={selectedAction.config.closeChildTab !== false}
                                onChange={(e) =>
                                  updateSelectedAction((a) => ({
                                    ...a,
                                    config: { ...a.config, closeChildTab: e.target.checked },
                                  }))
                                }
                              />
                              Close automation child tab after completion
                            </label>
                            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 sm:col-span-2">
                              <input
                                type="checkbox"
                                checked={Boolean(selectedAction.config.enableAutoPagination)}
                                onChange={(e) =>
                                  updateSelectedAction((a) => ({
                                    ...a,
                                    config: { ...a.config, enableAutoPagination: e.target.checked },
                                  }))
                                }
                              />
                              Enable Automatic Pagination Engine after each page completes
                            </label>
                          </div>

                          {selectedAction.config.enableAutoPagination && (
                            <div className="md:col-span-2 pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className="block text-[11px] text-slate-500 mb-1">
                                  Next Page Button Selector (CSS / dataAttr)
                                </label>
                                <input
                                  type="text"
                                  value={selectedAction.config.nextPageSelector?.value || ''}
                                  onChange={(e) =>
                                    updateSelectedAction((a) => ({
                                      ...a,
                                      config: {
                                        ...a.config,
                                        nextPageSelector: {
                                          ...(a.config.nextPageSelector || { strategy: 'css' }),
                                          value: e.target.value,
                                        },
                                      },
                                    }))
                                  }
                                  className="w-full px-2.5 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] text-slate-500 mb-1">
                                  Max Pages (or check Unlimited)
                                </label>
                                <div className="flex items-center gap-2">
                                  <input
                                    type="number"
                                    min={1}
                                    disabled={Boolean(selectedAction.config.pagination?.unlimitedPages)}
                                    value={selectedAction.config.pagination?.maxPages ?? 5}
                                    onChange={(e) =>
                                      updateSelectedAction((a) => ({
                                        ...a,
                                        config: {
                                          ...a.config,
                                          pagination: {
                                            ...(a.config.pagination || {}),
                                            maxPages: Number(e.target.value || 1),
                                          },
                                        },
                                      }))
                                    }
                                    className="w-24 px-2.5 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-40"
                                  />
                                  <label className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                                    <input
                                      type="checkbox"
                                      checked={Boolean(selectedAction.config.pagination?.unlimitedPages)}
                                      onChange={(e) =>
                                        updateSelectedAction((a) => ({
                                          ...a,
                                          config: {
                                            ...a.config,
                                            pagination: {
                                              ...(a.config.pagination || {}),
                                              unlimitedPages: e.target.checked,
                                            },
                                          },
                                        }))
                                      }
                                    />
                                    Unlimited pages
                                  </label>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Type / Paste Text / Save Variable / Copy Text */}
                      {['typeText', 'pasteText', 'copyText', 'saveVariable', 'useVariable'].includes(
                        selectedAction.type
                      ) && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
                          {['typeText', 'pasteText', 'saveVariable'].includes(selectedAction.type) && (
                            <div className="md:col-span-2">
                              <label className="block text-[11px] text-slate-500 mb-1">
                                Value / Template (supports {'{{copied_text}}'}, {'{{page_number}}'},{' '}
                                {'{{button_serial}}'})
                              </label>
                              <input
                                type="text"
                                value={selectedAction.config.text ?? selectedAction.config.value ?? ''}
                                onChange={(e) =>
                                  updateSelectedAction((a) => ({
                                    ...a,
                                    config: {
                                      ...a.config,
                                      text: e.target.value,
                                      value: e.target.value,
                                    },
                                  }))
                                }
                                className="w-full px-2.5 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                              />
                            </div>
                          )}

                          {['copyText', 'saveVariable', 'useVariable'].includes(selectedAction.type) && (
                            <div>
                              <label className="block text-[11px] text-slate-500 mb-1">
                                Variable Name
                              </label>
                              <input
                                type="text"
                                value={selectedAction.config.variableName || 'copied_text'}
                                onChange={(e) =>
                                  updateSelectedAction((a) => ({
                                    ...a,
                                    config: { ...a.config, variableName: e.target.value },
                                  }))
                                }
                                className="w-full px-2.5 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                              />
                            </div>
                          )}

                          {['typeText', 'pasteText', 'useVariable'].includes(selectedAction.type) && (
                            <div>
                              <label className="block text-[11px] text-slate-500 mb-1">
                                Input Write Mode
                              </label>
                              <select
                                value={selectedAction.config.pasteMode || 'replace'}
                                onChange={(e) =>
                                  updateSelectedAction((a) => ({
                                    ...a,
                                    config: { ...a.config, pasteMode: e.target.value },
                                  }))
                                }
                                className="w-full px-2.5 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                              >
                                <option value="replace">Replace existing text</option>
                                <option value="append">Append to existing text</option>
                              </select>
                            </div>
                          )}

                          {['copyText', 'saveVariable'].includes(selectedAction.type) && (
                            <div>
                              <label className="block text-[11px] text-slate-500 mb-1">
                                Text Transformation
                              </label>
                              <select
                                value={selectedAction.config.transform?.type || 'none'}
                                onChange={(e) =>
                                  updateSelectedAction((a) => ({
                                    ...a,
                                    config: {
                                      ...a.config,
                                      transform: {
                                        ...(a.config.transform || {}),
                                        type: e.target.value,
                                      },
                                    },
                                  }))
                                }
                                className="w-full px-2.5 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                              >
                                <option value="none">None</option>
                                <option value="trim">Trim whitespace</option>
                                <option value="uppercase">Uppercase</option>
                                <option value="lowercase">Lowercase</option>
                                <option value="replace">Find & Replace</option>
                                <option value="substring">Extract Substring</option>
                              </select>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Generic Wait / URL / Download / Next Page / Flow Actions */}
                      {![
                        'clickElement',
                        'clickLink',
                        'doubleClick',
                        'processVerticalList',
                        'typeText',
                        'pasteText',
                        'copyText',
                        'saveVariable',
                        'useVariable',
                      ].includes(selectedAction.type) && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
                          {'seconds' in selectedAction.config && (
                            <div>
                              <label className="block text-[11px] text-slate-500 mb-1">
                                Duration (seconds)
                              </label>
                              <input
                                type="number"
                                min={0}
                                value={selectedAction.config.seconds ?? 2}
                                onChange={(e) =>
                                  updateSelectedAction((a) => ({
                                    ...a,
                                    config: { ...a.config, seconds: Number(e.target.value || 0) },
                                  }))
                                }
                                className="w-full px-2.5 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                              />
                            </div>
                          )}
                          {'url' in selectedAction.config && (
                            <div className="md:col-span-2">
                              <label className="block text-[11px] text-slate-500 mb-1">
                                Target URL
                              </label>
                              <input
                                type="text"
                                value={selectedAction.config.url || ''}
                                onChange={(e) =>
                                  updateSelectedAction((a) => ({
                                    ...a,
                                    config: { ...a.config, url: e.target.value },
                                  }))
                                }
                                className="w-full px-2.5 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                              />
                            </div>
                          )}
                          {'text' in selectedAction.config && (
                            <div className="md:col-span-2">
                              <label className="block text-[11px] text-slate-500 mb-1">
                                Expected Text
                              </label>
                              <input
                                type="text"
                                value={selectedAction.config.text || ''}
                                onChange={(e) =>
                                  updateSelectedAction((a) => ({
                                    ...a,
                                    config: { ...a.config, text: e.target.value },
                                  }))
                                }
                                className="w-full px-2.5 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                              />
                            </div>
                          )}
                          {'timeoutMs' in selectedAction.config && (
                            <div>
                              <label className="block text-[11px] text-slate-500 mb-1">
                                Timeout (ms)
                              </label>
                              <input
                                type="number"
                                min={1000}
                                value={selectedAction.config.timeoutMs ?? 15000}
                                onChange={(e) =>
                                  updateSelectedAction((a) => ({
                                    ...a,
                                    config: { ...a.config, timeoutMs: Number(e.target.value || 15000) },
                                  }))
                                }
                                className="w-full px-2.5 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                              />
                            </div>
                          )}
                          {'iterations' in selectedAction.config && (
                            <div>
                              <label className="block text-[11px] text-slate-500 mb-1">
                                Repeat Iterations
                              </label>
                              <input
                                type="number"
                                min={1}
                                value={selectedAction.config.iterations ?? 3}
                                onChange={(e) =>
                                  updateSelectedAction((a) => ({
                                    ...a,
                                    config: { ...a.config, iterations: Number(e.target.value || 1) },
                                  }))
                                }
                                className="w-full px-2.5 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                              />
                            </div>
                          )}
                          {'reason' in selectedAction.config && (
                            <div className="md:col-span-2">
                              <label className="block text-[11px] text-slate-500 mb-1">
                                Log Message / Reason
                              </label>
                              <input
                                type="text"
                                value={selectedAction.config.reason || ''}
                                onChange={(e) =>
                                  updateSelectedAction((a) => ({
                                    ...a,
                                    config: { ...a.config, reason: e.target.value },
                                  }))
                                }
                                className="w-full px-2.5 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </>
                )}

                {inspectorTab === 'waiting' && (
                  <div className="space-y-4 text-xs">
                    <p className="text-slate-600 dark:text-slate-400">
                      Configure pre-action waiting conditions, polling interval, and timeout behavior for this step.
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Waiting Choice</label>
                        <select
                          value={selectedAction.preWait?.mode || 'none'}
                          onChange={(e) =>
                            updateSelectedAction((a) => ({
                              ...a,
                              preWait: {
                                ...(a.preWait || {
                                  condition: 'fixedDelay',
                                  onTimeout: 'pause',
                                }),
                                mode: e.target.value as any,
                              },
                            }))
                          }
                          className="w-full px-2.5 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        >
                          <option value="none">No waiting</option>
                          <option value="fixedSeconds">Wait specified seconds</option>
                          <option value="untilCondition">Wait until condition is satisfied</option>
                          <option value="withTimeout">Wait with timeout</option>
                          <option value="indefinite">Wait indefinitely</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Wait Condition</label>
                        <select
                          value={selectedAction.preWait?.condition || 'fixedDelay'}
                          onChange={(e) =>
                            updateSelectedAction((a) => ({
                              ...a,
                              preWait: {
                                ...(a.preWait || { mode: 'withTimeout', onTimeout: 'pause' }),
                                condition: e.target.value as any,
                              },
                            }))
                          }
                          className="w-full px-2.5 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        >
                          <option value="fixedDelay">Fixed delay</option>
                          <option value="elementAppears">Element appears</option>
                          <option value="elementDisappears">Element disappears</option>
                          <option value="elementEnabled">Element becomes enabled</option>
                          <option value="textAppears">Text appears</option>
                          <option value="urlChanges">URL changes</option>
                          <option value="domChanges">DOM changes</option>
                          <option value="overlayDisappears">Loading indicator disappears</option>
                          <option value="downloadStarts">Download starts</option>
                          <option value="downloadCompletes">Download completes</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Timeout (ms)</label>
                        <input
                          type="number"
                          min={500}
                          value={selectedAction.preWait?.timeoutMs ?? 15000}
                          onChange={(e) =>
                            updateSelectedAction((a) => ({
                              ...a,
                              preWait: {
                                ...(a.preWait || { mode: 'withTimeout', condition: 'elementAppears', onTimeout: 'pause' }),
                                timeoutMs: Number(e.target.value || 15000),
                              },
                            }))
                          }
                          className="w-full px-2.5 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Action After Timeout</label>
                        <select
                          value={selectedAction.preWait?.onTimeout || 'pause'}
                          onChange={(e) =>
                            updateSelectedAction((a) => ({
                              ...a,
                              preWait: {
                                ...(a.preWait || { mode: 'withTimeout', condition: 'elementAppears' }),
                                onTimeout: e.target.value as any,
                              },
                            }))
                          }
                          className="w-full px-2.5 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        >
                          <option value="continue">Continue after timeout</option>
                          <option value="skip">Skip step after timeout</option>
                          <option value="retry">Retry after timeout</option>
                          <option value="pause">Pause workflow after timeout</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {inspectorTab === 'overlay' && (
                  <div className="space-y-4 text-xs">
                    <p className="text-slate-600 dark:text-slate-400">
                      Choose how this step behaves when a loading spinner or backdrop overlay is present. ChromeFlow never clicks the overlay itself and never bypasses CAPTCHA/OTP challenges.
                    </p>
                    <div className="space-y-2.5">
                      {(
                        [
                          {
                            mode: 'MODE_A' as OverlayMode,
                            title: 'MODE A — Wait for loading overlay to disappear',
                            desc: 'Safely pauses interaction until all configured overlay selectors are hidden or removed.',
                          },
                          {
                            mode: 'MODE_B' as OverlayMode,
                            title: 'MODE B — DOM interaction mode',
                            desc: 'Dispatches programmatic DOM interaction when the real target element already exists in the DOM under a visual overlay.',
                          },
                          {
                            mode: 'MODE_C' as OverlayMode,
                            title: 'MODE C — Wait and retry',
                            desc: 'Retries overlay clearance in staged intervals before escalating to the step error policy.',
                          },
                        ]
                      ).map((opt) => (
                        <label
                          key={opt.mode}
                          className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                            (selectedAction.overlayConfig?.mode || 'MODE_A') === opt.mode
                              ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                              : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <input
                            type="radio"
                            name="overlay-mode"
                            checked={(selectedAction.overlayConfig?.mode || 'MODE_A') === opt.mode}
                            onChange={() =>
                              updateSelectedAction((a) => ({
                                ...a,
                                overlayConfig: {
                                  ...(a.overlayConfig || {}),
                                  mode: opt.mode,
                                },
                              }))
                            }
                            className="mt-0.5"
                          />
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {opt.title}
                            </div>
                            <div className="text-slate-500 dark:text-slate-400 mt-0.5">{opt.desc}</div>
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {inspectorTab === 'errors' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Max Retries</label>
                      <input
                        type="number"
                        min={0}
                        disabled={Boolean(selectedAction.errorHandling?.unlimitedRetries)}
                        value={selectedAction.errorHandling?.maxRetries ?? 3}
                        onChange={(e) =>
                          updateSelectedAction((a) => ({
                            ...a,
                            errorHandling: {
                              ...(a.errorHandling || {
                                retryDelayMs: 1500,
                                unlimitedRetries: false,
                                defaultOnError: 'pause',
                              }),
                              maxRetries: Number(e.target.value || 0),
                            },
                          }))
                        }
                        className="w-full px-2.5 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-40"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Retry Delay (ms)</label>
                      <input
                        type="number"
                        min={200}
                        value={selectedAction.errorHandling?.retryDelayMs ?? 1500}
                        onChange={(e) =>
                          updateSelectedAction((a) => ({
                            ...a,
                            errorHandling: {
                              ...(a.errorHandling || {
                                maxRetries: 3,
                                unlimitedRetries: false,
                                defaultOnError: 'pause',
                              }),
                              retryDelayMs: Number(e.target.value || 1500),
                            },
                          }))
                        }
                        className="w-full px-2.5 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        Failure Handling Policy
                      </label>
                      <select
                        value={selectedAction.errorHandling?.defaultOnError || 'pause'}
                        onChange={(e) =>
                          updateSelectedAction((a) => ({
                            ...a,
                            errorHandling: {
                              ...(a.errorHandling || {
                                maxRetries: 3,
                                retryDelayMs: 1500,
                                unlimitedRetries: false,
                              }),
                              defaultOnError: e.target.value as any,
                            },
                          }))
                        }
                        className="w-full px-2.5 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      >
                        <option value="pause">Pause session for review</option>
                        <option value="retry">Retry until limit</option>
                        <option value="skip">Skip failed action</option>
                        <option value="wait_longer">Wait longer and retry</option>
                        <option value="continue">Continue workflow</option>
                        <option value="stop">Stop current session</option>
                      </select>
                    </div>
                    <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 pt-5">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedAction.errorHandling?.unlimitedRetries)}
                        onChange={(e) =>
                          updateSelectedAction((a) => ({
                            ...a,
                            errorHandling: {
                              ...(a.errorHandling || {
                                maxRetries: 3,
                                retryDelayMs: 1500,
                                defaultOnError: 'pause',
                              }),
                              unlimitedRetries: e.target.checked,
                            },
                          }))
                        }
                      />
                      Explicitly allow unlimited retries
                    </label>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Add Action Catalog Modal (All 32 Actions) */}
      {showAddActionModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl max-w-3xl w-full max-h-[82vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Add Automation Action ({ACTION_CATALOG.length} Available)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Select an action to append to the workflow sequence.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddActionModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-800 dark:hover:text-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={actionSearch}
                  onChange={(e) => setActionSearch(e.target.value)}
                  placeholder="Search 32 actions..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setActionCategory(cat)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                      actionCategory === cat
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-4 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filteredCatalog.map((item) => (
                <button
                  key={item.type}
                  type="button"
                  onClick={() => handleAddAction(item.type)}
                  className="text-left p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-500 dark:hover:border-blue-500 hover:bg-blue-50/40 dark:hover:bg-blue-950/20 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {item.label}
                    </span>
                    <span className="text-[11px] text-slate-400">{item.category}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                    {item.description}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
