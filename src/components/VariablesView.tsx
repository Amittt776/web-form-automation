import React, { useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import { applyTextTransform, resolveTemplateString } from '../runtime/domSelectorHelper';
import { TransformConfig } from '../types/automation';

interface VariablesViewProps {
  variables: Record<string, string>;
  onSaveVariables: (next: Record<string, string>) => void;
}

const BUILTIN_VARIABLES = [
  { key: 'copied_text', desc: 'Most recent value extracted via Copy Text action.' },
  { key: 'record_number', desc: 'Sequential count of the current record being processed.' },
  { key: 'page_number', desc: 'Current pagination index for the active session.' },
  { key: 'button_serial', desc: '1-based serial number of the active vertical list button.' },
];

export const VariablesView: React.FC<VariablesViewProps> = ({
  variables,
  onSaveVariables,
}) => {
  const [entries, setEntries] = useState<Array<{ key: string; value: string }>>(() =>
    Object.entries(variables).map(([key, value]) => ({ key, value }))
  );
  const [newKey, setNewKey] = useState('');
  const [newValue, setNewValue] = useState('');

  // Live Template & Transform Tester
  const [templateInput, setTemplateInput] = useState(
    '{{department_code}}-{{copied_text}}-P{{page_number}}'
  );
  const [transform, setTransform] = useState<TransformConfig>({
    type: 'uppercase',
    find: '',
    replaceWith: '',
    start: 0,
    end: 12,
  });

  const currentMap = entries.reduce<Record<string, string>>((acc, item) => {
    if (item.key.trim()) acc[item.key.trim()] = item.value;
    return acc;
  }, {});

  const resolvedPreview = applyTextTransform(
    resolveTemplateString(templateInput, currentMap, {
      pageNumber: 4,
      buttonSerial: 8,
      recordNumber: 42,
    }),
    transform
  );

  const handleAdd = () => {
    const cleanKey = newKey.trim().replace(/[^a-zA-Z0-9_.-]/g, '_');
    if (!cleanKey) return;
    const next = [...entries.filter((e) => e.key !== cleanKey), { key: cleanKey, value: newValue }];
    setEntries(next);
    setNewKey('');
    setNewValue('');
    const obj: Record<string, string> = {};
    next.forEach((n) => {
      obj[n.key] = n.value;
    });
    onSaveVariables(obj);
  };

  const handleSaveAll = () => {
    onSaveVariables(currentMap);
  };

  const handleRemove = (key: string) => {
    const next = entries.filter((e) => e.key !== key);
    setEntries(next);
    const obj: Record<string, string> = {};
    next.forEach((n) => {
      obj[n.key] = n.value;
    });
    onSaveVariables(obj);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
            Variables & Text Transformations
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Persist values across tabs and pages using {'{{variable}}'} expressions and deterministic text transforms.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSaveAll}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
        >
          <Save className="w-3.5 h-3.5" />
          Save Variables
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Stored Global Variables */}
        <div className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Persistent Global Variables
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Shared across browser tabs and pages. Never store passwords or authentication tokens here.
            </p>
          </div>

          <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={newKey}
              onChange={(e) => setNewKey(e.target.value)}
              placeholder="variable_name"
              className="flex-1 min-w-[150px] px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
            <input
              type="text"
              value={newValue}
              onChange={(e) => setNewValue(e.target.value)}
              placeholder="Initial value"
              className="flex-[1.5] min-w-[180px] px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
            <button
              type="button"
              onClick={handleAdd}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Variable
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {entries.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No custom variables defined yet.
              </div>
            ) : (
              entries.map((entry, idx) => (
                <div key={entry.key} className="px-5 py-3 flex items-center gap-3 text-xs">
                  <div className="font-mono text-blue-700 dark:text-blue-400 w-44 shrink-0 truncate">
                    {`{{${entry.key}}}`}
                  </div>
                  <input
                    type="text"
                    value={entry.value}
                    onChange={(e) => {
                      const copy = [...entries];
                      copy[idx] = { ...copy[idx], value: e.target.value };
                      setEntries(copy);
                    }}
                    className="flex-1 px-2.5 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemove(entry.key)}
                    aria-label={`Remove ${entry.key}`}
                    className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Built-in Runtime Variables + Live Transform Tester */}
        <div className="xl:col-span-5 space-y-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Runtime System Variables
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {BUILTIN_VARIABLES.map((item) => (
                <div key={item.key} className="py-2.5 text-xs">
                  <div className="font-mono text-slate-900 dark:text-slate-100 font-medium">
                    {`{{${item.key}}}`}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 mt-0.5">{item.desc}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3.5 text-xs">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Template & Transformation Tester
            </h2>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Expression</label>
              <input
                type="text"
                value={templateInput}
                onChange={(e) => setTemplateInput(e.target.value)}
                className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Transform</label>
                <select
                  value={transform.type}
                  onChange={(e) =>
                    setTransform((prev) => ({ ...prev, type: e.target.value as TransformConfig['type'] }))
                  }
                  className="w-full px-2.5 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <option value="none">None</option>
                  <option value="trim">Trim</option>
                  <option value="uppercase">Uppercase</option>
                  <option value="lowercase">Lowercase</option>
                  <option value="replace">Replace</option>
                  <option value="substring">Substring</option>
                </select>
              </div>
              {transform.type === 'replace' && (
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Find → Replace</label>
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      placeholder="Find"
                      value={transform.find || ''}
                      onChange={(e) => setTransform((p) => ({ ...p, find: e.target.value }))}
                      className="w-1/2 px-2 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                    <input
                      type="text"
                      placeholder="With"
                      value={transform.replaceWith || ''}
                      onChange={(e) => setTransform((p) => ({ ...p, replaceWith: e.target.value }))}
                      className="w-1/2 px-2 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                </div>
              )}
              {transform.type === 'substring' && (
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Start / End</label>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      value={transform.start ?? 0}
                      onChange={(e) => setTransform((p) => ({ ...p, start: Number(e.target.value) }))}
                      className="w-1/2 px-2 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                    <input
                      type="number"
                      value={transform.end ?? 12}
                      onChange={(e) => setTransform((p) => ({ ...p, end: Number(e.target.value) }))}
                      className="w-1/2 px-2 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                </div>
              )}
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500 mb-1">Evaluated Output</div>
              <div className="font-mono text-sm text-slate-900 dark:text-slate-100 break-all">
                {resolvedPreview || '(empty)'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
