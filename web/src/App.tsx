import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, BrainCircuit } from 'lucide-react';
import { BottomPanel } from './components/BottomPanel';
import { PasteModal } from './components/PasteModal';
import { PlaybackPanel } from './components/PlaybackPanel';
import { SolutionAnalysisPanel } from './components/SolutionAnalysisPanel';
import { StatsPanel } from './components/StatsPanel';
import { TopBar } from './components/TopBar';
import { ValidationBanner } from './components/ValidationBanner';
import { LEMIN_EXAMPLES, type LemInExample } from './examples/examples';
import { buildGraph } from './graph/buildGraph';
import { parseLemin } from './parser/parseLemin';
import { usePlayback } from './playback/usePlayback';
import { simulateTurns } from './simulation/simulateTurns';
import { computeStatistics, getLiveTurnSnapshot, type UsedPathSummary } from './statistics/computeStatistics';
import { validateSolution } from './validation/validateSolution';
import { GraphCanvas } from './visualization/GraphCanvas';

export const App: React.FC = () => {
  const defaultExample = LEMIN_EXAMPLES[2]; // 03 · Suurballe Diamond

  const [rawInput, setRawInput] = useState<string>(defaultExample.content);
  const [sourceLabel, setSourceLabel] = useState<string>(defaultExample.name);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteMode, setPasteMode] = useState<'full' | 'attach-moves'>('full');
  const [sidebarTab, setSidebarTab] = useState<'stats' | 'analysis'>('stats');
  const [selectedRoom, setSelectedRoom] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<UsedPathSummary | null>(null);
  const [highlightedAntId, setHighlightedAntId] = useState<number | null>(null);
  const [goHostAvailable, setGoHostAvailable] = useState(false);
  const [isSolvingWithGo, setIsSolvingWithGo] = useState(false);
  const [solveError, setSolveError] = useState<string | null>(null);

  // Detect optional Go host & preload when hosted via `lem-in-visualizer.exe -file ...` or `-stdin`
  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { status?: string } | null) => {
        if (active && data?.status === 'ok') {
          setGoHostAvailable(true);
        }
      })
      .catch(() => {
        // Standalone client-side mode requires no backend
      });
    fetch('/api/initial')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { content?: string; source?: string } | null) => {
        if (active && data?.content && data.content.trim().length > 0) {
          setRawInput(data.content);
          setSourceLabel(data.source || 'Go Stdin / File');
        }
      })
      .catch(() => {
        // Standalone client-side mode requires no backend
      });
    return () => {
      active = false;
    };
  }, []);

  const pipeline = useMemo(() => {
    const parsed = parseLemin(rawInput);
    const graph = buildGraph(parsed);
    const validation = validateSolution(parsed, graph);
    const simulation = parsed.rooms.length > 0 ? simulateTurns(parsed, graph) : null;
    const stats = simulation
      ? computeStatistics(parsed, graph, simulation)
      : computeStatistics(parsed, graph, {
          totalTurns: 0,
          ants: parsed.ants,
          roomNames: [],
          antPositionsByTurn: [new Int32Array(0)],
          roomOccupancyByTurn: [new Int32Array(0)],
          movesByTurn: [[]],
          deliveredByTurn: [0],
          antTraces: [],
          waitEvents: [],
          usedRooms: new Set(),
          usedTunnels: new Set(),
        });

    return { parsed, graph, validation, simulation, stats };
  }, [rawInput]);

  const { parsed, graph, validation, simulation, stats } = pipeline;
  const playback = usePlayback(simulation?.totalTurns ?? 0, validation.canPlay);

  const loadNewInput = useCallback(
    (content: string, label: string, mode: 'full' | 'attach-moves' = 'full') => {
      const trimmedLines = content
        .replace(/^\uFEFF/, '')
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l !== '' && !l.startsWith('#'));

      const looksLikeMovesOnly =
        trimmedLines.length > 0 && /^L\d+-.+/.test(trimmedLines[0]);

      if (
        (mode === 'attach-moves' || (looksLikeMovesOnly && !parsed.hasMovements)) &&
        parsed.rawInputSection.trim().length > 0
      ) {
        const cleanMoves = content.replace(/^\uFEFF/, '').trim();
        setRawInput(`${parsed.rawInputSection.trimEnd()}\n\n${cleanMoves}\n`);
        setSourceLabel(`${sourceLabel} + ${label}`);
      } else {
        setRawInput(content);
        setSourceLabel(label);
      }
      setSelectedRoom(null);
      setSelectedPath(null);
      setHighlightedAntId(null);
      setSolveError(null);
    },
    [parsed.hasMovements, parsed.rawInputSection, sourceLabel]
  );

  const handleSolveWithGo = useCallback(async () => {
    setIsSolvingWithGo(true);
    setSolveError(null);
    try {
      const res = await fetch('/api/solve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: rawInput }),
      });
      const data = (await res.json()) as { output?: string; error?: string };
      if (!res.ok || !data.output) {
        setSolveError(data.error || `Go solver failed (${res.status})`);
        return;
      }
      setRawInput(data.output);
      setSourceLabel((prev) => (prev.includes('(Go Solver)') ? prev : `${prev} (Go Solver)`));
      setSelectedRoom(null);
      setSelectedPath(null);
      setHighlightedAntId(null);
    } catch {
      setSolveError('Go host unavailable on /api/solve');
    } finally {
      setIsSolvingWithGo(false);
    }
  }, [rawInput]);

  const handleSelectExample = useCallback(
    (example: LemInExample) => {
      loadNewInput(example.content, example.name);
    },
    [loadNewInput]
  );

  // Keyboard shortcuts for playback
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || pasteOpen) return;

      if (e.code === 'Space') {
        e.preventDefault();
        playback.togglePlay();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        playback.nextTurn();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        playback.prevTurn();
      } else if (e.code === 'Home') {
        e.preventDefault();
        playback.restart();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [playback, pasteOpen]);

  const effectiveTurn =
    playback.activeTransitionTurn !== null ? playback.activeTransitionTurn - 1 : playback.currentTurn;

  const liveSnapshot = useMemo(() => {
    if (!simulation) {
      return {
        currentTurn: 0,
        antsDelivered: 0,
        antsRemaining: parsed.ants,
        movesThisTurn: 0,
      };
    }
    return getLiveTurnSnapshot(simulation, effectiveTurn);
  }, [simulation, effectiveTurn, parsed.ants]);

  const highlightedPathTunnelSet = useMemo(() => {
    if (!selectedPath) return null;
    return new Set(selectedPath.tunnelIds);
  }, [selectedPath]);

  return (
    <div className="flex h-screen min-h-[640px] flex-col overflow-hidden bg-slate-950 text-slate-100">
      <TopBar
        sourceLabel={sourceLabel}
        antsCount={parsed.ants}
        roomsCount={graph.nodes.length}
        tunnelsCount={graph.edges.length}
        errorCount={validation.errors.length}
        warningCount={validation.warnings.length}
        hasMovements={parsed.hasMovements}
        onUploadFile={(content, name) => loadNewInput(content, name, 'full')}
        onOpenPasteModal={() => {
          setPasteMode('full');
          setPasteOpen(true);
        }}
        onSelectExample={handleSelectExample}
      />

      <ValidationBanner
        validation={validation}
        hasMovements={parsed.hasMovements}
        onJumpToTurn={(turn) => playback.seekTurn(turn)}
        onFocusRoom={(room) => setSelectedRoom(room)}
      />

      {/* Main Split Workspace */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Interactive Graph Canvas */}
        <main className="relative min-h-[340px] flex-1 overflow-hidden">
          {graph.nodes.length > 0 ? (
            <GraphCanvas
              graph={graph}
              simulation={simulation}
              currentTurn={playback.currentTurn}
              activeTransitionTurn={playback.activeTransitionTurn}
              progress={playback.progress}
              highlightedPathRooms={selectedPath?.rooms ?? null}
              highlightedPathTunnelIds={highlightedPathTunnelSet}
              highlightedAntId={highlightedAntId}
              selectedRoom={selectedRoom}
              onSelectRoom={setSelectedRoom}
              onFileDrop={loadNewInput}
            />
          ) : (
            <div className="flex h-full items-center justify-center p-6 text-center text-sm text-slate-400">
              No valid rooms parsed yet. Upload a Lem-in file, paste Go output, or load an example.
            </div>
          )}
        </main>

        {/* Right Sidebar: Playback, Stats, Solution Analysis */}
        <aside className="flex w-full shrink-0 flex-col border-t border-slate-800/90 bg-slate-950/95 lg:w-[375px] lg:border-l lg:border-t-0 xl:w-[405px]">
          <PlaybackPanel
            playback={playback}
            totalTurns={stats.totalTurns}
            totalAnts={stats.totalAnts}
            antsDelivered={liveSnapshot.antsDelivered}
            canPlay={validation.canPlay}
            hasMovements={parsed.hasMovements}
            firstError={validation.errors[0]?.message}
            goHostAvailable={goHostAvailable}
            isSolvingWithGo={isSolvingWithGo}
            solveError={solveError}
            onAttachMovements={() => {
              setPasteMode('attach-moves');
              setPasteOpen(true);
            }}
            onSolveWithGo={handleSolveWithGo}
          />

          {/* Sidebar Section Tabs */}
          <div className="grid grid-cols-2 border-b border-slate-800/90 bg-slate-900/40 p-1">
            <button
              type="button"
              onClick={() => setSidebarTab('stats')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
                sidebarTab === 'stats'
                  ? 'bg-slate-800 text-sky-300 shadow-xs'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              <span>Live Statistics</span>
            </button>
            <button
              type="button"
              onClick={() => setSidebarTab('analysis')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
                sidebarTab === 'analysis'
                  ? 'bg-slate-800 text-sky-300 shadow-xs'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <BrainCircuit className="h-3.5 w-3.5" />
              <span>Solution Analysis</span>
              {stats.pathsUsedCount > 0 && (
                <span className="rounded bg-sky-500/20 px-1.5 py-0.5 font-mono text-[10px] text-sky-300">
                  {stats.pathsUsedCount}
                </span>
              )}
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {sidebarTab === 'stats' ? (
              <StatsPanel stats={stats} snapshot={liveSnapshot} />
            ) : (
              <SolutionAnalysisPanel
                stats={stats}
                selectedPathId={selectedPath?.id ?? null}
                onSelectPath={(path) => setSelectedPath(path)}
              />
            )}
          </div>
        </aside>
      </div>

      <BottomPanel
        parsed={parsed}
        simulation={simulation}
        currentTurn={playback.currentTurn}
        activeTransitionTurn={playback.activeTransitionTurn}
        highlightedAntId={highlightedAntId}
        onHighlightAnt={setHighlightedAntId}
        onSelectTurn={(t) => playback.seekTurn(t)}
      />

      <PasteModal
        isOpen={pasteOpen}
        mode={pasteMode}
        initialText={rawInput}
        onClose={() => setPasteOpen(false)}
        onApply={loadNewInput}
      />
    </div>
  );
};

export default App;
