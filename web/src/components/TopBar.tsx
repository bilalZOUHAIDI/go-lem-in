import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ClipboardPaste,
  FileCode2,
  FolderOpen,
  Info,
  Upload,
} from 'lucide-react';
import { LEMIN_EXAMPLES, type LemInExample } from '../examples/examples';
import { readLeminFile } from '../utils/readLeminFile';

interface TopBarProps {
  sourceLabel: string;
  antsCount: number;
  roomsCount: number;
  tunnelsCount: number;
  errorCount: number;
  warningCount: number;
  hasMovements: boolean;
  onUploadFile: (content: string, filename: string) => void;
  onOpenPasteModal: () => void;
  onSelectExample: (example: LemInExample) => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  sourceLabel,
  antsCount,
  roomsCount,
  tunnelsCount,
  errorCount,
  warningCount,
  hasMovements,
  onUploadFile,
  onOpenPasteModal,
  onSelectExample,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const [examplesOpen, setExamplesOpen] = useState(false);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setExamplesOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await readLeminFile(file);
    onUploadFile(text, file.name);
    e.target.value = '';
  };

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/90 bg-slate-950/95 px-4 py-2.5 backdrop-blur-md">
      {/* Left: Brand & Status */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500/20 via-sky-500/20 to-indigo-500/20 ring-1 ring-sky-500/40">
            <FileCode2 className="h-4 w-4 text-sky-400" />
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-wider text-slate-100">
              LEM-IN VISUALIZER
            </h1>
            <p className="text-[11px] text-slate-400">
              Go Ant Farm Network &amp; Turn Debugger
            </p>
          </div>
        </div>

        <div className="hidden h-6 w-px bg-slate-800 md:block" />

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-md border border-slate-800 bg-slate-900/90 px-2 py-1 font-mono text-[11px] text-slate-300">
            {sourceLabel}
          </span>

          {errorCount > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-1 font-medium text-rose-300">
              <AlertTriangle className="h-3.5 w-3.5" />
              {errorCount} {errorCount === 1 ? 'error' : 'errors'}
            </span>
          ) : !hasMovements ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-sky-500/40 bg-sky-500/15 px-2 py-1 font-medium text-sky-300">
              <Info className="h-3.5 w-3.5" />
              Map Only
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 font-medium text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Validated
            </span>
          )}

          {warningCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-1 font-medium text-amber-300">
              {warningCount} {warningCount === 1 ? 'warning' : 'warnings'}
            </span>
          )}

          <span className="hidden font-mono text-[11px] text-slate-400 lg:inline">
            {antsCount} ants · {roomsCount} rooms · {tunnelsCount} tunnels
          </span>
        </div>
      </div>

      {/* Right: Actions */}
      <div className="flex items-center gap-2">
        <input
          ref={fileInputRef}
          type="file"
          onChange={handleFileChange}
          className="hidden"
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/90 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
        >
          <Upload className="h-3.5 w-3.5 text-sky-400" />
          <span>Upload file</span>
        </button>

        <button
          type="button"
          onClick={onOpenPasteModal}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/90 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
        >
          <ClipboardPaste className="h-3.5 w-3.5 text-emerald-400" />
          <span>Paste input</span>
        </button>

        <div ref={dropdownRef} className="relative">
          <button
            type="button"
            onClick={() => setExamplesOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-200 transition hover:bg-sky-500/25"
          >
            <FolderOpen className="h-3.5 w-3.5 text-sky-300" />
            <span>Load example</span>
            <ChevronDown className="h-3.5 w-3.5" />
          </button>

          {examplesOpen && (
            <div className="absolute right-0 z-50 mt-2 w-72 overflow-hidden rounded-xl border border-slate-700 bg-slate-900/98 p-1.5 shadow-2xl backdrop-blur-xl">
              <div className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Go Lem-in Verified Outputs
              </div>
              {LEMIN_EXAMPLES.map((ex) => (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => {
                    onSelectExample(ex);
                    setExamplesOpen(false);
                  }}
                  className="flex w-full flex-col rounded-lg px-2.5 py-2 text-left transition hover:bg-slate-800"
                >
                  <span className="text-xs font-semibold text-slate-100">{ex.name}</span>
                  <span className="mt-0.5 text-[11px] text-slate-400">{ex.subtitle}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
