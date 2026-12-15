import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Code2, ListOrdered, Search } from 'lucide-react';
import type { ParsedLemin, SimulationResult } from '../types/lemin';

interface BottomPanelProps {
  parsed: ParsedLemin;
  simulation: SimulationResult | null;
  currentTurn: number;
  activeTransitionTurn: number | null;
  highlightedAntId: number | null;
  onHighlightAnt: (antId: number | null) => void;
  onSelectTurn: (turn: number) => void;
}

export const BottomPanel: React.FC<BottomPanelProps> = ({
  parsed,
  simulation,
  currentTurn,
  activeTransitionTurn,
  highlightedAntId,
  onHighlightAnt,
  onSelectTurn,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [tab, setTab] = useState<'moves' | 'raw'>('moves');
  const [filterText, setFilterText] = useState('');

  const displayedTurn =
    activeTransitionTurn !== null ? activeTransitionTurn : currentTurn;

  const activeMoves = useMemo(() => {
    if (!simulation || displayedTurn <= 0) return [];
    return simulation.movesByTurn[displayedTurn] ?? [];
  }, [simulation, displayedTurn]);

  const filteredMoves = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return activeMoves;
    return activeMoves.filter(
      (m) =>
        `l${m.antId}`.includes(q) ||
        m.from.toLowerCase().includes(q) ||
        m.to.toLowerCase().includes(q)
    );
  }, [activeMoves, filterText]);

  const totalTurns = parsed.turns.length;

  return (
    <section className="border-t border-slate-800/90 bg-slate-950/95">
      {/* Dock Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-800"
          >
            {collapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            <span>Turn Timeline &amp; Movement Log</span>
          </button>

          <div className="flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => {
                setTab('moves');
                setCollapsed(false);
              }}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${
                tab === 'moves' ? 'bg-slate-800 text-sky-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ListOrdered className="h-3 w-3" />
              Moves ({activeMoves.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('raw');
                setCollapsed(false);
              }}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${
                tab === 'raw' ? 'bg-slate-800 text-sky-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Code2 className="h-3 w-3" />
              Parsed Sections
            </button>
          </div>
        </div>

        {!collapsed && tab === 'moves' && (
          <div className="flex items-center gap-2">
            {highlightedAntId !== null && (
              <button
                type="button"
                onClick={() => onHighlightAnt(null)}
                className="rounded bg-amber-500/20 px-2 py-0.5 font-mono text-[11px] text-amber-300 ring-1 ring-amber-500/40"
              >
                L{highlightedAntId} focused ×
              </button>
            )}
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Filter L12 or room..."
                className="w-44 rounded-lg border border-slate-800 bg-slate-900 py-1 pl-7 pr-2 font-mono text-[11px] text-slate-200 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>
        )}
      </div>

      {/* Body */}
      {!collapsed && (
        <div className="border-t border-slate-800/70 px-4 py-2.5">
          {tab === 'moves' ? (
            <div className="space-y-2.5">
              {/* Clickable Turn Timeline Strip */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => onSelectTurn(0)}
                  className={`shrink-0 rounded-md px-2 py-1 font-mono text-[11px] transition ${
                    displayedTurn === 0
                      ? 'bg-sky-600 font-bold text-white'
                      : 'border border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  T0 (Start)
                </button>
                {Array.from({ length: Math.min(totalTurns, 250) }, (_, idx) => {
                  const t =
                    totalTurns <= 250
                      ? idx + 1
                      : Math.max(1, Math.round(((idx + 1) / 250) * totalTurns));
                  const moveCount = simulation?.movesByTurn[t]?.length ?? parsed.turns[t - 1]?.moves.length ?? 0;
                  const isActive = displayedTurn === t;
                  return (
                    <button
                      key={`${idx}-${t}`}
                      type="button"
                      onClick={() => onSelectTurn(t)}
                      title={`Turn ${t}: ${moveCount} movement(s)`}
                      className={`shrink-0 rounded-md px-2 py-1 font-mono text-[11px] transition ${
                        isActive
                          ? 'bg-sky-600 font-bold text-white shadow-sm'
                          : 'border border-slate-800/90 bg-slate-900/90 text-slate-300 hover:border-slate-700 hover:bg-slate-800'
                      }`}
                    >
                      T{t}
                      <span className="ml-1 text-[9px] opacity-70">({moveCount})</span>
                    </button>
                  );
                })}
              </div>

              {/* Active Turn Movements */}
              {displayedTurn === 0 ? (
                <div className="rounded-lg border border-slate-800/70 bg-slate-900/40 px-3 py-2 text-xs text-slate-400">
                  Turn 0: All {parsed.ants} ants are inside start room{' '}
                  <span className="font-mono text-emerald-300">{parsed.start || 'start'}</span>. Press Play
                  or step forward to inspect movements.
                </div>
              ) : filteredMoves.length === 0 ? (
                <div className="rounded-lg border border-slate-800/70 bg-slate-900/40 px-3 py-2 text-xs text-slate-400">
                  {activeMoves.length === 0
                    ? `No movements recorded on Turn ${displayedTurn}.`
                    : `No movements match filter "${filterText}" on Turn ${displayedTurn}.`}
                </div>
              ) : (
                <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto pr-1">
                  {filteredMoves.slice(0, 200).map((m) => {
                    const isAntHighlighted = highlightedAntId === m.antId;
                    return (
                      <button
                        key={`${displayedTurn}-${m.antId}`}
                        type="button"
                        onClick={() => onHighlightAnt(isAntHighlighted ? null : m.antId)}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-[11px] transition ${
                          isAntHighlighted
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-slate-800 bg-slate-900/90 text-slate-200 hover:border-slate-700 hover:bg-slate-800'
                        }`}
                      >
                        <span className="font-bold text-amber-300">L{m.antId}</span>
                        <span className="text-slate-500">:</span>
                        <span className="text-slate-400">{m.from}</span>
                        <span className="text-sky-400">→</span>
                        <span className="font-semibold text-sky-200">{m.to}</span>
                      </button>
                    );
                  })}
                  {filteredMoves.length > 200 && (
                    <span className="self-center px-2 font-mono text-[11px] text-slate-500">
                      +{filteredMoves.length - 200} more (use filter above)
                    </span>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="grid max-h-36 grid-cols-1 gap-3 overflow-y-auto md:grid-cols-2">
              <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-2">
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                  Original Input Section ({parsed.rooms.length} rooms · {parsed.tunnels.length} tunnels)
                </div>
                <pre className="max-h-24 overflow-auto font-mono text-[11px] text-slate-300">
                  {parsed.rawInputSection || '(empty)'}
                </pre>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-2">
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-sky-400">
                  Movement Output Section ({parsed.turns.length} turns)
                </div>
                <pre className="max-h-24 overflow-auto font-mono text-[11px] text-slate-300">
                  {parsed.rawMovementSection || '(no movement turns provided)'}
                </pre>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
