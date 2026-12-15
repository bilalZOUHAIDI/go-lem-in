import { canonicalTunnelId } from '../parser/parseLemin';
import type { LemInGraph, ParsedLemin, ValidationIssue } from '../types/lemin';

export interface ValidationReport {
  isValid: boolean;
  canPlay: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  allIssues: ValidationIssue[];
}

export function validateSolution(parsed: ParsedLemin, graph: LemInGraph): ValidationReport {
  const issues: ValidationIssue[] = [...parsed.issues];

  const hasFatalParseError = parsed.issues.some(
    (iss) =>
      iss.severity === 'error' &&
      [
        'EMPTY_INPUT',
        'INVALID_ANTS',
        'MISSING_ANTS',
        'MISSING_START',
        'MISSING_END',
        'SAME_START_END',
        'MISSING_TUNNELS',
      ].includes(iss.code)
  );

  if (!hasFatalParseError && !graph.hasStartToEndPath && parsed.start && parsed.end) {
    issues.push({
      severity: 'error',
      code: 'NO_PATH',
      message: `No valid tunnel path connects start room "${parsed.start}" to end room "${parsed.end}".`,
    });
  }

  if (!hasFatalParseError && parsed.turns.length > 0 && parsed.ants > 0 && parsed.start && parsed.end) {
    const adjSets = new Map<string, Set<string>>();
    for (const [u, neighbors] of graph.adj) {
      adjSets.set(u, new Set(neighbors));
    }

    const antRoom = new Array<string>(parsed.ants + 1).fill(parsed.start);
    const roomOccupant = new Map<string, number>();

    for (const turn of parsed.turns) {
      const movedAnt = new Set<number>();
      const usedTunnel = new Map<string, number>();
      const enteringDest = new Map<string, number>();
      const leavingRoom = new Set<string>();
      const nextRooms = new Map<number, string>();

      for (const move of turn.moves) {
        if (move.antId < 1 || move.antId > parsed.ants) {
          issues.push({
            severity: 'error',
            code: 'UNKNOWN_ANT',
            line: turn.line,
            turn: turn.number,
            antId: move.antId,
            message: `Turn ${turn.number} (line ${turn.line}): unknown ant ID L${move.antId}. Valid ant IDs are L1..L${parsed.ants}.`,
          });
          continue;
        }

        if (movedAnt.has(move.antId)) {
          issues.push({
            severity: 'error',
            code: 'DUPLICATE_ANT_MOVE',
            line: turn.line,
            turn: turn.number,
            antId: move.antId,
            message: `Turn ${turn.number} (line ${turn.line}): ant L${move.antId} moves more than once in the same turn.`,
          });
          continue;
        }
        movedAnt.add(move.antId);

        if (!graph.nodeMap.has(move.to)) {
          issues.push({
            severity: 'error',
            code: 'UNKNOWN_DEST_ROOM',
            line: turn.line,
            turn: turn.number,
            antId: move.antId,
            room: move.to,
            message: `Turn ${turn.number} (line ${turn.line}): ant L${move.antId} moves to unknown room "${move.to}".`,
          });
          continue;
        }

        const currRoom = antRoom[move.antId];
        if (currRoom === parsed.end) {
          issues.push({
            severity: 'error',
            code: 'MOVE_AFTER_END',
            line: turn.line,
            turn: turn.number,
            antId: move.antId,
            room: currRoom,
            message: `Turn ${turn.number} (line ${turn.line}): ant L${move.antId} already reached end room "${parsed.end}" and cannot move to "${move.to}".`,
          });
          continue;
        }

        if (!adjSets.get(currRoom)?.has(move.to)) {
          issues.push({
            severity: 'error',
            code: 'INVALID_TUNNEL',
            line: turn.line,
            turn: turn.number,
            antId: move.antId,
            room: move.to,
            message: `Turn ${turn.number} (line ${turn.line}): ant L${move.antId} is currently in "${currRoom}", which has no tunnel to "${move.to}".`,
          });
          continue;
        }

        const tId = canonicalTunnelId(currRoom, move.to);
        const prevTunnelAnt = usedTunnel.get(tId);
        if (prevTunnelAnt !== undefined) {
          issues.push({
            severity: 'error',
            code: 'TUNNEL_CONFLICT',
            line: turn.line,
            turn: turn.number,
            antId: move.antId,
            tunnelId: tId,
            message: `Turn ${turn.number} (line ${turn.line}): tunnel "${currRoom}-${move.to}" is traversed by multiple ants (L${prevTunnelAnt} and L${move.antId}) in the same turn.`,
          });
          continue;
        }
        usedTunnel.set(tId, move.antId);

        if (move.to !== parsed.end && move.to !== parsed.start) {
          const prevEntering = enteringDest.get(move.to);
          if (prevEntering !== undefined) {
            issues.push({
              severity: 'error',
              code: 'SAME_TURN_ROOM_COLLISION',
              line: turn.line,
              turn: turn.number,
              antId: move.antId,
              room: move.to,
              message: `Turn ${turn.number} (line ${turn.line}): intermediate room "${move.to}" cannot receive both L${prevEntering} and L${move.antId} in the same turn.`,
            });
            continue;
          }
          enteringDest.set(move.to, move.antId);
        }

        if (currRoom !== parsed.start && currRoom !== parsed.end) {
          leavingRoom.add(currRoom);
        }
        nextRooms.set(move.antId, move.to);
      }

      for (const [destRoom, enteringAnt] of enteringDest) {
        const occupant = roomOccupant.get(destRoom);
        if (occupant !== undefined && !leavingRoom.has(destRoom)) {
          issues.push({
            severity: 'error',
            code: 'OCCUPIED_ROOM',
            line: turn.line,
            turn: turn.number,
            antId: enteringAnt,
            room: destRoom,
            message: `Turn ${turn.number} (line ${turn.line}): ant L${enteringAnt} cannot enter intermediate room "${destRoom}" because L${occupant} remains inside it.`,
          });
        }
      }

      for (const [antId, nextRoom] of nextRooms) {
        const prevRoom = antRoom[antId];
        if (prevRoom !== parsed.start && prevRoom !== parsed.end && roomOccupant.get(prevRoom) === antId) {
          roomOccupant.delete(prevRoom);
        }
        antRoom[antId] = nextRoom;
      }
      for (const [antId, nextRoom] of nextRooms) {
        if (nextRoom !== parsed.start && nextRoom !== parsed.end) {
          roomOccupant.set(nextRoom, antId);
        }
      }
    }

    let delivered = 0;
    for (let id = 1; id <= parsed.ants; id++) {
      if (antRoom[id] === parsed.end) delivered++;
    }
    if (delivered < parsed.ants) {
      issues.push({
        severity: 'warning',
        code: 'INCOMPLETE_SOLUTION',
        message: `Incomplete delivery: ${delivered} of ${parsed.ants} ants reached end room "${parsed.end}" after ${parsed.turns.length} turns.`,
      });
    }
  }

  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.filter((i) => i.severity === 'warning');

  return {
    isValid: errors.length === 0,
    canPlay: errors.length === 0 && parsed.turns.length > 0,
    errors,
    warnings,
    allIssues: issues,
  };
}
