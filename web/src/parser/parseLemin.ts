import type {
  ParsedLemin,
  ParsedMove,
  ParsedRoom,
  ParsedTunnel,
  ParsedTurn,
  ValidationIssue,
} from '../types/lemin';

export function canonicalTunnelId(a: string, b: string): string {
  return a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
}

function isStrictInt(token: string): boolean {
  return /^-?\d+$/.test(token);
}

function isPositiveInt(token: string): boolean {
  return /^\d+$/.test(token) && Number(token) > 0 && Number.isSafeInteger(Number(token));
}

function looksLikeMovementLine(trimmed: string): boolean {
  const tokens = trimmed.split(/\s+/);
  if (tokens.length === 0) return false;
  return tokens.every((tok) => /^L\d+-.+/.test(tok));
}

function isKnownTunnelExpr(expr: string, roomMap: Map<string, ParsedRoom>): boolean {
  if (/\s/.test(expr) || !expr.includes('-')) return false;
  for (let i = 1; i < expr.length - 1; i++) {
    if (expr[i] !== '-') continue;
    if (roomMap.has(expr.slice(0, i)) && roomMap.has(expr.slice(i + 1))) {
      return true;
    }
  }
  return false;
}

function resolveTunnelEndpoints(
  expr: string,
  roomMap: Map<string, ParsedRoom>,
  lineNum: number
): { from: string; to: string } | { issue: ValidationIssue } {
  const matches: Array<{ from: string; to: string }> = [];
  for (let i = 1; i < expr.length - 1; i++) {
    if (expr[i] !== '-') continue;
    const left = expr.slice(0, i);
    const right = expr.slice(i + 1);
    if (roomMap.has(left) && roomMap.has(right)) {
      matches.push({ from: left, to: right });
    }
  }
  if (matches.length === 1) {
    return matches[0];
  }
  if (matches.length > 1) {
    return {
      issue: {
        severity: 'error',
        code: 'AMBIGUOUS_TUNNEL',
        line: lineNum,
        message: `Ambiguous hyphenated tunnel "${expr}" at line ${lineNum}.`,
      },
    };
  }
  const dashCount = (expr.match(/-/g) || []).length;
  if (dashCount === 1) {
    const [a, b] = expr.split('-');
    if (!roomMap.has(a)) {
      return {
        issue: {
          severity: 'error',
          code: 'UNKNOWN_TUNNEL_ROOM',
          line: lineNum,
          room: a,
          message: `Line ${lineNum}: tunnel "${expr}" references unknown room "${a}".`,
        },
      };
    }
    return {
      issue: {
        severity: 'error',
        code: 'UNKNOWN_TUNNEL_ROOM',
        line: lineNum,
        room: b,
        message: `Line ${lineNum}: tunnel "${expr}" references unknown room "${b}".`,
      },
    };
  }
  return {
    issue: {
      severity: 'error',
      code: 'UNKNOWN_TUNNEL_ROOM',
      line: lineNum,
      message: `Line ${lineNum}: tunnel "${expr}" references unknown room(s).`,
    },
  };
}

function parseMovementLine(
  trimmed: string,
  lineNum: number,
  turnNum: number
): { moves: ParsedMove[]; issues: ValidationIssue[] } {
  const tokens = trimmed.split(/\s+/);
  const moves: ParsedMove[] = [];
  const issues: ValidationIssue[] = [];

  for (const tok of tokens) {
    const dash = tok.indexOf('-');
    if (!tok.startsWith('L') || dash <= 1 || dash === tok.length - 1) {
      issues.push({
        severity: 'error',
        code: 'INVALID_MOVE_SYNTAX',
        line: lineNum,
        turn: turnNum,
        message: `Turn ${turnNum} (line ${lineNum}): invalid movement syntax "${tok}". Expected L<ant_id>-<destination_room>.`,
      });
      continue;
    }
    const idStr = tok.slice(1, dash);
    if (!/^\d+$/.test(idStr)) {
      issues.push({
        severity: 'error',
        code: 'INVALID_MOVE_SYNTAX',
        line: lineNum,
        turn: turnNum,
        message: `Turn ${turnNum} (line ${lineNum}): invalid ant identifier in "${tok}".`,
      });
      continue;
    }
    const antId = Number(idStr);
    const to = tok.slice(dash + 1);
    moves.push({ antId, to, raw: tok });
  }

  return { moves, issues };
}

export function parseLemin(raw: string): ParsedLemin {
  const cleaned = raw.replace(/^\uFEFF/, '');
  const normalized = cleaned.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');

  while (lines.length > 0 && lines[lines.length - 1].trim() === '') {
    lines.pop();
  }

  const issues: ValidationIssue[] = [];
  const rooms: ParsedRoom[] = [];
  const roomMap = new Map<string, ParsedRoom>();
  const tunnels: ParsedTunnel[] = [];
  const seenTunnelIds = new Set<string>();
  const turns: ParsedTurn[] = [];
  const usedCoords = new Map<string, string>();
  const inputLines: string[] = [];
  const movementLines: string[] = [];

  if (lines.length === 0) {
    issues.push({
      severity: 'error',
      code: 'EMPTY_INPUT',
      message: 'Input is empty. Provide a Lem-in map and optional movement lines.',
    });
    return {
      ants: 0,
      rooms,
      roomMap,
      tunnels,
      start: '',
      end: '',
      turns,
      rawInputSection: '',
      rawMovementSection: '',
      hasMovements: false,
      issues,
    };
  }

  let ants = 0;
  let parsedAnts = false;
  let pendingDirective: 'start' | 'end' | '' = '';
  let start = '';
  let end = '';
  let inTunnels = false;
  let inMoves = false;
  let blankAfterHeader = false;
  let turnNumber = 0;

  for (let i = 0; i < lines.length; i++) {
    const lineNum = i + 1;
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (trimmed === '') {
      if (!parsedAnts) {
        continue;
      }
      if (pendingDirective !== '') {
        issues.push({
          severity: 'error',
          code: 'DANGLING_DIRECTIVE',
          line: lineNum,
          message: `Line ${lineNum}: ##${pendingDirective} must be immediately followed by a room definition.`,
        });
        pendingDirective = '';
      }
      if (!inMoves) {
        if (inTunnels) {
          blankAfterHeader = true;
        }
        continue;
      }
      // Skip extra blank lines inside the movement block without disabling playback
      continue;
    }

    if (trimmed.startsWith('#')) {
      if (!inMoves) {
        inputLines.push(rawLine);
      } else {
        movementLines.push(rawLine);
      }

      if (trimmed === '##start') {
        if (inTunnels || inMoves) {
          issues.push({
            severity: 'error',
            code: 'LATE_DIRECTIVE',
            line: lineNum,
            message: `Line ${lineNum}: ##start cannot appear after tunnels or movement lines.`,
          });
        } else if (start !== '' || pendingDirective === 'start') {
          issues.push({
            severity: 'error',
            code: 'DUPLICATE_START',
            line: lineNum,
            message: `Line ${lineNum}: duplicate ##start directive.`,
          });
        } else if (pendingDirective === 'end') {
          issues.push({
            severity: 'error',
            code: 'CONFLICTING_DIRECTIVES',
            line: lineNum,
            message: `Line ${lineNum}: ##start cannot follow ##end without a room definition.`,
          });
          pendingDirective = 'start';
        } else {
          pendingDirective = 'start';
        }
      } else if (trimmed === '##end') {
        if (inTunnels || inMoves) {
          issues.push({
            severity: 'error',
            code: 'LATE_DIRECTIVE',
            line: lineNum,
            message: `Line ${lineNum}: ##end cannot appear after tunnels or movement lines.`,
          });
        } else if (end !== '' || pendingDirective === 'end') {
          issues.push({
            severity: 'error',
            code: 'DUPLICATE_END',
            line: lineNum,
            message: `Line ${lineNum}: duplicate ##end directive.`,
          });
        } else if (pendingDirective === 'start') {
          issues.push({
            severity: 'error',
            code: 'CONFLICTING_DIRECTIVES',
            line: lineNum,
            message: `Line ${lineNum}: ##end cannot follow ##start without a room definition.`,
          });
          pendingDirective = 'end';
        } else {
          pendingDirective = 'end';
        }
      }
      continue;
    }

    if (
      !inMoves &&
      parsedAnts &&
      inTunnels &&
      (looksLikeMovementLine(trimmed) || (blankAfterHeader && !isKnownTunnelExpr(trimmed, roomMap)))
    ) {
      inMoves = true;
    }

    if (inMoves) {
      movementLines.push(rawLine);
      turnNumber++;
      const { moves, issues: moveIssues } = parseMovementLine(trimmed, lineNum, turnNumber);
      issues.push(...moveIssues);
      turns.push({
        number: turnNumber,
        line: lineNum,
        raw: rawLine,
        moves,
      });
      continue;
    }

    inputLines.push(rawLine);

    if (!parsedAnts) {
      if (pendingDirective !== '') {
        issues.push({
          severity: 'error',
          code: 'DIRECTIVE_BEFORE_ANTS',
          line: lineNum,
          message: `Line ${lineNum}: ##${pendingDirective} cannot appear before the number of ants.`,
        });
        pendingDirective = '';
      }
      if (!isPositiveInt(trimmed)) {
        issues.push({
          severity: 'error',
          code: 'INVALID_ANTS',
          line: lineNum,
          message: `Line ${lineNum}: invalid number of ants "${trimmed}". Expected a positive integer >= 1.`,
        });
      } else {
        ants = Number(trimmed);
      }
      parsedAnts = true;
      continue;
    }

    const fields = trimmed.split(/\s+/);
    if (fields.length === 3 && !inTunnels) {
      const [name, xStr, yStr] = fields;
      if (name.startsWith('L') || name.startsWith('#')) {
        issues.push({
          severity: 'error',
          code: 'INVALID_ROOM_NAME',
          line: lineNum,
          room: name,
          message: `Line ${lineNum}: invalid room name "${name}" (room names cannot start with 'L' or '#').`,
        });
      }
      if (!isStrictInt(xStr) || !isStrictInt(yStr)) {
        issues.push({
          severity: 'error',
          code: 'INVALID_COORDS',
          line: lineNum,
          room: name,
          message: `Line ${lineNum}: invalid coordinates (${xStr}, ${yStr}) for room "${name}". Expected integers.`,
        });
        pendingDirective = '';
        continue;
      }
      const x = Number(xStr);
      const y = Number(yStr);

      if (roomMap.has(name)) {
        issues.push({
          severity: 'error',
          code: 'DUPLICATE_ROOM',
          line: lineNum,
          room: name,
          message: `Line ${lineNum}: duplicate room definition "${name}".`,
        });
        pendingDirective = '';
        continue;
      }

      const coordKey = `${x},${y}`;
      const existingAtCoord = usedCoords.get(coordKey);
      if (existingAtCoord !== undefined) {
        issues.push({
          severity: 'warning',
          code: 'DUPLICATE_COORDS',
          line: lineNum,
          room: name,
          message: `Line ${lineNum}: room "${name}" shares coordinates (${x}, ${y}) with "${existingAtCoord}". Layout will slightly separate overlapping nodes.`,
        });
      } else {
        usedCoords.set(coordKey, name);
      }

      const isStart = pendingDirective === 'start';
      const isEnd = pendingDirective === 'end';
      if (isStart) start = name;
      if (isEnd) end = name;
      pendingDirective = '';

      const room: ParsedRoom = {
        name,
        x,
        y,
        isStart,
        isEnd,
        line: lineNum,
      };
      rooms.push(room);
      roomMap.set(name, room);
      continue;
    }

    if (fields.length === 1 && trimmed.includes('-')) {
      if (pendingDirective !== '') {
        issues.push({
          severity: 'error',
          code: 'DANGLING_DIRECTIVE',
          line: lineNum,
          message: `Line ${lineNum}: ##${pendingDirective} must be followed by a room definition, got tunnel "${trimmed}".`,
        });
        pendingDirective = '';
      }
      inTunnels = true;
      const resolved = resolveTunnelEndpoints(trimmed, roomMap, lineNum);
      if ('issue' in resolved) {
        issues.push(resolved.issue);
        continue;
      }
      if (resolved.from === resolved.to) {
        issues.push({
          severity: 'error',
          code: 'SELF_LOOP',
          line: lineNum,
          room: resolved.from,
          message: `Line ${lineNum}: tunnel "${trimmed}" cannot connect room "${resolved.from}" to itself.`,
        });
        continue;
      }
      const id = canonicalTunnelId(resolved.from, resolved.to);
      if (seenTunnelIds.has(id)) {
        issues.push({
          severity: 'error',
          code: 'DUPLICATE_TUNNEL',
          line: lineNum,
          tunnelId: id,
          message: `Line ${lineNum}: duplicate tunnel between "${resolved.from}" and "${resolved.to}".`,
        });
        continue;
      }
      seenTunnelIds.add(id);
      const tunnel: ParsedTunnel = {
        id,
        from: resolved.from,
        to: resolved.to,
        line: lineNum,
      };
      tunnels.push(tunnel);
      continue;
    }

    if (inTunnels && fields.length === 3) {
      issues.push({
        severity: 'error',
        code: 'ROOM_AFTER_TUNNEL',
        line: lineNum,
        message: `Line ${lineNum}: room definition "${trimmed}" cannot appear after tunnels.`,
      });
      continue;
    }

    issues.push({
      severity: 'error',
      code: 'INVALID_LINE',
      line: lineNum,
      message: `Line ${lineNum}: unrecognized line format "${trimmed}".`,
    });
  }

  if (!parsedAnts) {
    issues.push({
      severity: 'error',
      code: 'MISSING_ANTS',
      message: 'Missing number of ants at the top of the file.',
    });
  }
  if (pendingDirective !== '') {
    issues.push({
      severity: 'error',
      code: 'DANGLING_DIRECTIVE',
      message: `##${pendingDirective} directive at end of input without a following room definition.`,
    });
  }
  if (start === '') {
    issues.push({
      severity: 'error',
      code: 'MISSING_START',
      message: 'Missing ##start room definition.',
    });
  }
  if (end === '') {
    issues.push({
      severity: 'error',
      code: 'MISSING_END',
      message: 'Missing ##end room definition.',
    });
  }
  if (start !== '' && start === end) {
    issues.push({
      severity: 'error',
      code: 'SAME_START_END',
      message: `Start and end cannot be the same room ("${start}").`,
    });
  }
  if (tunnels.length === 0 && rooms.length > 0) {
    issues.push({
      severity: 'error',
      code: 'MISSING_TUNNELS',
      message: 'No tunnels defined in the ant farm.',
    });
  }

  return {
    ants,
    rooms,
    roomMap,
    tunnels,
    start,
    end,
    turns,
    rawInputSection: inputLines.join('\n'),
    rawMovementSection: movementLines.join('\n'),
    hasMovements: turns.length > 0,
    issues,
  };
}
