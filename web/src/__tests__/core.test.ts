import { describe, expect, it } from 'vitest';
import { buildGraph } from '../graph/buildGraph';
import { parseLemin } from '../parser/parseLemin';
import { simulateTurns } from '../simulation/simulateTurns';
import { computeStatistics, getLiveTurnSnapshot } from '../statistics/computeStatistics';
import { decodeBufferToText } from '../utils/readLeminFile';
import { validateSolution } from '../validation/validateSolution';

const SAMPLE_PIPELINE = `# sample pipeline
3
##start
start 0 0
roomA 2 0
roomB 4 0
roomC 6 0
dead 2 4
##end
end 8 0
start-roomA
roomA-roomB
roomB-roomC
roomC-end
roomA-dead

L1-roomA
L2-roomA L1-roomB
L3-roomA L2-roomB L1-roomC
L3-roomB L2-roomC L1-end
L3-roomC L2-end
L3-end
`;

describe('lem-in core pipeline', () => {
  it('parses input, separates movements, detects dead ends, validates, and simulates pipelining', () => {
    const parsed = parseLemin(SAMPLE_PIPELINE);
    expect(parsed.ants).toBe(3);
    expect(parsed.rooms).toHaveLength(6);
    expect(parsed.tunnels).toHaveLength(5);
    expect(parsed.turns).toHaveLength(6);
    expect(parsed.issues).toHaveLength(0);
    expect(parsed.rawInputSection).toContain('roomC-end');
    expect(parsed.rawMovementSection).toContain('L3-end');

    const graph = buildGraph(parsed);
    expect(graph.hasStartToEndPath).toBe(true);
    expect(graph.shortestDistance).toBe(4);
    expect(graph.nodeMap.get('dead')?.isDeadEnd).toBe(true);
    expect(graph.nodeMap.get('roomA')?.isDeadEnd).toBe(false);

    const validation = validateSolution(parsed, graph);
    expect(validation.isValid).toBe(true);
    expect(validation.canPlay).toBe(true);
    expect(validation.errors).toHaveLength(0);

    const sim = simulateTurns(parsed, graph);
    expect(sim.totalTurns).toBe(6);
    expect(sim.deliveredByTurn).toEqual([0, 0, 0, 0, 1, 2, 3]);

    const startIdx = graph.nodeIndex.get('start')!;
    const roomAIdx = graph.nodeIndex.get('roomA')!;
    const endIdx = graph.nodeIndex.get('end')!;
    expect(sim.roomOccupancyByTurn[0][startIdx]).toBe(3);
    expect(sim.roomOccupancyByTurn[1][roomAIdx]).toBe(1);
    expect(sim.roomOccupancyByTurn[6][endIdx]).toBe(3);

    const stats = computeStatistics(parsed, graph, sim);
    expect(stats.totalAnts).toBe(3);
    expect(stats.totalRooms).toBe(6);
    expect(stats.totalTunnels).toBe(5);
    expect(stats.totalTurns).toBe(6);
    expect(stats.pathsUsedCount).toBe(1);
    expect(stats.deadEndRoomsCount).toBe(1);
    expect(stats.analysis.pathsUsed[0].rooms).toEqual(['start', 'roomA', 'roomB', 'roomC', 'end']);
    expect(getLiveTurnSnapshot(sim, 4)).toEqual({
      currentTurn: 4,
      antsDelivered: 1,
      antsRemaining: 2,
      movesThisTurn: 3,
    });
  });

  it('detects dangling cycle behind a bridge as dead-end rooms', () => {
    const withDeadLoop = `2
##start
s 0 0
a 2 0
b 4 0
c 2 3
d 1 5
e 3 5
##end
e_end 6 0
s-a
a-b
b-e_end
a-c
c-d
d-e
e-c

L1-a
L2-a L1-b
L2-b L1-e_end
L2-e_end
`;
    const parsed = parseLemin(withDeadLoop);
    const graph = buildGraph(parsed);
    expect(graph.nodeMap.get('c')?.isDeadEnd).toBe(true);
    expect(graph.nodeMap.get('d')?.isDeadEnd).toBe(true);
    expect(graph.nodeMap.get('e')?.isDeadEnd).toBe(true);
    expect(graph.nodeMap.get('a')?.isDeadEnd).toBe(false);
    expect(graph.nodeMap.get('b')?.isDeadEnd).toBe(false);
  });

  it('handles CRLF line endings and map-only input without inventing solutions', () => {
    const mapOnly = '5\r\n##start\r\ns 0 0\r\n##end\r\ne 10 10\r\ns-e\r\n';
    const parsed = parseLemin(mapOnly);
    expect(parsed.ants).toBe(5);
    expect(parsed.hasMovements).toBe(false);
    expect(parsed.turns).toHaveLength(0);
    const graph = buildGraph(parsed);
    const validation = validateSolution(parsed, graph);
    expect(validation.isValid).toBe(true);
    expect(validation.canPlay).toBe(false);
  });

  it('reports clear validation errors for rule violations', () => {
    const cases: Array<{ name: string; input: string; expectedCode: string }> = [
      {
        name: 'invalid ant count',
        input: '0\n##start\ns 0 0\n##end\ne 1 0\ns-e\n',
        expectedCode: 'INVALID_ANTS',
      },
      {
        name: 'invalid room coordinates',
        input: '2\n##start\ns 0 abc\n##end\ne 1 0\ns-e\n',
        expectedCode: 'INVALID_COORDS',
      },
      {
        name: 'duplicate tunnel',
        input: '2\n##start\ns 0 0\n##end\ne 1 0\ns-e\ne-s\n',
        expectedCode: 'DUPLICATE_TUNNEL',
      },
      {
        name: 'invalid movement syntax',
        input: '2\n##start\ns 0 0\n##end\ne 1 0\ns-e\n\nX1-e\n',
        expectedCode: 'INVALID_MOVE_SYNTAX',
      },
      {
        name: 'unknown ant id',
        input: '2\n##start\ns 0 0\n##end\ne 1 0\ns-e\n\nL5-e\n',
        expectedCode: 'UNKNOWN_ANT',
      },
      {
        name: 'duplicate ant move in same turn',
        input: '1\n##start\ns 0 0\na 1 0\n##end\ne 2 0\ns-a\na-e\n\nL1-a L1-e\n',
        expectedCode: 'DUPLICATE_ANT_MOVE',
      },
      {
        name: 'same turn collision in intermediate room',
        input: '2\n##start\ns 0 0\na 1 0\nb 1 1\nm 2 0\n##end\ne 3 0\ns-a\ns-b\na-m\nb-m\nm-e\n\nL1-a L2-b\nL1-m L2-m\n',
        expectedCode: 'SAME_TURN_ROOM_COLLISION',
      },
      {
        name: 'entering occupied room that did not vacate',
        input: '2\n##start\ns 0 0\na 1 0\nb 1 1\nm 2 0\n##end\ne 3 0\ns-a\ns-b\na-m\nb-m\nm-e\n\nL1-a L2-b\nL1-m\nL2-m\n',
        expectedCode: 'OCCUPIED_ROOM',
      },
      {
        name: 'tunnel conflict on direct edge',
        input: '2\n##start\ns 0 0\n##end\ne 1 0\ns-e\n\nL1-e L2-e\n',
        expectedCode: 'TUNNEL_CONFLICT',
      },
      {
        name: 'invalid tunnel jump from unoccupied room',
        input: '1\n##start\ns 0 0\na 1 0\n##end\ne 2 0\ns-a\na-e\n\nL1-e\n',
        expectedCode: 'INVALID_TUNNEL',
      },
    ];

    for (const tc of cases) {
      const parsed = parseLemin(tc.input);
      const graph = buildGraph(parsed);
      const validation = validateSolution(parsed, graph);
      const codes = validation.errors.map((e) => e.code);
      expect(codes, tc.name).toContain(tc.expectedCode);
    }
  });

  it('handles 500 ants and 220 rooms quickly without blowing limits', () => {
    const lines: string[] = ['500', '##start', 'start 0 50', '##end', 'end 220 50'];
    for (let lane = 0; lane < 5; lane++) {
      for (let step = 1; step <= 40; step++) {
        lines.push(`r${lane}_${step} ${step * 5} ${lane * 25}`);
      }
    }
    for (let d = 0; d < 20; d++) {
      lines.push(`dead_${d} ${20 + d * 8} 150`);
    }
    for (let lane = 0; lane < 5; lane++) {
      lines.push(`start-r${lane}_1`);
      for (let step = 1; step < 40; step++) {
        lines.push(`r${lane}_${step}-r${lane}_${step + 1}`);
      }
      lines.push(`r${lane}_40-end`);
    }
    for (let d = 0; d < 20; d++) {
      lines.push(`r${d % 5}_${2 + d}-dead_${d}`);
    }
    lines.push('');

    // Generate valid 5-lane pipelined movements for 500 ants (100 ants per lane, 41 hops)
    const totalTurns = 41 + 100 - 1;
    for (let t = 1; t <= totalTurns; t++) {
      const moves: string[] = [];
      for (let wave = 0; wave < 100; wave++) {
        const step = t - wave;
        if (step >= 1 && step <= 41) {
          for (let lane = 0; lane < 5; lane++) {
            const antId = wave * 5 + lane + 1;
            const dest = step === 41 ? 'end' : `r${lane}_${step}`;
            moves.push(`L${antId}-${dest}`);
          }
        }
      }
      lines.push(moves.join(' '));
    }

    const startTime = performance.now();
    const parsed = parseLemin(lines.join('\n'));
    const graph = buildGraph(parsed);
    const validation = validateSolution(parsed, graph);
    const sim = simulateTurns(parsed, graph);
    const stats = computeStatistics(parsed, graph, sim);
    const elapsedMs = performance.now() - startTime;

    expect(validation.isValid).toBe(true);
    expect(validation.warnings).toHaveLength(0);
    expect(stats.totalAnts).toBe(500);
    expect(stats.totalRooms).toBe(222);
    expect(stats.pathsUsedCount).toBe(5);
    expect(stats.analysis.arePathsVertexDisjoint).toBe(true);
    expect(elapsedMs).toBeLessThan(1000);
  });

  it('handles UTF-8 BOM, negative coordinates, hyphenated room names, move-after-end, and incomplete delivery warnings', () => {
    const bomHyphen =
      '\uFEFF2\n##start\nstart-0 -5 -10\nmid-room 0 0\n##end\nend-room 5 10\nstart-0-mid-room\nmid-room-end-room\n\nL1-mid-room\nL1-end-room L2-mid-room\n';
    const parsed = parseLemin(bomHyphen);
    expect(parsed.issues).toHaveLength(0);
    const graph = buildGraph(parsed);
    const validation = validateSolution(parsed, graph);
    expect(validation.errors).toHaveLength(0);
    expect(validation.warnings.map((w) => w.code)).toContain('INCOMPLETE_SOLUTION');

    const moveAfterEnd = `1
##start
s 0 0
##end
e 5 0
s-e

L1-e
L1-s
`;
    const p2 = parseLemin(moveAfterEnd);
    const g2 = buildGraph(p2);
    const v2 = validateSolution(p2, g2);
    expect(v2.errors.map((e) => e.code)).toContain('MOVE_AFTER_END');
  });

  it('allows blank lines around sections and decodes UTF-16LE PowerShell output files', () => {
    const spacedText = `
2

##start
s 0 0
a 2 0
##end
e 4 0

s-a
a-e


L1-a

L1-e L2-a

L2-e
`;
    const parsedSpaced = parseLemin(spacedText);
    const graphSpaced = buildGraph(parsedSpaced);
    const valSpaced = validateSolution(parsedSpaced, graphSpaced);
    expect(valSpaced.errors).toHaveLength(0);
    expect(valSpaced.canPlay).toBe(true);
    expect(parsedSpaced.turns).toHaveLength(3);

    // Encode SAMPLE_PIPELINE as UTF-16LE with BOM (0xFF 0xFE), like Windows PowerShell `>`
    const bytes = new Uint8Array(2 + SAMPLE_PIPELINE.length * 2);
    bytes[0] = 0xff;
    bytes[1] = 0xfe;
    for (let i = 0; i < SAMPLE_PIPELINE.length; i++) {
      const code = SAMPLE_PIPELINE.charCodeAt(i);
      bytes[2 + i * 2] = code & 0xff;
      bytes[2 + i * 2 + 1] = code >> 8;
    }
    const decoded = decodeBufferToText(bytes.buffer);
    const parsedUtf16 = parseLemin(decoded);
    const graphUtf16 = buildGraph(parsedUtf16);
    const valUtf16 = validateSolution(parsedUtf16, graphUtf16);
    expect(valUtf16.errors).toHaveLength(0);
    expect(valUtf16.canPlay).toBe(true);
    expect(parsedUtf16.turns).toHaveLength(6);
  });

  it('parses numeric room names including "0" with negative y coordinates as map-only', () => {
    const numericMap = `30
##start
0 0 0
1 2 0
7 2 -2
25 18 0
##end
26 20 0
0-1
1-25
0-7
7-25
25-26`;
    const parsed = parseLemin(numericMap);
    const graph = buildGraph(parsed);
    const val = validateSolution(parsed, graph);
    expect(parsed.start).toBe('0');
    expect(parsed.end).toBe('26');
    expect(parsed.hasMovements).toBe(false);
    expect(val.errors).toHaveLength(0);
    expect(val.canPlay).toBe(false);
    expect(graph.hasStartToEndPath).toBe(true);
  });
});
