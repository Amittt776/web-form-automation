import React, { useState } from 'react';
import { CopyPlus, Download, Search } from 'lucide-react';
import { WORKFLOW_TEMPLATES } from '../data/templates';
import { WorkflowDefinition } from '../types/automation';

interface WorkflowTemplatesViewProps {
  onUseTemplate: (template: WorkflowDefinition) => void;
}

export const WorkflowTemplatesView: React.FC<WorkflowTemplatesViewProps> = ({
  onUseTemplate,
}) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');

  const categories = ['All', ...Array.from(new Set(WORKFLOW_TEMPLATES.map((t) => t.category)))];

  const filtered = WORKFLOW_TEMPLATES.filter((t) => {
    if (category !== 'All' && t.category !== category) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      t.name.toLowerCase().includes(q) ||
      t.description.toLowerCase().includes(q) ||
      t.category.toLowerCase().includes(q)
    );
  });

  const handleExportTemplate = (tpl: WorkflowDefinition) => {
    const blob = new Blob([JSON.stringify(tpl, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${tpl.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
            Workflow Templates
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Pre-configured administrative workflows for vertical lists, pagination, cross-tab form entry, repeated clicks, and batch downloads.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search workflow templates..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                category === cat
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filtered.map((tpl) => (
          <article
            key={tpl.id}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
          >
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                <span>{tpl.category}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span className="tabular-nums">{tpl.actions.length} steps</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>
                  {tpl.backgroundTabConfig.processingMode === 'concurrent'
                    ? `Up to ${tpl.backgroundTabConfig.maxConcurrentTabs} background tabs`
                    : 'Sequential execution'}
                </span>
              </div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mt-1.5">
                {tpl.name}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-2 leading-relaxed">
                {tpl.description}
              </p>

              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Included Steps
                </div>
                {tpl.actions.map((act, idx) => (
                  <div
                    key={act.id}
                    className="text-xs text-slate-700 dark:text-slate-300 flex items-center gap-2"
                  >
                    <span className="font-mono text-[11px] tabular-nums text-slate-400">
                      {String(idx + 1).padStart(2, '0')}.
                    </span>
                    <span className="truncate">{act.label}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] text-slate-400 truncate">
                {tpl.targetUrlPattern || 'Any authorized origin'}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleExportTemplate(tpl)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  JSON
                </button>
                <button
                  type="button"
                  onClick={() => onUseTemplate(tpl)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
                >
                  <CopyPlus className="w-3.5 h-3.5" />
                  Use Template
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
};
