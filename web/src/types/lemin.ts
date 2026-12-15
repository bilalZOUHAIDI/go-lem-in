export type RoomRole = 'start' | 'end' | 'intermediate' | 'dead-end';

export interface ParsedRoom {
  name: string;
  x: number;
  y: number;
  isStart: boolean;
  isEnd: boolean;
  line: number;
}

export interface ParsedTunnel {
  id: string;
  from: string;
  to: string;
  line: number;
}

export interface ParsedMove {
  antId: number;
  to: string;
  raw: string;
}

export interface ParsedTurn {
  number: number;
  line: number;
  raw: string;
  moves: ParsedMove[];
}

export type ValidationSeverity = 'error' | 'warning';

export interface ValidationIssue {
  severity: ValidationSeverity;
  code: string;
  message: string;
  line?: number;
  turn?: number;
  antId?: number;
  room?: string;
  tunnelId?: string;
}

export interface ParsedLemin {
  ants: number;
  rooms: ParsedRoom[];
  roomMap: Map<string, ParsedRoom>;
  tunnels: ParsedTunnel[];
  start: string;
  end: string;
  turns: ParsedTurn[];
  rawInputSection: string;
  rawMovementSection: string;
  hasMovements: boolean;
  issues: ValidationIssue[];
}

export interface GraphNode {
  id: string;
  x: number;
  y: number;
  layoutX: number;
  layoutY: number;
  isStart: boolean;
  isEnd: boolean;
  isDeadEnd: boolean;
  degree: number;
  neighbors: string[];
  role: RoomRole;
}

export interface GraphEdge {
  id: string;
  from: string;
  to: string;
  isDeadEndBranch: boolean;
}

export interface LemInGraph {
  nodes: GraphNode[];
  nodeMap: Map<string, GraphNode>;
  nodeIndex: Map<string, number>;
  edges: GraphEdge[];
  edgeMap: Map<string, GraphEdge>;
  adj: Map<string, string[]>;
  start: string;
  end: string;
  hasStartToEndPath: boolean;
  shortestDistance: number | null;
  shortestPath: string[];
}

export interface TurnMoveDetail {
  antId: number;
  from: string;
  to: string;
  tunnelId: string;
}

export interface WaitEvent {
  antId: number;
  room: string;
  turn: number;
}

export interface AntPathTrace {
  antId: number;
  rooms: string[];
  tunnelIds: string[];
  startTurn: number;
  arrivalTurn: number | null;
  hopCount: number;
}

export interface SimulationResult {
  totalTurns: number;
  ants: number;
  roomNames: string[];
  antPositionsByTurn: Int32Array[];
  roomOccupancyByTurn: Int32Array[];
  movesByTurn: TurnMoveDetail[][];
  deliveredByTurn: number[];
  antTraces: AntPathTrace[];
  waitEvents: WaitEvent[];
  usedRooms: Set<string>;
  usedTunnels: Set<string>;
}
