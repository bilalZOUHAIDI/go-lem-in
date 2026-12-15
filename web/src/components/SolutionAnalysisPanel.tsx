import React from 'react';
import { GitFork, Layers, ShieldAlert } from 'lucide-react';
import type { FarmStatistics, UsedPathSummary } from '../statistics/computeStatistics';

interface SolutionAnalysisPanelProps {
  stats: FarmStatistics;
  selectedPathId: string | null;
  onSelectPath: (path: UsedPathSummary | null) => void;
}

export const SolutionAnalysisPanel: React.FC<SolutionAnalysisPanelProps> = ({
  stats,
  selectedPathId,
  onSelectPath,
}) => {
  const { analysis } = stats;

  return (
    <div className="space-y-4 p-4 text-xs">
      {/* Quick Structural Summary */}
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-2.5">
          <div className="text-[10px] uppercase tracking-wider text-slate-400">
            Turns Required
          </div>
          <div className="mt-0.5 font-mono text-sm font-bold text-sky-300">
            {stats.totalTurns} turns
          </div>
          <div className="mt-0.5 text-[10px] text-slate-500">
            Peak {analysis.peakMovesPerTurn.count} moves (T{analysis.peakMovesPerTurn.turn})
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-2.5">
          <div className="text-[10px] uppercase tracking-wider text-slate-400">
            Path Independence
          </div>
          <div
            className={`mt-0.5 font-mono text-sm font-bold ${
              analysis.pathsUsed.length === 0
                ? 'text-slate-400'
                : analysis.arePathsVertexDisjoint
                  ? 'text-emerald-400'
                  : 'text-amber-300'
            }`}
          >
            {analysis.pathsUsed.length === 0
              ? 'N/A'
              : analysis.arePathsVertexDisjoint
                ? 'Vertex-Disjoint'
                : `${analysis.sharedIntermediateRooms.length} Shared Room(s)`}
          </div>
          <div className="mt-0.5 text-[10px] text-slate-500">
            {analysis.deadEndRoomsCount} dead-end room(s) pruned
          </div>
        </div>
      </div>

      {/* Paths Used & Ant Distribution */}
      <div className="rounded-xl border border-slate-800/90 bg-slate-900/60 p-3">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-200">
            <GitFork className="h-3.5 w-3.5 text-sky-400" />
            Paths Used ({analysis.pathsUsed.length})
          </h3>
          {selectedPathId && (
            <button
              type="button"
              onClick={() => onSelectPath(null)}
              className="text-[10px] font-medium text-sky-400 hover:underline"
            >
              Clear focus
            </button>
          )}
        </div>

        {analysis.pathsUsed.length === 0 ? (
          <p className="text-slate-500">No completed or active ant paths recorded yet.</p>
        ) : (
          <div className="space-y-2">
            {analysis.pathsUsed.map((p) => {
              const isSelected = selectedPathId === p.id;
              const sharePct =
                stats.totalAnts > 0 ? Math.round((p.antCount / stats.totalAnts) * 100) : 0;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectPath(isSelected ? null : p)}
                  className={`w-full rounded-lg border p-2.5 text-left transition ${
                    isSelected
                      ? 'border-sky-400 bg-sky-950/50 shadow-sm shadow-sky-500/20'
                      : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-sky-300">
                      {p.id} · {p.hopCount} {p.hopCount === 1 ? 'hop' : 'hops'}
                    </span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                      {p.antCount} ants ({sharePct}%)
                    </span>
                  </div>

                  {/* Ant distribution bar */}
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-sky-500"
                      style={{ width: `${Math.max(4, sharePct)}%` }}
                    />
                  </div>

                  <p className="mt-1.5 break-all font-mono text-[10px] leading-relaxed text-slate-300">
                    {p.rooms.length <= 10
                      ? p.rooms.join(' → ')
                      : `${p.rooms.slice(0, 4).join(' → ')} → … (${p.rooms.length - 6} rooms) … → ${p.rooms.slice(-2).join(' → ')}`}
                  </p>

                  <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
                    <span>First move: T{p.firstDepartureTurn}</span>
                    <span>
                      {p.lastArrivalTurn !== null
                        ? `Last arrival: T${p.lastArrivalTurn}`
                        : 'In progress'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Room & Tunnel Constraint Explanation */}
      <div className="rounded-xl border border-slate-800/90 bg-slate-900/60 p-3">
        <h3 className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-200">
          <Layers className="h-3.5 w-3.5 text-emerald-400" />
          Room &amp; Tunnel Constraints
        </h3>
        <ul className="space-y-2 leading-relaxed text-slate-300">
          {analysis.constraintExplanations.map((line, idx) => (
            <li
              key={idx}
              className="rounded-lg border border-slate-800/70 bg-slate-950/50 px-2.5 py-2 text-[11px]"
            >
              {line}
            </li>
          ))}
        </ul>
      </div>

      {/* Explicit non-assumption optimality disclosure */}
      <div className="flex items-start gap-2 rounded-xl border border-slate-800 bg-slate-950/80 p-2.5 text-[11px] text-slate-400">
        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
        <span>{analysis.optimalityNote}</span>
      </div>
    </div>
  );
};
