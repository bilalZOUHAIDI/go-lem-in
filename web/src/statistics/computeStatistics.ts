import type { LemInGraph, ParsedLemin, SimulationResult, WaitEvent } from '../types/lemin';

export interface UsedPathSummary {
  id: string;
  rooms: string[];
  tunnelIds: string[];
  hopCount: number;
  antIds: number[];
  antCount: number;
  firstDepartureTurn: number;
  lastArrivalTurn: number | null;
  completedCount: number;
}

export interface DeliverySeriesPoint {
  turn: number;
  delivered: number;
  remaining: number;
  moves: number;
}

export interface SharedRoomConflict {
  room: string;
  pathIds: string[];
}

export interface SolutionAnalysis {
  pathsUsed: UsedPathSummary[];
  arePathsVertexDisjoint: boolean;
  sharedIntermediateRooms: SharedRoomConflict[];
  peakMovesPerTurn: { turn: number; count: number };
  totalMoveOperations: number;
  averageMovesPerTurn: number;
  deadEndRoomsCount: number;
  waitEventsCount: number;
  sampleWaitEvents: WaitEvent[];
  constraintExplanations: string[];
  optimalityNote: string;
}

export interface FarmStatistics {
  totalAnts: number;
  totalRooms: number;
  totalTunnels: number;
  totalTurns: number;
  averageMovementsPerTurn: number;
  pathsUsedCount: number;
  deadEndRoomsCount: number;
  deliverySeries: DeliverySeriesPoint[];
  analysis: SolutionAnalysis;
}

export interface LiveTurnSnapshot {
  currentTurn: number;
  antsDelivered: number;
  antsRemaining: number;
  movesThisTurn: number;
}

export function computeStatistics(
  parsed: ParsedLemin,
  graph: LemInGraph,
  sim: SimulationResult
): FarmStatistics {
  const totalAnts = parsed.ants;
  const totalRooms = graph.nodes.length;
  const totalTunnels = graph.edges.length;
  const totalTurns = sim.totalTurns;
  const deadEndRoomsCount = graph.nodes.filter((n) => n.isDeadEnd).length;

  let totalMoveOperations = 0;
  let peakTurn = 0;
  let peakCount = 0;
  const deliverySeries: DeliverySeriesPoint[] = new Array(totalTurns + 1);

  for (let t = 0; t <= totalTurns; t++) {
    const moves = t === 0 ? 0 : (sim.movesByTurn[t]?.length ?? 0);
    totalMoveOperations += moves;
    if (moves > peakCount) {
      peakCount = moves;
      peakTurn = t;
    }
    const delivered = sim.deliveredByTurn[t] ?? 0;
    deliverySeries[t] = {
      turn: t,
      delivered,
      remaining: Math.max(0, totalAnts - delivered),
      moves,
    };
  }

  const averageMovementsPerTurn = totalTurns > 0 ? totalMoveOperations / totalTurns : 0;

  // Group ants by the exact room sequence they traversed
  const pathBuckets = new Map<
    string,
    {
      rooms: string[];
      tunnelIds: string[];
      antIds: number[];
      firstDepartureTurn: number;
      lastArrivalTurn: number | null;
      completedCount: number;
    }
  >();

  for (const trace of sim.antTraces) {
    if (trace.rooms.length <= 1) continue; // ant never moved from start
    const key = trace.rooms.join('\u0000');
    let bucket = pathBuckets.get(key);
    if (!bucket) {
      bucket = {
        rooms: trace.rooms,
        tunnelIds: trace.tunnelIds,
        antIds: [],
        firstDepartureTurn: trace.startTurn,
        lastArrivalTurn: trace.arrivalTurn,
        completedCount: 0,
      };
      pathBuckets.set(key, bucket);
    }
    bucket.antIds.push(trace.antId);
    if (trace.startTurn > 0 && (bucket.firstDepartureTurn === 0 || trace.startTurn < bucket.firstDepartureTurn)) {
      bucket.firstDepartureTurn = trace.startTurn;
    }
    if (trace.arrivalTurn !== null) {
      bucket.completedCount++;
      if (bucket.lastArrivalTurn === null || trace.arrivalTurn > bucket.lastArrivalTurn) {
        bucket.lastArrivalTurn = trace.arrivalTurn;
      }
    }
  }

  const sortedBuckets = Array.from(pathBuckets.values()).sort((a, b) => {
    if (a.rooms.length !== b.rooms.length) return a.rooms.length - b.rooms.length;
    return b.antIds.length - a.antIds.length;
  });

  const pathsUsed: UsedPathSummary[] = sortedBuckets.map((b, idx) => ({
    id: `P${idx + 1}`,
    rooms: b.rooms,
    tunnelIds: b.tunnelIds,
    hopCount: Math.max(0, b.rooms.length - 1),
    antIds: b.antIds,
    antCount: b.antIds.length,
    firstDepartureTurn: b.firstDepartureTurn,
    lastArrivalTurn: b.lastArrivalTurn,
    completedCount: b.completedCount,
  }));

  // Check if used paths share any intermediate rooms
  const roomToPathIds = new Map<string, string[]>();
  for (const p of pathsUsed) {
    const seenInPath = new Set<string>();
    for (let i = 1; i < p.rooms.length - 1; i++) {
      const r = p.rooms[i];
      if (seenInPath.has(r)) continue;
      seenInPath.add(r);
      const list = roomToPathIds.get(r);
      if (list) list.push(p.id);
      else roomToPathIds.set(r, [p.id]);
    }
  }

  const sharedIntermediateRooms: SharedRoomConflict[] = [];
  for (const [room, pathIds] of roomToPathIds) {
    if (pathIds.length > 1) {
      sharedIntermediateRooms.push({ room, pathIds });
    }
  }

  const arePathsVertexDisjoint = sharedIntermediateRooms.length === 0;
  const startDeg = graph.adj.get(graph.start)?.length ?? 0;
  const endDeg = graph.adj.get(graph.end)?.length ?? 0;
  const maxTheoreticalParallel = Math.min(startDeg, endDeg);

  const constraintExplanations: string[] = [];

  if (totalTurns === 0) {
    constraintExplanations.push(
      'No movement turns have been provided yet. Load a Go lem-in solution output to inspect active paths, pipelining, and occupancy constraints.'
    );
  } else {
    constraintExplanations.push(
      `Every intermediate room holds at most 1 ant at the end of any turn (only "${graph.start}" and "${graph.end}" have unlimited capacity). An ant can enter an occupied intermediate room on the same turn only if the previous occupant vacates it simultaneously.`
    );

    constraintExplanations.push(
      `Every tunnel carries at most 1 ant per turn. Because "${graph.start}" has ${startDeg} tunnel(s) and "${graph.end}" has ${endDeg} tunnel(s), at most ${maxTheoreticalParallel} ant(s) can depart and arrive in parallel per turn without bottlenecking.`
    );

    if (pathsUsed.length > 0) {
      const shortestUsed = pathsUsed[0];
      constraintExplanations.push(
        `Pipelining along a path of length ${shortestUsed.hopCount} (such as ${shortestUsed.id}: ${shortestUsed.rooms.join(' -> ')}) takes ${shortestUsed.hopCount} turns for the first ant and 1 additional turn per trailing ant (${shortestUsed.hopCount} + ${shortestUsed.antCount} - 1 = ${shortestUsed.hopCount + shortestUsed.antCount - 1} turns for its ${shortestUsed.antCount} ant(s)).`
      );
    }

    if (sharedIntermediateRooms.length > 0) {
      const firstShared = sharedIntermediateRooms[0];
      constraintExplanations.push(
        `Paths ${firstShared.pathIds.join(', ')} intersect at intermediate room "${firstShared.room}". Because "${firstShared.room}" cannot hold two ants simultaneously, movements across those paths must be staggered across separate turns.`
      );
    } else if (pathsUsed.length > 1) {
      constraintExplanations.push(
        `All ${pathsUsed.length} observed paths are vertex-disjoint across intermediate rooms, allowing ants to pipeline simultaneously across separate corridors without room collisions.`
      );
    }

    if (sim.waitEvents.length > 0) {
      const firstWait = sim.waitEvents[0];
      constraintExplanations.push(
        `${sim.waitEvents.length} intermediate wait event(s) occurred (for example, L${firstWait.antId} remained in "${firstWait.room}" during turn ${firstWait.turn}) while downstream tunnels or rooms cleared.`
      );
    }
  }

  const optimalityNote =
    'Optimality status: Not assumed or claimed. Metrics above are computed strictly from the provided graph and Go solver movement lines.';

  return {
    totalAnts,
    totalRooms,
    totalTunnels,
    totalTurns,
    averageMovementsPerTurn,
    pathsUsedCount: pathsUsed.length,
    deadEndRoomsCount,
    deliverySeries,
    analysis: {
      pathsUsed,
      arePathsVertexDisjoint,
      sharedIntermediateRooms,
      peakMovesPerTurn: { turn: peakTurn, count: peakCount },
      totalMoveOperations,
      averageMovesPerTurn: averageMovementsPerTurn,
      deadEndRoomsCount,
      waitEventsCount: sim.waitEvents.length,
      sampleWaitEvents: sim.waitEvents.slice(0, 6),
      constraintExplanations,
      optimalityNote,
    },
  };
}

export function getLiveTurnSnapshot(sim: SimulationResult, currentTurn: number): LiveTurnSnapshot {
  const clampedTurn = Math.max(0, Math.min(sim.totalTurns, currentTurn));
  const antsDelivered = sim.deliveredByTurn[clampedTurn] ?? 0;
  return {
    currentTurn: clampedTurn,
    antsDelivered,
    antsRemaining: Math.max(0, sim.ants - antsDelivered),
    movesThisTurn: clampedTurn > 0 ? (sim.movesByTurn[clampedTurn]?.length ?? 0) : 0,
  };
}
