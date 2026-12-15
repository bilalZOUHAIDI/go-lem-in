import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import cytoscape, { type Core, type EdgeSingular, type ElementDefinition } from 'cytoscape';
import {
  Crosshair,
  Eye,
  EyeOff,
  GitBranch,
  Maximize2,
  RotateCcw,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { GraphNode, LemInGraph, SimulationResult } from '../types/lemin';
import { readLeminFile } from '../utils/readLeminFile';
import { renderAntOverlay } from './AntOverlayCanvas';

interface GraphCanvasProps {
  graph: LemInGraph;
  simulation: SimulationResult | null;
  currentTurn: number;
  activeTransitionTurn: number | null;
  progress: number;
  highlightedPathRooms: string[] | null;
  highlightedPathTunnelIds: Set<string> | null;
  highlightedAntId: number | null;
  selectedRoom: string | null;
  onSelectRoom: (roomId: string | null) => void;
  onFileDrop?: (content: string, filename: string) => void;
}

interface HoveredRoomInfo {
  node: GraphNode;
  screenX: number;
  screenY: number;
}

export const GraphCanvas: React.FC<GraphCanvasProps> = ({
  graph,
  simulation,
  currentTurn,
  activeTransitionTurn,
  progress,
  highlightedPathRooms,
  highlightedPathTunnelIds,
  highlightedAntId,
  selectedRoom,
  onSelectRoom,
  onFileDrop,
}) => {
  const cyContainerRef = useRef<HTMLDivElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cyRef = useRef<Core | null>(null);
  const positionsRef = useRef<Map<string, { x: number; y: number }>>(new Map());

  const [showUsedPaths, setShowUsedPaths] = useState(true);
  const [showShortestPath, setShowShortestPath] = useState(false);
  const [showLabels, setShowLabels] = useState(graph.nodes.length <= 120);
  const [hoveredRoom, setHoveredRoom] = useState<HoveredRoomInfo | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  // Sync default label visibility cleanly when switching between small and large graphs
  useEffect(() => {
    setShowLabels(graph.nodes.length <= 120);
  }, [graph]);

  const shortestPathEdgeSet = useMemo(() => {
    const s = new Set<string>();
    for (let i = 0; i < graph.shortestPath.length - 1; i++) {
      const a = graph.shortestPath[i];
      const b = graph.shortestPath[i + 1];
      s.add(a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`);
    }
    return s;
  }, [graph.shortestPath]);

  const shortestPathRoomSet = useMemo(() => new Set(graph.shortestPath), [graph.shortestPath]);

  // Helper to redraw the synchronized 2D ant overlay canvas
  const drawOverlay = useCallback(() => {
    const cy = cyRef.current;
    const canvas = overlayCanvasRef.current;
    if (!cy || !canvas) return;
    renderAntOverlay({
      canvas,
      pan: cy.pan(),
      zoom: cy.zoom(),
      positions: positionsRef.current,
      graph,
      simulation,
      currentTurn,
      activeTransitionTurn,
      progress,
      highlightedAntId,
    });
  }, [graph, simulation, currentTurn, activeTransitionTurn, progress, highlightedAntId]);

  const drawOverlayRef = useRef(drawOverlay);
  drawOverlayRef.current = drawOverlay;

  const selectedRoomRef = useRef<string | null>(selectedRoom);
  selectedRoomRef.current = selectedRoom;

  // Initialize / rebuild Cytoscape graph whenever `graph` changes
  useEffect(() => {
    const container = cyContainerRef.current;
    if (!container) return;

    const elements: ElementDefinition[] = [];
    const initialPositions = new Map<string, { x: number; y: number }>();

    for (const n of graph.nodes) {
      initialPositions.set(n.id, { x: n.layoutX, y: n.layoutY });
      elements.push({
        group: 'nodes',
        data: {
          id: n.id,
          label: n.id,
          role: n.role,
          xCoord: n.x,
          yCoord: n.y,
        },
        position: { x: n.layoutX, y: n.layoutY },
      });
    }

    for (const e of graph.edges) {
      elements.push({
        group: 'edges',
        data: {
          id: e.id,
          source: e.from,
          target: e.to,
          isDeadEndBranch: e.isDeadEndBranch ? 'yes' : 'no',
        },
      });
    }

    positionsRef.current = initialPositions;

    const isLarge = graph.nodes.length > 100;

    const cy = cytoscape({
      container,
      elements,
      layout: { name: 'preset', fit: true, padding: 56 },
      minZoom: 0.08,
      maxZoom: 4.5,
      wheelSensitivity: 0.25,
      pixelRatio: window.devicePixelRatio || 1,
      textureOnViewport: isLarge,
      hideEdgesOnViewport: false,
      style: [
        {
          selector: 'node',
          style: {
            'background-color': '#1d4ed8',
            'border-color': '#60a5fa',
            'border-width': 2,
            width: isLarge ? 20 : 28,
            height: isLarge ? 20 : 28,
            label: 'data(label)',
            color: '#e2e8f0',
            'font-size': isLarge ? 9 : 11,
            'font-weight': 600,
            'text-valign': 'bottom',
            'text-margin-y': 5,
            'text-background-color': '#020617',
            'text-background-opacity': 0.78,
            'text-background-padding': '2px',
            'text-background-shape': 'roundrectangle',
            'z-index': 10,
          },
        },
        {
          selector: 'node[role = "start"]',
          style: {
            'background-color': '#059669',
            'border-color': '#34d399',
            'border-width': 3,
            width: isLarge ? 28 : 36,
            height: isLarge ? 28 : 36,
            'z-index': 30,
          },
        },
        {
          selector: 'node[role = "end"]',
          style: {
            'background-color': '#dc2626',
            'border-color': '#fb7185',
            'border-width': 3,
            width: isLarge ? 28 : 36,
            height: isLarge ? 28 : 36,
            'z-index': 30,
          },
        },
        {
          selector: 'node[role = "dead-end"]',
          style: {
            'background-color': '#292524',
            'border-color': '#f59e0b',
            'border-style': 'dashed',
            'border-width': 2,
            shape: 'diamond',
            width: isLarge ? 18 : 24,
            height: isLarge ? 18 : 24,
            opacity: 0.8,
            color: '#fbbf24',
          },
        },
        {
          selector: 'node.nolabel',
          style: {
            label: '',
          },
        },
        {
          selector: 'node.used-path',
          style: {
            'border-color': '#38bdf8',
            'border-width': 2.5,
          },
        },
        {
          selector: 'node.shortest-path',
          style: {
            'border-color': '#a855f7',
            'border-width': 3,
          },
        },
        {
          selector: 'node.focused-path',
          style: {
            'background-color': '#0284c7',
            'border-color': '#38bdf8',
            'border-width': 3.5,
            'z-index': 35,
          },
        },
        {
          selector: 'node.selected-room',
          style: {
            'border-color': '#facc15',
            'border-width': 4,
            'z-index': 40,
          },
        },
        {
          selector: 'node.neighbor-room',
          style: {
            'border-color': '#fde047',
            'border-width': 2.5,
            'z-index': 25,
          },
        },
        {
          selector: 'node.dimmed',
          style: {
            opacity: 0.25,
          },
        },
        {
          selector: 'edge',
          style: {
            width: isLarge ? 1.4 : 2,
            'line-color': '#334155',
            'curve-style': 'haystack',
            opacity: 0.72,
            'z-index': 1,
          },
        },
        {
          selector: 'edge[isDeadEndBranch = "yes"]',
          style: {
            'line-style': 'dashed',
            'line-color': '#78350f',
            opacity: 0.55,
          },
        },
        {
          selector: 'edge.used-path',
          style: {
            'line-color': '#0ea5e9',
            width: isLarge ? 2.2 : 3,
            opacity: 0.85,
            'z-index': 5,
          },
        },
        {
          selector: 'edge.shortest-path',
          style: {
            'line-color': '#a855f7',
            'line-style': 'dashed',
            width: 3,
            opacity: 0.92,
            'z-index': 6,
          },
        },
        {
          selector: 'edge.focused-path',
          style: {
            'line-color': '#38bdf8',
            width: 4,
            opacity: 1,
            'z-index': 15,
          },
        },
        {
          selector: 'edge.connected-highlight',
          style: {
            'line-color': '#facc15',
            width: 3.4,
            opacity: 1,
            'z-index': 20,
          },
        },
        {
          selector: 'edge.dimmed',
          style: {
            opacity: 0.16,
          },
        },
      ],
    });

    cyRef.current = cy;

    const handleRedraw = () => drawOverlayRef.current();

    cy.on('pan zoom resize render layoutstop', handleRedraw);

    cy.on('position', 'node', (evt) => {
      const node = evt.target;
      const p = node.position();
      positionsRef.current.set(node.id(), { x: p.x, y: p.y });
      drawOverlayRef.current();
    });

    cy.on('tap', 'node', (evt) => {
      const id = evt.target.id();
      onSelectRoom(id);
    });

    cy.on('tap', (evt) => {
      if (evt.target === cy) {
        onSelectRoom(null);
      }
    });

    cy.on('mouseover', 'node', (evt) => {
      const id = evt.target.id();
      const gNode = graph.nodeMap.get(id);
      if (!gNode) return;
      const rp = evt.target.renderedPosition();
      setHoveredRoom({
        node: gNode,
        screenX: rp.x,
        screenY: rp.y,
      });
      evt.target.connectedEdges().addClass('connected-highlight');
    });

    cy.on('mouseout', 'node', (evt) => {
      setHoveredRoom(null);
      const sel = selectedRoomRef.current;
      if (!sel) {
        evt.target.connectedEdges().removeClass('connected-highlight');
      } else if (evt.target.id() !== sel) {
        evt.target.connectedEdges().forEach((edge: EdgeSingular) => {
          const src = edge.source().id();
          const tgt = edge.target().id();
          if (src !== sel && tgt !== sel) {
            edge.removeClass('connected-highlight');
          }
        });
      }
    });

    // Initial draw
    requestAnimationFrame(() => drawOverlayRef.current());

    return () => {
      cy.destroy();
      cyRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graph]);

  // Apply highlighting classes (used paths, shortest path, focused path, selected room, label toggle)
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;

    cy.batch(() => {
      cy.nodes().removeClass(
        'used-path shortest-path focused-path selected-room neighbor-room dimmed nolabel'
      );
      cy.edges().removeClass(
        'used-path shortest-path focused-path connected-highlight dimmed'
      );

      if (!showLabels) {
        cy.nodes('[role != "start"][role != "end"]').addClass('nolabel');
      }

      if (showUsedPaths && simulation) {
        for (const r of simulation.usedRooms) {
          cy.$id(r).addClass('used-path');
        }
        for (const tId of simulation.usedTunnels) {
          cy.$id(tId).addClass('used-path');
        }
      }

      if (showShortestPath && graph.shortestPath.length > 0) {
        for (const r of shortestPathRoomSet) {
          cy.$id(r).addClass('shortest-path');
        }
        for (const tId of shortestPathEdgeSet) {
          cy.$id(tId).addClass('shortest-path');
        }
      }

      if (highlightedPathRooms && highlightedPathRooms.length > 0) {
        const pathRoomSet = new Set(highlightedPathRooms);
        cy.nodes().forEach((n) => {
          if (pathRoomSet.has(n.id())) {
            n.addClass('focused-path');
          } else {
            n.addClass('dimmed');
          }
        });
        cy.edges().forEach((e) => {
          if (highlightedPathTunnelIds?.has(e.id())) {
            e.addClass('focused-path');
          } else {
            e.addClass('dimmed');
          }
        });
      }

      if (selectedRoom) {
        const selNode = cy.$id(selectedRoom);
        if (selNode.length > 0) {
          selNode.removeClass('dimmed nolabel').addClass('selected-room');
          selNode.connectedEdges().removeClass('dimmed').addClass('connected-highlight');
          selNode.neighborhood('node').removeClass('dimmed nolabel').addClass('neighbor-room');
        }
      }
    });

    drawOverlay();
  }, [
    graph,
    simulation,
    showUsedPaths,
    showShortestPath,
    showLabels,
    highlightedPathRooms,
    highlightedPathTunnelIds,
    selectedRoom,
    shortestPathRoomSet,
    shortestPathEdgeSet,
    drawOverlay,
  ]);

  // Redraw ant overlay every turn/frame during playback or scrubbing
  useEffect(() => {
    drawOverlay();
  }, [drawOverlay]);

  const handleZoomIn = () => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.zoom({
      level: Math.min(4.5, cy.zoom() * 1.28),
      renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
    });
  };

  const handleZoomOut = () => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.zoom({
      level: Math.max(0.08, cy.zoom() * 0.78),
      renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
    });
  };

  const handleFit = () => {
    cyRef.current?.fit(undefined, 56);
  };

  const handleResetLayout = () => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.batch(() => {
      for (const n of graph.nodes) {
        cy.$id(n.id).position({ x: n.layoutX, y: n.layoutY });
        positionsRef.current.set(n.id, { x: n.layoutX, y: n.layoutY });
      }
    });
    cy.fit(undefined, 56);
    drawOverlay();
  };

  const handleForceLayout = () => {
    const cy = cyRef.current;
    if (!cy) return;
    const layout = cy.layout({
      name: 'cose',
      animate: graph.nodes.length <= 120,
      animationDuration: 450,
      fit: true,
      padding: 56,
      nodeRepulsion: () => 6500,
      idealEdgeLength: () => 95,
    });
    layout.run();
  };

  // Compute hovered room's current live occupancy & ant IDs
  const hoveredOccupancy = useMemo(() => {
    if (!hoveredRoom || !simulation) return { count: 0, antIds: [] as number[] };
    const snapTurn =
      activeTransitionTurn !== null
        ? Math.max(0, activeTransitionTurn - 1)
        : Math.max(0, Math.min(simulation.totalTurns, currentTurn));
    const rIdx = graph.nodeIndex.get(hoveredRoom.node.id);
    if (rIdx === undefined) return { count: 0, antIds: [] as number[] };
    const count = simulation.roomOccupancyByTurn[snapTurn]?.[rIdx] ?? 0;
    const antIds: number[] = [];
    const posArr = simulation.antPositionsByTurn[snapTurn];
    if (posArr && count > 0) {
      for (let id = 1; id <= simulation.ants; id++) {
        if (posArr[id] === rIdx) {
          antIds.push(id);
          if (antIds.length >= 12) break;
        }
      }
    }
    return { count, antIds };
  }, [hoveredRoom, simulation, currentTurn, activeTransitionTurn, graph.nodeIndex]);

  const selectedRoomDetails = useMemo(() => {
    if (!selectedRoom) return null;
    const node = graph.nodeMap.get(selectedRoom);
    if (!node) return null;
    const snapTurn =
      activeTransitionTurn !== null
        ? Math.max(0, activeTransitionTurn - 1)
        : Math.max(0, Math.min(simulation?.totalTurns ?? 0, currentTurn));
    const rIdx = graph.nodeIndex.get(selectedRoom);
    const count =
      simulation && rIdx !== undefined ? (simulation.roomOccupancyByTurn[snapTurn]?.[rIdx] ?? 0) : 0;
    const antIds: number[] = [];
    if (simulation && rIdx !== undefined && count > 0) {
      const posArr = simulation.antPositionsByTurn[snapTurn];
      for (let id = 1; id <= simulation.ants; id++) {
        if (posArr[id] === rIdx) {
          antIds.push(id);
          if (antIds.length >= 15) break;
        }
      }
    }
    return { node, count, antIds };
  }, [selectedRoom, graph, simulation, currentTurn, activeTransitionTurn]);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && onFileDrop) {
      const text = await readLeminFile(file);
      onFileDrop(text, file.name);
    }
  };

  return (
    <div
      className="relative h-full w-full overflow-hidden bg-[#060b16]"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Subtle architectural grid backdrop */}
      <div
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            'radial-gradient(circle at 1px 1px, rgba(148, 163, 184, 0.28) 1px, transparent 0)',
          backgroundSize: '28px 28px',
        }}
      />

      {/* Cytoscape interactive graph container */}
      <div ref={cyContainerRef} className="absolute inset-0 h-full w-full" />

      {/* Synchronized hardware-accelerated Canvas overlay for 500+ ants & badges */}
      <canvas
        ref={overlayCanvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
      />

      {/* Drag & drop overlay */}
      {isDragOver && (
        <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center border-2 border-dashed border-sky-400 bg-sky-950/50 backdrop-blur-xs">
          <div className="rounded-xl border border-sky-500/40 bg-slate-900/95 px-6 py-4 text-center shadow-2xl">
            <p className="text-sm font-semibold text-sky-300">Drop Lem-in file to visualize</p>
            <p className="mt-1 text-xs text-slate-400">Supports Go lem-in output or raw map files</p>
          </div>
        </div>
      )}

      {/* Top-left floating Graph Controls */}
      <div className="absolute left-3 top-3 z-20 flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-800/90 bg-slate-950/85 p-1.5 shadow-xl backdrop-blur-md">
        <button
          type="button"
          onClick={handleZoomIn}
          title="Zoom in"
          className="rounded-lg p-1.5 text-slate-300 transition hover:bg-slate-800 hover:text-white"
        >
          <ZoomIn className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={handleZoomOut}
          title="Zoom out"
          className="rounded-lg p-1.5 text-slate-300 transition hover:bg-slate-800 hover:text-white"
        >
          <ZoomOut className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={handleFit}
          title="Fit graph to view"
          className="rounded-lg p-1.5 text-slate-300 transition hover:bg-slate-800 hover:text-white"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={handleResetLayout}
          title="Reset to input coordinate layout"
          className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Reset</span>
        </button>
        <button
          type="button"
          onClick={handleForceLayout}
          title="Auto-spread layout (COSE)"
          className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Spread</span>
        </button>

        <div className="mx-0.5 h-4 w-px bg-slate-800" />

        <button
          type="button"
          onClick={() => setShowUsedPaths((v) => !v)}
          title="Highlight paths used by ants"
          className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition ${
            showUsedPaths
              ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40'
              : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
          }`}
        >
          <GitBranch className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Used Paths</span>
        </button>

        <button
          type="button"
          onClick={() => setShowShortestPath((v) => !v)}
          title="Highlight shortest BFS path"
          className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition ${
            showShortestPath
              ? 'bg-purple-500/20 text-purple-300 ring-1 ring-purple-500/40'
              : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
          }`}
        >
          <Crosshair className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Shortest</span>
        </button>

        <button
          type="button"
          onClick={() => setShowLabels((v) => !v)}
          title="Toggle room labels"
          className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition ${
            showLabels
              ? 'bg-slate-800 text-slate-200'
              : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
          }`}
        >
          {showLabels ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          <span className="hidden md:inline">Labels</span>
        </button>
      </div>

      {/* Bottom-left Graph Legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-20 flex flex-wrap items-center gap-3 rounded-xl border border-slate-800/80 bg-slate-950/85 px-3 py-2 text-[11px] text-slate-300 shadow-lg backdrop-blur-md">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-emerald-400/50" />
          Start
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-rose-400/50" />
          End
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-blue-600 ring-2 ring-blue-400/50" />
          Room
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rotate-45 border border-dashed border-amber-400 bg-stone-800" />
          Dead-end
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]" />
          Ant
        </span>
      </div>

      {/* Selected Room Inspector card (top-right inside canvas) */}
      {selectedRoomDetails && (
        <div className="absolute right-3 top-3 z-20 w-64 rounded-xl border border-slate-700/80 bg-slate-950/92 p-3 text-xs shadow-2xl backdrop-blur-md">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  selectedRoomDetails.node.isStart
                    ? 'bg-emerald-400'
                    : selectedRoomDetails.node.isEnd
                      ? 'bg-rose-400'
                      : selectedRoomDetails.node.isDeadEnd
                        ? 'bg-amber-400'
                        : 'bg-sky-400'
                }`}
              />
              <span className="font-mono text-sm font-bold text-slate-100">
                {selectedRoomDetails.node.id}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onSelectRoom(null)}
              className="rounded px-1.5 py-0.5 text-[11px] text-slate-400 hover:bg-slate-800 hover:text-slate-200"
            >
              Clear
            </button>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] text-slate-300">
            <div className="rounded bg-slate-900/90 px-2 py-1">
              <span className="text-slate-500">Coords:</span>{' '}
              <span className="font-mono text-slate-200">
                ({selectedRoomDetails.node.x}, {selectedRoomDetails.node.y})
              </span>
            </div>
            <div className="rounded bg-slate-900/90 px-2 py-1">
              <span className="text-slate-500">Tunnels:</span>{' '}
              <span className="font-mono text-slate-200">{selectedRoomDetails.node.degree}</span>
            </div>
            <div className="col-span-2 rounded bg-slate-900/90 px-2 py-1">
              <span className="text-slate-500">Ants inside:</span>{' '}
              <span className="font-mono font-semibold text-amber-300">
                {selectedRoomDetails.count}
              </span>
              {selectedRoomDetails.antIds.length > 0 && (
                <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                  ({selectedRoomDetails.antIds.map((id) => `L${id}`).join(', ')}
                  {selectedRoomDetails.count > selectedRoomDetails.antIds.length ? '…' : ''})
                </span>
              )}
            </div>
          </div>
          <div className="mt-2 text-[11px] text-slate-400">
            <span className="text-slate-500">Neighbors: </span>
            <span className="font-mono text-slate-300">
              {selectedRoomDetails.node.neighbors.slice(0, 8).join(', ')}
              {selectedRoomDetails.node.neighbors.length > 8
                ? ` (+${selectedRoomDetails.node.neighbors.length - 8})`
                : ''}
            </span>
          </div>
        </div>
      )}

      {/* Floating Hover Tooltip */}
      {hoveredRoom && (
        <div
          className="pointer-events-none absolute z-30 min-w-[185px] rounded-lg border border-slate-700 bg-slate-950/95 px-3 py-2 text-xs shadow-2xl backdrop-blur-md"
          style={{
            left: Math.min(
              (cyContainerRef.current?.clientWidth ?? 600) - 210,
              Math.max(12, hoveredRoom.screenX + 16)
            ),
            top: Math.max(12, hoveredRoom.screenY - 12),
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono font-bold text-slate-100">{hoveredRoom.node.id}</span>
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                hoveredRoom.node.role === 'start'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : hoveredRoom.node.role === 'end'
                    ? 'bg-rose-500/20 text-rose-300'
                    : hoveredRoom.node.role === 'dead-end'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-sky-500/20 text-sky-300'
              }`}
            >
              {hoveredRoom.node.role}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
            <span>Coordinates</span>
            <span className="font-mono text-slate-200">
              ({hoveredRoom.node.x}, {hoveredRoom.node.y})
            </span>
          </div>
          <div className="mt-0.5 flex items-center justify-between text-[11px] text-slate-400">
            <span>Connected tunnels</span>
            <span className="font-mono text-slate-200">{hoveredRoom.node.degree}</span>
          </div>
          <div className="mt-0.5 flex items-center justify-between text-[11px] text-slate-400">
            <span>Occupancy (Turn {activeTransitionTurn ? activeTransitionTurn - 1 : currentTurn})</span>
            <span className="font-mono font-semibold text-amber-300">
              {hoveredOccupancy.count}
            </span>
          </div>
          {hoveredOccupancy.antIds.length > 0 && (
            <div className="mt-1 truncate font-mono text-[10px] text-slate-400">
              {hoveredOccupancy.antIds.map((id) => `L${id}`).join(' ')}
              {hoveredOccupancy.count > hoveredOccupancy.antIds.length ? ' …' : ''}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
