import React from 'react';
import {
  AlertCircle,
  ClipboardPlus,
  Cpu,
  FastForward,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import type { PlaybackControls } from '../playback/usePlayback';

interface PlaybackPanelProps {
  playback: PlaybackControls;
  totalTurns: number;
  totalAnts: number;
  antsDelivered: number;
  canPlay: boolean;
  hasMovements: boolean;
  firstError?: string;
  goHostAvailable?: boolean;
  isSolvingWithGo?: boolean;
  solveError?: string | null;
  onAttachMovements?: () => void;
  onSolveWithGo?: () => void;
}

const SPEED_OPTIONS = [0.25, 0.5, 1, 2, 4, 8];

export const PlaybackPanel: React.FC<PlaybackPanelProps> = ({
  playback,
  totalTurns,
  totalAnts,
  antsDelivered,
  canPlay,
  hasMovements,
  firstError,
  goHostAvailable = false,
  isSolvingWithGo = false,
  solveError = null,
  onAttachMovements,
  onSolveWithGo,
}) => {
  const displayedTurn =
    playback.activeTransitionTurn !== null ? playback.activeTransitionTurn : playback.currentTurn;
  const pct = totalTurns > 0 ? Math.round((displayedTurn / totalTurns) * 100) : 0;

  return (
    <section className="border-b border-slate-800/90 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Playback Controls
        </h2>
        <span className="font-mono text-xs text-slate-300">
          Turn <span className="font-bold text-sky-400">{displayedTurn}</span> / {totalTurns}
        </span>
      </div>

      {/* Primary Transport Buttons */}
      <div className="flex items-center justify-between gap-1.5">
        <button
          type="button"
          onClick={playback.restart}
          disabled={!canPlay}
          title="Restart to Turn 0"
          className="rounded-lg border border-slate-700/80 bg-slate-900 p-2 text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          <RotateCcw className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={playback.prevTurn}
          disabled={!canPlay || displayedTurn <= 0}
          title="Previous turn"
          className="rounded-lg border border-slate-700/80 bg-slate-900 p-2 text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          <SkipBack className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={playback.togglePlay}
          disabled={!canPlay}
          className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white shadow-md shadow-sky-950/50 transition hover:bg-sky-500 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
        >
          {playback.isPlaying ? (
            <>
              <Pause className="h-4 w-4 fill-current" />
              <span>Pause</span>
            </>
          ) : (
            <>
              <Play className="h-4 w-4 fill-current" />
              <span>Play</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={playback.nextTurn}
          disabled={!canPlay || displayedTurn >= totalTurns}
          title="Next turn"
          className="rounded-lg border border-slate-700/80 bg-slate-900 p-2 text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          <SkipForward className="h-4 w-4" />
        </button>
      </div>

      {/* Clear inline explanation whenever Play is disabled */}
      {!canPlay && (
        <div className="mt-3 rounded-lg border border-slate-800 bg-slate-900/90 p-2.5 text-[11px]">
          {firstError ? (
            <div className="flex items-start gap-2 text-rose-300">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
              <span>Playback blocked: {firstError}</span>
            </div>
          ) : !hasMovements ? (
            <div className="space-y-2 text-sky-200">
              <p>
                Map loaded without <code className="font-mono text-amber-300">L&lt;ant&gt;-&lt;room&gt;</code>{' '}
                movement lines. Import a full Go <code className="font-mono text-sky-300">lem-in</code> output
                or attach movement turns to play.
              </p>
              <div className="flex flex-col gap-1.5">
                {onAttachMovements && (
                  <button
                    type="button"
                    onClick={onAttachMovements}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-500/15 px-2.5 py-1.5 text-xs font-semibold text-sky-200 transition hover:bg-sky-500/25"
                  >
                    <ClipboardPlus className="h-3.5 w-3.5" />
                    <span>Attach / Paste Solution Turns</span>
                  </button>
                )}
                {goHostAvailable && onSolveWithGo && (
                  <button
                    type="button"
                    disabled={isSolvingWithGo}
                    onClick={onSolveWithGo}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
                  >
                    <Cpu className="h-3.5 w-3.5" />
                    <span>{isSolvingWithGo ? 'Solving via Go CLI...' : 'Solve via Go Reference Solver'}</span>
                  </button>
                )}
                {solveError && (
                  <p className="text-[11px] text-rose-300">{solveError}</p>
                )}
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* Timeline Slider */}
      <div className="mt-3.5">
        <input
          type="range"
          min={0}
          max={Math.max(0, totalTurns)}
          value={displayedTurn}
          disabled={!canPlay || totalTurns === 0}
          onChange={(e) => playback.seekTurn(Number(e.target.value))}
          aria-label="Turn timeline slider"
          className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-slate-800 accent-sky-500 disabled:cursor-not-allowed disabled:opacity-40"
        />
        <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
          <span>
            Delivered:{' '}
            <strong className="font-mono text-emerald-400">
              {antsDelivered} / {totalAnts}
            </strong>
          </span>
          <span className="font-mono">{pct}%</span>
        </div>
      </div>

      {/* Speed Controls */}
      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
          <FastForward className="h-3.5 w-3.5 text-slate-500" />
          Speed
        </span>
        <div className="flex flex-wrap items-center gap-1">
          {SPEED_OPTIONS.map((spd) => (
            <button
              key={spd}
              type="button"
              onClick={() => playback.setSpeed(spd)}
              className={`rounded px-1.5 py-0.5 font-mono text-[11px] transition ${
                playback.speed === spd
                  ? 'bg-sky-500/25 font-semibold text-sky-300 ring-1 ring-sky-500/50'
                  : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
              }`}
            >
              {spd}x
            </button>
          ))}
        </div>
      </div>
    </section>
  );
};
