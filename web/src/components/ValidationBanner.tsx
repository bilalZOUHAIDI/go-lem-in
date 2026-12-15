import React, { useState } from 'react';
import { AlertCircle, AlertTriangle, ChevronDown, ChevronUp, Info } from 'lucide-react';
import type { ValidationReport } from '../validation/validateSolution';

interface ValidationBannerProps {
  validation: ValidationReport;
  hasMovements: boolean;
  onJumpToTurn?: (turn: number) => void;
  onFocusRoom?: (room: string) => void;
}

export const ValidationBanner: React.FC<ValidationBannerProps> = ({
  validation,
  hasMovements,
  onJumpToTurn,
  onFocusRoom,
}) => {
  const [expanded, setExpanded] = useState(true);

  if (validation.errors.length === 0 && validation.warnings.length === 0 && hasMovements) {
    return null;
  }

  if (validation.errors.length === 0 && validation.warnings.length === 0 && !hasMovements) {
    return (
      <div className="flex items-center gap-2.5 border-b border-sky-500/30 bg-sky-950/40 px-4 py-2 text-xs text-sky-200">
        <Info className="h-4 w-4 shrink-0 text-sky-400" />
        <span>
          Ant farm map parsed and validated, with no movement lines yet. Paste or upload your Go{' '}
          <code className="font-mono text-sky-300">lem-in</code> solution output (lines starting with{' '}
          <code className="font-mono text-amber-300">L1-...</code>) to animate ant movements.
        </span>
      </div>
    );
  }

  const hasErrors = validation.errors.length > 0;
  const displayed = [...validation.errors, ...validation.warnings];

  return (
    <div
      className={`border-b px-4 py-2 text-xs ${
        hasErrors
          ? 'border-rose-500/40 bg-rose-950/40 text-rose-100'
          : 'border-amber-500/40 bg-amber-950/35 text-amber-100'
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 font-medium">
          {hasErrors ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
          )}
          <span>
            {hasErrors
              ? `Validation failed with ${validation.errors.length} error(s)${
                  validation.warnings.length > 0
                    ? ` and ${validation.warnings.length} warning(s)`
                    : ''
                } — playback disabled until resolved`
              : `${validation.warnings.length} validation warning(s)`}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] hover:bg-white/10"
        >
          <span>{expanded ? 'Hide details' : `Show (${displayed.length})`}</span>
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      {expanded && (
        <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto pr-1 font-mono text-[11px]">
          {displayed.slice(0, 50).map((issue, idx) => (
            <li
              key={`${issue.code}-${idx}`}
              className={`flex flex-wrap items-center justify-between gap-2 rounded px-2 py-1 ${
                issue.severity === 'error' ? 'bg-rose-950/60' : 'bg-amber-950/50'
              }`}
            >
              <span>
                <span
                  className={`mr-2 rounded px-1 py-0.5 text-[10px] font-bold ${
                    issue.severity === 'error'
                      ? 'bg-rose-500/30 text-rose-200'
                      : 'bg-amber-500/30 text-amber-200'
                  }`}
                >
                  {issue.code}
                </span>
                {issue.message}
              </span>
              <span className="flex items-center gap-1.5">
                {issue.room && onFocusRoom && (
                  <button
                    type="button"
                    onClick={() => onFocusRoom(issue.room!)}
                    className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] hover:bg-white/20"
                  >
                    Room {issue.room}
                  </button>
                )}
                {issue.turn !== undefined && issue.turn > 0 && onJumpToTurn && (
                  <button
                    type="button"
                    onClick={() => onJumpToTurn(issue.turn!)}
                    className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] hover:bg-white/20"
                  >
                    Turn {issue.turn}
                  </button>
                )}
              </span>
            </li>
          ))}
          {displayed.length > 50 && (
            <li className="px-2 py-1 text-slate-400">
              … and {displayed.length - 50} additional issue(s) omitted for brevity.
            </li>
          )}
        </ul>
      )}
    </div>
  );
};
