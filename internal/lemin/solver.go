package lemin

import (
	"fmt"
	"math"
	"sort"
	"strings"
)

type flowEdge struct {
	to   int
	rev  int
	cap  int
	cost int
	orig bool // true for forward tunnel edge u_out -> v_in
	uIdx int
	vIdx int
}

// Solve finds a disjoint-path schedule for farm and returns validated movement turns.
func Solve(farm *Farm) ([]Turn, error) {
	if farm == nil {
		return nil, fmt.Errorf("nil farm")
	}
	if farm.Ants <= 0 {
		return nil, fmt.Errorf("invalid ant count %d", farm.Ants)
	}
	n := len(farm.RoomOrder)
	roomIdx := make(map[string]int, n)
	for i, name := range farm.RoomOrder {
		roomIdx[name] = i
	}
	startIdx, okS := roomIdx[farm.Start]
	endIdx, okE := roomIdx[farm.End]
	if !okS || !okE {
		return nil, fmt.Errorf("missing start or end room")
	}

	totalNodes := 2 * n
	adj := make([][]flowEdge, totalNodes)
	addEdge := func(from, to, cap, cost int, orig bool, uIdx, vIdx int) {
		fwd := flowEdge{to: to, rev: len(adj[to]), cap: cap, cost: cost, orig: orig, uIdx: uIdx, vIdx: vIdx}
		bwd := flowEdge{to: from, rev: len(adj[from]), cap: 0, cost: -cost, orig: false, uIdx: vIdx, vIdx: uIdx}
		adj[from] = append(adj[from], fwd)
		adj[to] = append(adj[to], bwd)
	}

	inNode := func(i int) int { return 2 * i }
	outNode := func(i int) int { return 2*i + 1 }

	for i := 0; i < n; i++ {
		if i == startIdx || i == endIdx {
			continue
		}
		addEdge(inNode(i), outNode(i), 1, 0, false, i, i)
	}

	for _, t := range farm.Tunnels {
		u := roomIdx[t.From]
		v := roomIdx[t.To]
		if u != endIdx && v != startIdx {
			addEdge(outNode(u), inNode(v), 1, 1, true, u, v)
		}
		if v != endIdx && u != startIdx {
			addEdge(outNode(v), inNode(u), 1, 1, true, v, u)
		}
	}

	source := outNode(startIdx)
	sink := inNode(endIdx)

	bestTurns := math.MaxInt
	var bestPaths [][]string
	var bestCounts []int

	// Incrementally augment min-cost flow and keep the path set minimizing total turns.
	maxAugment := farm.Ants
	if degStart := len(farm.Adj[farm.Start]); degStart < maxAugment {
		maxAugment = degStart
	}
	if degEnd := len(farm.Adj[farm.End]); degEnd < maxAugment {
		maxAugment = degEnd
	}

	for step := 0; step < maxAugment; step++ {
		dist := make([]int, totalNodes)
		parentNode := make([]int, totalNodes)
		parentEdge := make([]int, totalNodes)
		inQueue := make([]bool, totalNodes)
		for i := range dist {
			dist[i] = math.MaxInt
			parentNode[i] = -1
		}

		dist[source] = 0
		queue := []int{source}
		inQueue[source] = true
		for head := 0; head < len(queue); head++ {
			u := queue[head]
			inQueue[u] = false
			for ei, e := range adj[u] {
				if e.cap > 0 && dist[u]+e.cost < dist[e.to] {
					dist[e.to] = dist[u] + e.cost
					parentNode[e.to] = u
					parentEdge[e.to] = ei
					if !inQueue[e.to] {
						queue = append(queue, e.to)
						inQueue[e.to] = true
					}
				}
			}
		}

		if dist[sink] == math.MaxInt {
			break
		}

		// Augment 1 unit along shortest path
		for v := sink; v != source; v = parentNode[v] {
			u := parentNode[v]
			ei := parentEdge[v]
			adj[u][ei].cap--
			rev := adj[u][ei].rev
			adj[v][rev].cap++
		}

		paths := extractDisjointPaths(adj, farm.RoomOrder, startIdx, endIdx)
		if len(paths) == 0 {
			continue
		}
		turnsNeeded, counts := computeSchedule(paths, farm.Ants)
		if turnsNeeded < bestTurns {
			bestTurns = turnsNeeded
			bestPaths = paths
			bestCounts = counts
		} else {
			break
		}
	}

	if len(bestPaths) == 0 {
		return nil, fmt.Errorf("no path found between %q and %q", farm.Start, farm.End)
	}

	return buildTurns(bestPaths, bestCounts, bestTurns), nil
}

func extractDisjointPaths(adj [][]flowEdge, roomOrder []string, startIdx, endIdx int) [][]string {
	n := len(roomOrder)
	outNode := func(i int) int { return 2*i + 1 }

	nextMap := make([][]int, n)
	for u := 0; u < n; u++ {
		for _, e := range adj[outNode(u)] {
			if e.orig && e.cap == 0 {
				nextMap[u] = append(nextMap[u], e.vIdx)
			}
		}
	}

	var paths [][]string
	for _, first := range nextMap[startIdx] {
		path := []string{roomOrder[startIdx], roomOrder[first]}
		curr := first
		guard := 0
		for curr != endIdx && guard <= n {
			guard++
			if len(nextMap[curr]) == 0 {
				break
			}
			curr = nextMap[curr][0]
			path = append(path, roomOrder[curr])
		}
		if curr == endIdx {
			paths = append(paths, path)
		}
	}

	sort.Slice(paths, func(i, j int) bool {
		if len(paths[i]) != len(paths[j]) {
			return len(paths[i]) < len(paths[j])
		}
		return strings.Join(paths[i], ",") < strings.Join(paths[j], ",")
	})
	return paths
}

func computeSchedule(paths [][]string, ants int) (int, []int) {
	k := len(paths)
	counts := make([]int, k)
	for a := 0; a < ants; a++ {
		bestI := 0
		bestCost := (len(paths[0]) - 1) + counts[0]
		for i := 1; i < k; i++ {
			cost := (len(paths[i]) - 1) + counts[i]
			if cost < bestCost {
				bestCost = cost
				bestI = i
			}
		}
		counts[bestI]++
	}
	maxTurns := 0
	for i, p := range paths {
		if counts[i] == 0 {
			continue
		}
		t := (len(p) - 1) + counts[i] - 1
		if t > maxTurns {
			maxTurns = t
		}
	}
	return maxTurns, counts
}

func buildTurns(paths [][]string, counts []int, totalTurns int) []Turn {
	type antAssignment struct {
		antID    int
		pathIdx  int
		dispatch int // 0-based turn offset
	}
	assignments := make([]antAssignment, 0)
	nextAntID := 1
	// Assign ants wave-by-wave across paths so ant IDs increment cleanly by dispatch turn
	maxWave := 0
	for _, c := range counts {
		if c > maxWave {
			maxWave = c
		}
	}
	for wave := 0; wave < maxWave; wave++ {
		for pi, c := range counts {
			if wave < c {
				assignments = append(assignments, antAssignment{
					antID:    nextAntID,
					pathIdx:  pi,
					dispatch: wave,
				})
				nextAntID++
			}
		}
	}

	turns := make([]Turn, totalTurns)
	for t := 1; t <= totalTurns; t++ {
		var moves []Move
		for _, a := range assignments {
			step := t - a.dispatch
			p := paths[a.pathIdx]
			if step >= 1 && step < len(p) {
				moves = append(moves, Move{
					AntID: a.antID,
					To:    p[step],
				})
			}
		}
		turns[t-1] = Turn{
			Number: t,
			Moves:  moves,
		}
	}
	return turns
}

// FormatSolution formats input lines followed by blank line and solved turns.
func FormatSolution(farm *Farm, turns []Turn) string {
	var b strings.Builder
	for _, line := range farm.InputLines {
		b.WriteString(line)
		b.WriteByte('\n')
	}
	b.WriteByte('\n')
	for _, turn := range turns {
		for i, m := range turn.Moves {
			if i > 0 {
				b.WriteByte(' ')
			}
			fmt.Fprintf(&b, "L%d-%s", m.AntID, m.To)
		}
		b.WriteByte('\n')
	}
	return b.String()
}
