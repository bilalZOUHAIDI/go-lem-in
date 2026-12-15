import type { LemInGraph, SimulationResult } from '../types/lemin';

export interface OverlayRenderParams {
  canvas: HTMLCanvasElement;
  pan: { x: number; y: number };
  zoom: number;
  positions: Map<string, { x: number; y: number }>;
  graph: LemInGraph;
  simulation: SimulationResult | null;
  currentTurn: number;
  activeTransitionTurn: number | null;
  progress: number;
  highlightedAntId: number | null;
}

function easeInOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/**
 * Draws active tunnel flow pulses, simultaneously moving ants, and live room occupancy badges
 * directly onto a hardware-accelerated 2D canvas aligned 1:1 with Cytoscape's pan/zoom.
 */
export function renderAntOverlay(params: OverlayRenderParams): void {
  const {
    canvas,
    pan,
    zoom,
    positions,
    graph,
    simulation,
    currentTurn,
    activeTransitionTurn,
    progress,
    highlightedAntId,
  } = params;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = window.devicePixelRatio || 1;
  const cssW = canvas.clientWidth;
  const cssH = canvas.clientHeight;
  if (cssW === 0 || cssH === 0) return;

  const targetW = Math.round(cssW * dpr);
  const targetH = Math.round(cssH * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);

  if (!simulation || graph.nodes.length === 0) return;

  const isTransitioning = activeTransitionTurn !== null && activeTransitionTurn >= 1;
  const eased = isTransitioning ? easeInOutCubic(progress) : 1;

  // Base snapshot before active transition (or committed turn snapshot when settled)
  const snapshotTurn = isTransitioning
    ? Math.max(0, activeTransitionTurn - 1)
    : Math.max(0, Math.min(simulation.totalTurns, currentTurn));

  const basePositions = simulation.antPositionsByTurn[snapshotTurn];
  const baseOccupancy = simulation.roomOccupancyByTurn[snapshotTurn];
  if (!basePositions || !baseOccupancy) return;

  const activeMoves = isTransitioning
    ? simulation.movesByTurn[activeTransitionTurn] ?? []
    : currentTurn > 0
      ? simulation.movesByTurn[currentTurn] ?? []
      : [];

  // Map moving antId -> move detail during active turn animation
  const movingAntMap = new Map<number, { from: string; to: string }>();
  if (isTransitioning) {
    for (const m of activeMoves) {
      movingAntMap.set(m.antId, { from: m.from, to: m.to });
    }
  }

  const toScreen = (roomName: string): { x: number; y: number } | null => {
    const p = positions.get(roomName);
    if (!p) return null;
    return {
      x: p.x * zoom + pan.x,
      y: p.y * zoom + pan.y,
    };
  };

  // 1. Draw directional tunnel highlights & arrowheads for the active/latest turn's movements
  if (activeMoves.length > 0) {
    ctx.save();
    for (const move of activeMoves) {
      const fromPt = toScreen(move.from);
      const toPt = toScreen(move.to);
      if (!fromPt || !toPt) continue;

      const isAntFocused = highlightedAntId === move.antId;
      ctx.strokeStyle = isAntFocused ? 'rgba(250, 204, 21, 0.92)' : 'rgba(34, 211, 238, 0.65)';
      ctx.lineWidth = isAntFocused ? Math.max(2.5, 3.2 * zoom) : Math.max(1.5, 2.2 * Math.min(zoom, 1.5));
      ctx.beginPath();
      ctx.moveTo(fromPt.x, fromPt.y);
      ctx.lineTo(toPt.x, toPt.y);
      ctx.stroke();

      // Subtle directional chevron near midpoint -> destination
      const dx = toPt.x - fromPt.x;
      const dy = toPt.y - fromPt.y;
      const len = Math.hypot(dx, dy);
      if (len > 22) {
        const angle = Math.atan2(dy, dx);
        const midRatio = isTransitioning ? Math.min(0.88, eased + 0.08) : 0.65;
        const ax = fromPt.x + dx * midRatio;
        const ay = fromPt.y + dy * midRatio;
        const headSize = Math.max(5, Math.min(9, 7 * Math.sqrt(zoom)));
        ctx.fillStyle = isAntFocused ? '#facc15' : '#22d3ee';
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(
          ax - headSize * Math.cos(angle - Math.PI / 6),
          ay - headSize * Math.sin(angle - Math.PI / 6)
        );
        ctx.lineTo(
          ax - headSize * Math.cos(angle + Math.PI / 6),
          ay - headSize * Math.sin(angle + Math.PI / 6)
        );
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // 2. Compute live occupancy counts (during transition: show ants still stationary inside intermediate rooms)
  const roomMovingOut = new Map<string, number>();
  if (isTransitioning) {
    for (const m of activeMoves) {
      roomMovingOut.set(m.from, (roomMovingOut.get(m.from) ?? 0) + 1);
    }
  }

  // Track which intermediate rooms have a stationary ant (only when settled or not moving out)
  const stationaryIntermediateAnt = new Map<string, number>();
  for (let antId = 1; antId <= simulation.ants; antId++) {
    if (isTransitioning && movingAntMap.has(antId)) continue;
    const rIdx = basePositions[antId];
    const rName = simulation.roomNames[rIdx];
    if (!rName || rName === graph.start || rName === graph.end) continue;
    stationaryIntermediateAnt.set(rName, antId);
  }

  // 3. Draw room occupancy badges for all rooms (start, end, and occupied intermediate rooms)
  const nodeRadiusScreen = Math.max(8, Math.min(22, 15 * Math.sqrt(zoom)));
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let rIdx = 0; rIdx < simulation.roomNames.length; rIdx++) {
    const rName = simulation.roomNames[rIdx];
    let count = baseOccupancy[rIdx] ?? 0;
    if (isTransitioning) {
      count = Math.max(0, count - (roomMovingOut.get(rName) ?? 0));
    }

    const isEndpoint = rName === graph.start || rName === graph.end;
    if (count === 0 && !isEndpoint) continue;

    const pt = toScreen(rName);
    if (!pt) continue;
    if (pt.x < -60 || pt.x > cssW + 60 || pt.y < -60 || pt.y > cssH + 60) continue;

    // Stationary ant dot inside occupied intermediate room
    if (!isEndpoint && count > 0) {
      const antId = stationaryIntermediateAnt.get(rName);
      const isFocused = antId !== undefined && highlightedAntId === antId;
      const r = Math.max(4, Math.min(7.5, 5.5 * Math.sqrt(zoom)));
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
      ctx.fillStyle = isFocused ? '#facc15' : '#fbbf24';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#0f172a';
      ctx.stroke();
    }

    // Occupancy pill badge top-right of node
    const badgeText = String(count);
    const fontSize = Math.max(9, Math.min(11, 10 * Math.sqrt(zoom)));
    ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    const textW = ctx.measureText(badgeText).width;
    const pillW = Math.max(16, textW + 8);
    const pillH = 15;
    const bx = pt.x + nodeRadiusScreen * 0.72;
    const by = pt.y - nodeRadiusScreen * 0.78;

    ctx.fillStyle =
      rName === graph.start
        ? 'rgba(6, 78, 59, 0.92)'
        : rName === graph.end
          ? 'rgba(127, 29, 29, 0.92)'
          : 'rgba(14, 116, 144, 0.94)';
    ctx.strokeStyle =
      rName === graph.start
        ? '#34d399'
        : rName === graph.end
          ? '#fb7185'
          : '#38bdf8';
    ctx.lineWidth = 1;

    ctx.beginPath();
    ctx.roundRect(bx - pillW / 2, by - pillH / 2, pillW, pillH, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.fillText(badgeText, bx, by + 0.5);
  }
  ctx.restore();

  // 4. Draw all ants currently moving simultaneously in the active transition
  if (isTransitioning && activeMoves.length > 0) {
    const showAntLabels = zoom >= 0.65 && activeMoves.length <= 60;
    const antRadius = Math.max(4.5, Math.min(8.5, 6.2 * Math.sqrt(zoom)));

    ctx.save();
    for (const move of activeMoves) {
      const fromPt = toScreen(move.from);
      const toPt = toScreen(move.to);
      if (!fromPt || !toPt) continue;

      const x = fromPt.x + (toPt.x - fromPt.x) * eased;
      const y = fromPt.y + (toPt.y - fromPt.y) * eased;

      if (x < -40 || x > cssW + 40 || y < -40 || y > cssH + 40) continue;

      const isFocused = highlightedAntId === move.antId;

      // Subtle motion trail
      const trailStart = Math.max(0, eased - 0.16);
      const tx = fromPt.x + (toPt.x - fromPt.x) * trailStart;
      const ty = fromPt.y + (toPt.y - fromPt.y) * trailStart;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(x, y);
      ctx.strokeStyle = isFocused ? 'rgba(250, 204, 21, 0.7)' : 'rgba(251, 191, 36, 0.45)';
      ctx.lineWidth = antRadius * 1.1;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Ant outer glow
      if (isFocused || activeMoves.length <= 150) {
        ctx.beginPath();
        ctx.arc(x, y, antRadius * (isFocused ? 2.1 : 1.55), 0, Math.PI * 2);
        ctx.fillStyle = isFocused ? 'rgba(250, 204, 21, 0.35)' : 'rgba(251, 191, 36, 0.22)';
        ctx.fill();
      }

      // Ant core orb
      ctx.beginPath();
      ctx.arc(x, y, isFocused ? antRadius * 1.25 : antRadius, 0, Math.PI * 2);
      ctx.fillStyle = isFocused ? '#fde047' : '#f59e0b';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#020617';
      ctx.stroke();

      if (showAntLabels || isFocused) {
        ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        const label = `L${move.antId}`;
        const labelY = y - antRadius - 3;
        ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
        const w = ctx.measureText(label).width + 6;
        ctx.fillRect(x - w / 2, labelY - 11, w, 12);
        ctx.fillStyle = isFocused ? '#fef08a' : '#fde68a';
        ctx.fillText(label, x, labelY);
      }
    }
    ctx.restore();
  }
}
