import type { GraphEdge, GraphNode, LemInGraph, ParsedLemin, RoomRole } from '../types/lemin';

/**
 * Computes which vertices lie on at least one simple path from `start` to `end`
 * using Tarjan's biconnected components (block-cut tree reachability).
 * Any non-start, non-end vertex outside those blocks is a dead-end branch or unreachable.
 */
function findViableSimplePathRooms(
  roomNames: string[],
  adj: Map<string, string[]>,
  start: string,
  end: string
): { viable: Set<string>; hasPath: boolean } {
  const viable = new Set<string>();
  if (!start || !end || !adj.has(start) || !adj.has(end)) {
    return { viable, hasPath: false };
  }

  // First check simple BFS connectivity from start to end
  const visited = new Set<string>([start]);
  const q: string[] = [start];
  let reachedEnd = false;
  for (let head = 0; head < q.length; head++) {
    const u = q[head];
    if (u === end) reachedEnd = true;
    for (const v of adj.get(u) ?? []) {
      if (!visited.has(v)) {
        visited.add(v);
        q.push(v);
      }
    }
  }
  if (!reachedEnd) {
    return { viable, hasPath: false };
  }

  // Extract biconnected components via iterative/recursive Tarjan on connected component of start
  const disc = new Map<string, number>();
  const low = new Map<string, number>();
  const edgeStack: Array<[string, string]> = [];
  const blocks: Array<Set<string>> = [];
  let timer = 0;

  function dfs(u: string, parent: string | null) {
    const d = ++timer;
    disc.set(u, d);
    low.set(u, d);
    for (const v of adj.get(u) ?? []) {
      if (v === parent) continue;
      if (!disc.has(v)) {
        edgeStack.push([u, v]);
        dfs(v, u);
        low.set(u, Math.min(low.get(u)!, low.get(v)!));
        if (low.get(v)! >= disc.get(u)!) {
          const block = new Set<string>();
          while (edgeStack.length > 0) {
            const [a, b] = edgeStack.pop()!;
            block.add(a);
            block.add(b);
            if ((a === u && b === v) || (a === v && b === u)) break;
          }
          blocks.push(block);
        }
      } else if (disc.get(v)! < disc.get(u)!) {
        edgeStack.push([u, v]);
        low.set(u, Math.min(low.get(u)!, disc.get(v)!));
      }
    }
  }

  // Note: for 500-room graphs recursion depth <= 500 is safe in JS, and use iterative fallback if huge
  if (roomNames.length <= 2000) {
    dfs(start, null);
  } else {
    // Fallback iterative degree-1 peeling for ultra-huge (>2000 rooms) graphs
    const deg = new Map<string, number>();
    const peelQ: string[] = [];
    for (const r of visited) {
      const d = (adj.get(r) ?? []).length;
      deg.set(r, d);
      if (r !== start && r !== end && d <= 1) peelQ.push(r);
    }
    const pruned = new Set<string>();
    for (let head = 0; head < peelQ.length; head++) {
      const u = peelQ[head];
      if (pruned.has(u)) continue;
      pruned.add(u);
      for (const v of adj.get(u) ?? []) {
        if (v !== start && v !== end && !pruned.has(v)) {
          const nd = (deg.get(v) ?? 0) - 1;
          deg.set(v, nd);
          if (nd <= 1) peelQ.push(v);
        }
      }
    }
    for (const r of visited) {
      if (!pruned.has(r)) viable.add(r);
    }
    return { viable, hasPath: true };
  }

  // Build bipartite vertex <-> block incidence to find blocks on the path between start and end
  const vertexToBlocks = new Map<string, number[]>();
  blocks.forEach((blk, idx) => {
    for (const v of blk) {
      const arr = vertexToBlocks.get(v);
      if (arr) arr.push(idx);
      else vertexToBlocks.set(v, [idx]);
    }
  });

  // Find unique path of blocks in the block-cut tree from start-incident block to end-incident block
  const startBlocks = vertexToBlocks.get(start) ?? [];
  const endBlocksSet = new Set(vertexToBlocks.get(end) ?? []);

  // BFS on block-cut tree starting from a virtual node for `start`
  const blockParent = new Map<number, { prevBlock: number; viaVertex: string } | null>();
  const blockQueue: number[] = [];
  for (const bIdx of startBlocks) {
    blockParent.set(bIdx, null);
    blockQueue.push(bIdx);
  }

  let targetBlock = -1;
  for (let head = 0; head < blockQueue.length; head++) {
    const bIdx = blockQueue[head];
    if (endBlocksSet.has(bIdx)) {
      targetBlock = bIdx;
      break;
    }
    for (const v of blocks[bIdx]) {
      for (const nextB of vertexToBlocks.get(v) ?? []) {
        if (!blockParent.has(nextB)) {
          blockParent.set(nextB, { prevBlock: bIdx, viaVertex: v });
          blockQueue.push(nextB);
        }
      }
    }
  }

  if (targetBlock !== -1) {
    let curr: number | undefined = targetBlock;
    while (curr !== undefined) {
      for (const v of blocks[curr]) {
        viable.add(v);
      }
      const p = blockParent.get(curr);
      curr = p ? p.prevBlock : undefined;
    }
  }

  return { viable, hasPath: true };
}

function findShortestPath(adj: Map<string, string[]>, start: string, end: string): string[] {
  if (!start || !end || !adj.has(start) || !adj.has(end)) return [];
  const prev = new Map<string, string | null>([[start, null]]);
  const queue: string[] = [start];
  for (let head = 0; head < queue.length; head++) {
    const u = queue[head];
    if (u === end) {
      const path: string[] = [];
      let cur: string | null = end;
      while (cur !== null) {
        path.push(cur);
        cur = prev.get(cur) ?? null;
      }
      path.reverse();
      return path;
    }
    for (const v of adj.get(u) ?? []) {
      if (!prev.has(v)) {
        prev.set(v, u);
        queue.push(v);
      }
    }
  }
  return [];
}

function computeInitialPositions(
  parsed: ParsedLemin,
  adj: Map<string, string[]>
): Map<string, { layoutX: number; layoutY: number }> {
  const posMap = new Map<string, { layoutX: number; layoutY: number }>();
  if (parsed.rooms.length === 0) return posMap;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const r of parsed.rooms) {
    if (r.x < minX) minX = r.x;
    if (r.x > maxX) maxX = r.x;
    if (r.y < minY) minY = r.y;
    if (r.y > maxY) maxY = r.y;
  }

  const spanX = maxX - minX;
  const spanY = maxY - minY;

  // If every room sits on the exact same coordinate, fall back to clean layered BFS positions
  if (spanX === 0 && spanY === 0) {
    const layers = new Map<string, number>();
    const start = parsed.start || parsed.rooms[0].name;
    layers.set(start, 0);
    const q = [start];
    for (let head = 0; head < q.length; head++) {
      const u = q[head];
      const d = layers.get(u)!;
      for (const v of adj.get(u) ?? []) {
        if (!layers.has(v)) {
          layers.set(v, d + 1);
          q.push(v);
        }
      }
    }
    let maxLayer = 0;
    for (const r of parsed.rooms) {
      if (!layers.has(r.name)) layers.set(r.name, maxLayer + 1);
      maxLayer = Math.max(maxLayer, layers.get(r.name)!);
    }
    const byLayer = new Map<number, string[]>();
    for (const r of parsed.rooms) {
      const l = layers.get(r.name)!;
      const arr = byLayer.get(l);
      if (arr) arr.push(r.name);
      else byLayer.set(l, [r.name]);
    }
    for (const [layer, names] of byLayer) {
      const x = layer * 140;
      names.forEach((name, idx) => {
        const y = (idx - (names.length - 1) / 2) * 95;
        posMap.set(name, { layoutX: x, layoutY: y });
      });
    }
    return posMap;
  }

  // Scale input coordinates proportionally into world space while preserving relative geometry
  const roomCount = parsed.rooms.length;
  const targetWidth = Math.max(760, Math.min(2600, Math.sqrt(roomCount) * 230));
  const targetHeight = Math.max(460, Math.min(1800, Math.sqrt(roomCount) * 165));

  // Preserve uniform scale if aspect ratio isn't extreme; otherwise cap extreme 1D stretching
  let scaleX = spanX > 0 ? targetWidth / spanX : 1;
  let scaleY = spanY > 0 ? targetHeight / spanY : 1;

  if (spanX > 0 && spanY > 0) {
    const uniform = Math.min(scaleX, scaleY);
    const ratio = Math.max(scaleX / scaleY, scaleY / scaleX);
    if (ratio <= 3.5) {
      scaleX = uniform;
      scaleY = uniform;
    } else {
      // Gently limit extreme aspect compression while preserving relative direction
      scaleX = spanX > spanY ? uniform : Math.min(scaleX, uniform * 3.5);
      scaleY = spanY > spanX ? uniform : Math.min(scaleY, uniform * 3.5);
    }
  } else if (spanX === 0) {
    scaleX = 1;
  } else if (spanY === 0) {
    scaleY = 1;
  }

  // Check nearest neighbor pixel distance so tight integer grids don't overlap visually
  const coordsSeen = new Map<string, number>();
  for (const r of parsed.rooms) {
    const key = `${r.x},${r.y}`;
    const dupIdx = coordsSeen.get(key) ?? 0;
    coordsSeen.set(key, dupIdx + 1);

    let lx = (r.x - minX) * scaleX;
    let ly = (r.y - minY) * scaleY;

    if (dupIdx > 0) {
      const angle = (dupIdx * 2.39996) % (Math.PI * 2);
      const radius = 34 + dupIdx * 10;
      lx += Math.cos(angle) * radius;
      ly += Math.sin(angle) * radius;
    }

    posMap.set(r.name, { layoutX: lx, layoutY: ly });
  }

  return posMap;
}

export function buildGraph(parsed: ParsedLemin): LemInGraph {
  const adj = new Map<string, string[]>();
  for (const r of parsed.rooms) {
    adj.set(r.name, []);
  }
  for (const t of parsed.tunnels) {
    adj.get(t.from)?.push(t.to);
    adj.get(t.to)?.push(t.from);
  }

  const roomNames = parsed.rooms.map((r) => r.name);
  const { viable, hasPath } = findViableSimplePathRooms(
    roomNames,
    adj,
    parsed.start,
    parsed.end
  );
  const shortestPath = hasPath ? findShortestPath(adj, parsed.start, parsed.end) : [];
  const positions = computeInitialPositions(parsed, adj);

  const nodes: GraphNode[] = [];
  const nodeMap = new Map<string, GraphNode>();
  const nodeIndex = new Map<string, number>();

  parsed.rooms.forEach((r, idx) => {
    const neighbors = adj.get(r.name) ?? [];
    const degree = neighbors.length;
    const isDeadEnd = !r.isStart && !r.isEnd && (degree <= 1 || !viable.has(r.name));
    let role: RoomRole = 'intermediate';
    if (r.isStart) role = 'start';
    else if (r.isEnd) role = 'end';
    else if (isDeadEnd) role = 'dead-end';

    const pos = positions.get(r.name) ?? { layoutX: r.x * 60, layoutY: r.y * 60 };
    const node: GraphNode = {
      id: r.name,
      x: r.x,
      y: r.y,
      layoutX: pos.layoutX,
      layoutY: pos.layoutY,
      isStart: r.isStart,
      isEnd: r.isEnd,
      isDeadEnd,
      degree,
      neighbors,
      role,
    };
    nodes.push(node);
    nodeMap.set(r.name, node);
    nodeIndex.set(r.name, idx);
  });

  const edges: GraphEdge[] = [];
  const edgeMap = new Map<string, GraphEdge>();
  for (const t of parsed.tunnels) {
    const fromNode = nodeMap.get(t.from);
    const toNode = nodeMap.get(t.to);
    const isDeadEndBranch = Boolean(fromNode?.isDeadEnd || toNode?.isDeadEnd);
    const edge: GraphEdge = {
      id: t.id,
      from: t.from,
      to: t.to,
      isDeadEndBranch,
    };
    edges.push(edge);
    edgeMap.set(t.id, edge);
  }

  return {
    nodes,
    nodeMap,
    nodeIndex,
    edges,
    edgeMap,
    adj,
    start: parsed.start,
    end: parsed.end,
    hasStartToEndPath: hasPath,
    shortestDistance: shortestPath.length > 0 ? shortestPath.length - 1 : null,
    shortestPath,
  };
}
