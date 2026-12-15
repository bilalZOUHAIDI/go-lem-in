import { canonicalTunnelId } from '../parser/parseLemin';
import type {
  AntPathTrace,
  LemInGraph,
  ParsedLemin,
  SimulationResult,
  TurnMoveDetail,
  WaitEvent,
} from '../types/lemin';

export function simulateTurns(parsed: ParsedLemin, graph: LemInGraph): SimulationResult {
  const ants = parsed.ants;
  const roomNames = graph.nodes.map((n) => n.id);
  const startIdx = graph.nodeIndex.get(graph.start) ?? 0;
  const endIdx = graph.nodeIndex.get(graph.end) ?? 0;
  const numRooms = roomNames.length;
  const totalTurns = parsed.turns.length;

  const antPositionsByTurn: Int32Array[] = new Array(totalTurns + 1);
  const roomOccupancyByTurn: Int32Array[] = new Array(totalTurns + 1);
  const deliveredByTurn: number[] = new Array(totalTurns + 1).fill(0);
  const movesByTurn: TurnMoveDetail[][] = new Array(totalTurns + 1);
  movesByTurn[0] = [];

  // Turn 0: all ants sit in start
  const initialPos = new Int32Array(ants + 1);
  initialPos.fill(startIdx);
  antPositionsByTurn[0] = initialPos;

  const initialOcc = new Int32Array(numRooms);
  if (numRooms > 0) {
    initialOcc[startIdx] = ants;
  }
  roomOccupancyByTurn[0] = initialOcc;

  const antTraces: AntPathTrace[] = new Array(ants);
  for (let id = 1; id <= ants; id++) {
    antTraces[id - 1] = {
      antId: id,
      rooms: graph.start ? [graph.start] : [],
      tunnelIds: [],
      startTurn: 0,
      arrivalTurn: null,
      hopCount: 0,
    };
  }

  const waitEvents: WaitEvent[] = [];
  const usedRooms = new Set<string>();
  const usedTunnels = new Set<string>();

  if (graph.start) usedRooms.add(graph.start);

  for (let t = 1; t <= totalTurns; t++) {
    const prevPos = antPositionsByTurn[t - 1];
    const currPos = new Int32Array(prevPos);
    const turn = parsed.turns[t - 1];
    const details: TurnMoveDetail[] = [];
    const movedThisTurn = new Uint8Array(ants + 1);

    for (const move of turn.moves) {
      if (move.antId < 1 || move.antId > ants) continue;
      const destIdx = graph.nodeIndex.get(move.to);
      if (destIdx === undefined) continue;

      const prevRoomIdx = prevPos[move.antId];
      const fromName = roomNames[prevRoomIdx] ?? graph.start;
      const toName = move.to;
      const tunnelId = canonicalTunnelId(fromName, toName);

      currPos[move.antId] = destIdx;
      movedThisTurn[move.antId] = 1;

      details.push({
        antId: move.antId,
        from: fromName,
        to: toName,
        tunnelId,
      });

      usedRooms.add(fromName);
      usedRooms.add(toName);
      usedTunnels.add(tunnelId);

      const trace = antTraces[move.antId - 1];
      if (trace.startTurn === 0) {
        trace.startTurn = t;
      }
      trace.rooms.push(toName);
      trace.tunnelIds.push(tunnelId);
      trace.hopCount++;
      if (toName === graph.end && trace.arrivalTurn === null) {
        trace.arrivalTurn = t;
      }
    }

    // Track stationary wait events inside intermediate rooms
    for (let id = 1; id <= ants; id++) {
      if (!movedThisTurn[id]) {
        const rIdx = currPos[id];
        if (rIdx !== startIdx && rIdx !== endIdx) {
          waitEvents.push({
            antId: id,
            room: roomNames[rIdx],
            turn: t,
          });
        }
      }
    }

    const occ = new Int32Array(numRooms);
    let delivered = 0;
    for (let id = 1; id <= ants; id++) {
      const rIdx = currPos[id];
      if (rIdx >= 0 && rIdx < numRooms) {
        occ[rIdx]++;
        if (rIdx === endIdx) delivered++;
      }
    }

    antPositionsByTurn[t] = currPos;
    roomOccupancyByTurn[t] = occ;
    deliveredByTurn[t] = delivered;
    movesByTurn[t] = details;
  }

  return {
    totalTurns,
    ants,
    roomNames,
    antPositionsByTurn,
    roomOccupancyByTurn,
    movesByTurn,
    deliveredByTurn,
    antTraces,
    waitEvents,
    usedRooms,
    usedTunnels,
  };
}
