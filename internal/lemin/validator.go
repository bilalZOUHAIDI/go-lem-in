package lemin

import "fmt"

// Validate checks graph connectivity and validates all movement turns against lem-in rules.
func Validate(farm *Farm) []ValidationError {
	if farm == nil {
		return []ValidationError{{Code: "NIL_FARM", Message: "no farm data"}}
	}
	var errs []ValidationError

	// Check reachability from start to end
	if !hasPath(farm) {
		errs = append(errs, ValidationError{
			Code:    "NO_PATH",
			Message: fmt.Sprintf("no path exists between start room %q and end room %q", farm.Start, farm.End),
		})
	}

	if len(farm.Turns) == 0 {
		return errs
	}

	// Build fast edge lookup
	hasEdge := make(map[string]map[string]bool, len(farm.Rooms))
	for u, neighbors := range farm.Adj {
		m := make(map[string]bool, len(neighbors))
		for _, v := range neighbors {
			m[v] = true
		}
		hasEdge[u] = m
	}

	// Track each ant's current room (1..farm.Ants)
	antRoom := make([]string, farm.Ants+1)
	for i := 1; i <= farm.Ants; i++ {
		antRoom[i] = farm.Start
	}

	// Track which ant currently occupies each intermediate room (0 = empty)
	roomOccupant := make(map[string]int, len(farm.Rooms))

	for _, turn := range farm.Turns {
		movedAnt := make(map[int]bool, len(turn.Moves))
		usedTunnel := make(map[string]int, len(turn.Moves))
		enteringDest := make(map[string]int, len(turn.Moves))
		leavingRoom := make(map[string]bool, len(turn.Moves))
		nextRooms := make(map[int]string, len(turn.Moves))

		for _, m := range turn.Moves {
			if m.AntID < 1 || m.AntID > farm.Ants {
				errs = append(errs, ValidationError{
					Code:    "UNKNOWN_ANT",
					Line:    turn.Line,
					Turn:    turn.Number,
					AntID:   m.AntID,
					Message: fmt.Sprintf("unknown ant L%d (valid range: L1..L%d)", m.AntID, farm.Ants),
				})
				continue
			}
			if movedAnt[m.AntID] {
				errs = append(errs, ValidationError{
					Code:    "DUPLICATE_ANT_MOVE",
					Line:    turn.Line,
					Turn:    turn.Number,
					AntID:   m.AntID,
					Message: fmt.Sprintf("ant L%d moves more than once in turn %d", m.AntID, turn.Number),
				})
				continue
			}
			movedAnt[m.AntID] = true

			if _, ok := farm.Rooms[m.To]; !ok {
				errs = append(errs, ValidationError{
					Code:    "UNKNOWN_DEST_ROOM",
					Line:    turn.Line,
					Turn:    turn.Number,
					AntID:   m.AntID,
					Room:    m.To,
					Message: fmt.Sprintf("ant L%d references unknown room %q", m.AntID, m.To),
				})
				continue
			}

			curr := antRoom[m.AntID]
			if curr == farm.End {
				errs = append(errs, ValidationError{
					Code:    "MOVE_AFTER_END",
					Line:    turn.Line,
					Turn:    turn.Number,
					AntID:   m.AntID,
					Room:    curr,
					Message: fmt.Sprintf("ant L%d already reached end room %q and cannot move to %q", m.AntID, farm.End, m.To),
				})
				continue
			}

			if !hasEdge[curr][m.To] {
				errs = append(errs, ValidationError{
					Code:    "INVALID_TUNNEL",
					Line:    turn.Line,
					Turn:    turn.Number,
					AntID:   m.AntID,
					Room:    m.To,
					Message: fmt.Sprintf("ant L%d is at %q, which has no tunnel to %q", m.AntID, curr, m.To),
				})
				continue
			}

			tKey := edgeKey(curr, m.To)
			if prevAnt, used := usedTunnel[tKey]; used {
				errs = append(errs, ValidationError{
					Code:    "TUNNEL_CONFLICT",
					Line:    turn.Line,
					Turn:    turn.Number,
					AntID:   m.AntID,
					Message: fmt.Sprintf("tunnel %s-%s used twice in turn %d (by L%d and L%d)", curr, m.To, turn.Number, prevAnt, m.AntID),
				})
				continue
			}
			usedTunnel[tKey] = m.AntID

			if m.To != farm.End && m.To != farm.Start {
				if prevAnt, entered := enteringDest[m.To]; entered {
					errs = append(errs, ValidationError{
						Code:    "SAME_TURN_ROOM_COLLISION",
						Line:    turn.Line,
						Turn:    turn.Number,
						AntID:   m.AntID,
						Room:    m.To,
						Message: fmt.Sprintf("intermediate room %q entered by multiple ants (L%d and L%d) in turn %d", m.To, prevAnt, m.AntID, turn.Number),
					})
					continue
				}
				enteringDest[m.To] = m.AntID
			}

			if curr != farm.Start && curr != farm.End {
				leavingRoom[curr] = true
			}
			nextRooms[m.AntID] = m.To
		}

		// Verify destination intermediate rooms are not occupied by an ant that stays put this turn
		for roomName, enteringAnt := range enteringDest {
			if occ := roomOccupant[roomName]; occ != 0 && !leavingRoom[roomName] {
				errs = append(errs, ValidationError{
					Code:    "OCCUPIED_ROOM",
					Line:    turn.Line,
					Turn:    turn.Number,
					AntID:   enteringAnt,
					Room:    roomName,
					Message: fmt.Sprintf("ant L%d cannot enter occupied intermediate room %q (still held by L%d)", enteringAnt, roomName, occ),
				})
			}
		}

		// Apply turn transitions
		for antID, nextRoom := range nextRooms {
			prevRoom := antRoom[antID]
			if prevRoom != farm.Start && prevRoom != farm.End && roomOccupant[prevRoom] == antID {
				delete(roomOccupant, prevRoom)
			}
			antRoom[antID] = nextRoom
		}
		for antID, nextRoom := range nextRooms {
			if nextRoom != farm.Start && nextRoom != farm.End {
				roomOccupant[nextRoom] = antID
			}
		}
	}

	delivered := 0
	for i := 1; i <= farm.Ants; i++ {
		if antRoom[i] == farm.End {
			delivered++
		}
	}
	if delivered < farm.Ants {
		errs = append(errs, ValidationError{
			Code:    "INCOMPLETE_SOLUTION",
			Message: fmt.Sprintf("only %d of %d ants reached end room %q", delivered, farm.Ants, farm.End),
		})
	}

	return errs
}

func edgeKey(a, b string) string {
	if a < b {
		return a + "\x00" + b
	}
	return b + "\x00" + a
}

func hasPath(farm *Farm) bool {
	if farm.Start == "" || farm.End == "" {
		return false
	}
	visited := make(map[string]bool, len(farm.Rooms))
	queue := []string{farm.Start}
	visited[farm.Start] = true
	for len(queue) > 0 {
		curr := queue[0]
		queue = queue[1:]
		if curr == farm.End {
			return true
		}
		for _, nxt := range farm.Adj[curr] {
			if !visited[nxt] {
				visited[nxt] = true
				queue = append(queue, nxt)
			}
		}
	}
	return false
}
