import React, { useEffect, useRef, useState } from 'react';
import { Crosshair, Layers, X } from 'lucide-react';
import { generateSelectorForElement } from '../runtime/domSelectorHelper';
import { ElementSelector, PickedElementResult } from '../types/automation';

interface TargetPageSandboxDrawerProps {
  open: boolean;
  pickerActive: boolean;
  onClose: () => void;
  onRegisterRoot: (el: HTMLElement | null) => void;
  onPickerCaptured: (selector: ElementSelector, meta: PickedElementResult) => void;
  onCancelPicker: () => void;
}

const TOTAL_PAGES = 3;
const ROWS_PER_PAGE = 5;

export const TargetPageSandboxDrawer: React.FC<TargetPageSandboxDrawerProps> = ({
  open,
  pickerActive,
  onClose,
  onRegisterRoot,
  onPickerCaptured,
  onCancelPicker,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [page, setPage] = useState(1);
  const [clickedRecords, setClickedRecords] = useState<string[]>([]);
  const [approvedCount, setApprovedCount] = useState(0);
  const [refInput, setRefInput] = useState('');
  const [officerInput, setOfficerInput] = useState('');
  const [formMessage, setFormMessage] = useState('');
  const [showOverlay, setShowOverlay] = useState(false);
  const [hoveredInfo, setHoveredInfo] = useState<PickedElementResult | null>(null);

  useEffect(() => {
    onRegisterRoot(open ? containerRef.current : null);
    return () => onRegisterRoot(null);
  }, [open, onRegisterRoot]);

  if (!open) return null;

  const pageRecords = Array.from({ length: ROWS_PER_PAGE }, (_, i) => {
    const num = (page - 1) * ROWS_PER_PAGE + i + 1;
    return {
      id: `REC-2026-${String(num).padStart(4, '0')}`,
      applicant: ['M. Alvarez', 'R. Subramanian', 'K. Lindholm', 'T. Okafor', 'S. Takahashi'][i],
      type: ['Business Permit', 'Land Deed', 'Tax Clearance', 'Registry Filing', 'License Renewal'][i],
    };
  });

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!pickerActive || !containerRef.current) return;
    const target = e.target as HTMLElement;
    if (!target || target === containerRef.current) return;
    setHoveredInfo(generateSelectorForElement(target, containerRef.current));
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!pickerActive || !containerRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.target as HTMLElement;
    const result = generateSelectorForElement(target, containerRef.current);
    setHoveredInfo(null);
    onPickerCaptured(result.selector, result);
  };

  return (
    <aside
      className="fixed right-0 top-0 bottom-0 z-40 w-full max-w-lg bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col"
      aria-label="Live Target Page Workspace"
    >
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              Live Target Page Sandbox
            </h2>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
            Real DOM test page for Visual Picker, Test Selector, Vertical Lists, Pagination, and Form Copy/Paste.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close target page sandbox"
          className="p-1.5 text-slate-400 hover:text-slate-800 dark:hover:text-slate-100"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {pickerActive && (
        <div className="px-5 py-2.5 bg-blue-600 text-white text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Crosshair className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {hoveredInfo
                ? `<${hoveredInfo.element.tag}> · ${hoveredInfo.selector.strategy}: ${hoveredInfo.selector.value} (${hoveredInfo.selector.matchCount} match)`
                : 'Hover and click any element below to capture its selector'}
            </span>
          </div>
          <button
            type="button"
            onClick={onCancelPicker}
            className="text-[11px] underline shrink-0"
          >
            Cancel
          </button>
        </div>
      )}

      <div
        ref={containerRef}
        onMouseMove={handleMouseMove}
        onClickCapture={handleClickCapture}
        className={`relative flex-1 overflow-y-auto p-5 space-y-6 ${
          pickerActive ? 'cursor-crosshair select-none' : ''
        }`}
      >
        {showOverlay && (
          <div
            className="loading-overlay absolute inset-0 z-20 bg-slate-900/35 backdrop-blur-[1px] flex items-center justify-center"
            aria-busy="true"
          >
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-4 py-3 text-xs font-medium text-slate-800 dark:text-slate-200 shadow-lg">
              Portal loading overlay active (test MODE A / B / C)
            </div>
          </div>
        )}

        {/* Controls */}
        <div className="flex items-center justify-between text-xs pb-3 border-b border-slate-200 dark:border-slate-800">
          <span className="font-mono text-slate-500">https://records.agency.gov/portal?page={page}</span>
          <label className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={showOverlay}
              onChange={(e) => setShowOverlay(e.target.checked)}
            />
            Show Loading Overlay
          </label>
        </div>

        {/* Vertical List & Pagination Section */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Vertical Record Buttons — Page {page} of {TOTAL_PAGES}
            </h3>
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              Processed: {clickedRecords.length}
            </span>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
            {pageRecords.map((rec) => {
              const done = clickedRecords.includes(rec.id);
              return (
                <div
                  key={rec.id}
                  className="record-row px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] text-slate-500">{rec.id}</div>
                    <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {rec.applicant} — {rec.type}
                    </div>
                  </div>
                  <button
                    type="button"
                    data-action="open-record"
                    data-record-id={rec.id}
                    onClick={() =>
                      setClickedRecords((prev) => (prev.includes(rec.id) ? prev : [...prev, rec.id]))
                    }
                    className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                      done
                        ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/30'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {done ? 'Opened' : 'Open Record'}
                  </button>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 disabled:opacity-40"
            >
              Previous Page
            </button>
            <span className="text-xs font-mono tabular-nums text-slate-500" aria-current="page">
              Page {page} / {TOTAL_PAGES}
            </span>
            <button
              type="button"
              data-action="next-page"
              disabled={page >= TOTAL_PAGES}
              onClick={() => setPage((p) => Math.min(TOTAL_PAGES, p + 1))}
              className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              Next Page
            </button>
          </div>
        </section>

        {/* Form Copy/Paste Section */}
        <section className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-slate-900 dark:text-slate-100">
              Application Copy/Paste Target
            </h3>
            <span
              data-field="source-ref-id"
              className="font-mono text-blue-700 dark:text-blue-400"
            >
              APP-2026-88412
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Reference Number</label>
              <input
                type="text"
                name="reference_number"
                placeholder="Paste reference number"
                value={refInput}
                onChange={(e) => setRefInput(e.target.value)}
                className="w-full px-2.5 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Officer Code</label>
              <input
                type="text"
                name="officer_code"
                placeholder="Officer verification code"
                value={officerInput}
                onChange={(e) => setOfficerInput(e.target.value)}
                className="w-full px-2.5 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              data-action="submit-form"
              onClick={() =>
                setFormMessage(
                  `Record submitted (${refInput || 'blank'} / ${officerInput || 'blank'})`
                )
              }
              className="px-3.5 py-1.5 font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
            >
              Submit Application
            </button>
            {formMessage && (
              <span className="text-emerald-700 dark:text-emerald-400 truncate">{formMessage}</span>
            )}
          </div>
        </section>

        {/* Repeated Click Queue Section */}
        <section className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-xs">
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-slate-100">
              Repeated Click Verification Queue
            </h3>
            <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
              Approved items: {approvedCount}
            </p>
          </div>
          <button
            type="button"
            data-action="approve-next"
            onClick={() => setApprovedCount((c) => c + 1)}
            className="px-3.5 py-1.5 font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            Approve Next Item
          </button>
        </section>
      </div>
    </aside>
  );
};
