package lemin

import (
	"fmt"
	"strconv"
	"strings"
)

// Parse parses a standard lem-in input text, optionally followed by L<ant>-<room> movement turns.
func Parse(raw string) (*Farm, error) {
	cleaned := strings.TrimPrefix(raw, "\uFEFF")
	normalized := strings.ReplaceAll(cleaned, "\r\n", "\n")
	normalized = strings.ReplaceAll(normalized, "\r", "\n")
	lines := strings.Split(normalized, "\n")

	// Trim only trailing empty lines from EOF.
	for len(lines) > 0 && strings.TrimSpace(lines[len(lines)-1]) == "" {
		lines = lines[:len(lines)-1]
	}
	if len(lines) == 0 {
		return nil, ValidationError{Code: "EMPTY_INPUT", Message: "input is empty"}
	}

	farm := &Farm{
		Rooms:      make(map[string]*Room),
		Adj:        make(map[string][]string),
		InputLines: make([]string, 0, len(lines)),
	}

	type coord struct{ x, y int }
	usedCoords := make(map[coord]string)

	pendingDirective := "" // "start" | "end" | ""
	seenStart := false
	seenEnd := false
	parsedAnts := false
	inTunnels := false
	inMoves := false
	blankAfterHeader := false
	turnNumber := 0

	for idx, rawLine := range lines {
		lineNum := idx + 1
		trimmed := strings.TrimSpace(rawLine)

		if trimmed == "" {
			if !parsedAnts {
				continue
			}
			if pendingDirective != "" {
				return nil, ValidationError{Code: "DANGLING_DIRECTIVE", Line: lineNum, Message: fmt.Sprintf("##%s directive must be followed by a room definition", pendingDirective)}
			}
			if !inMoves {
				if inTunnels {
					blankAfterHeader = true
				}
				continue
			}
			continue
		}

		// Directives & comments
		if strings.HasPrefix(trimmed, "#") {
			if !inMoves {
				farm.InputLines = append(farm.InputLines, rawLine)
			}
			if trimmed == "##start" {
				if inTunnels || inMoves {
					return nil, ValidationError{Code: "LATE_DIRECTIVE", Line: lineNum, Message: "##start cannot appear after tunnels or movements"}
				}
				if seenStart || pendingDirective == "start" {
					return nil, ValidationError{Code: "DUPLICATE_START", Line: lineNum, Message: "duplicate ##start directive"}
				}
				if pendingDirective == "end" {
					return nil, ValidationError{Code: "CONFLICTING_DIRECTIVES", Line: lineNum, Message: "##start cannot immediately follow ##end without a room"}
				}
				pendingDirective = "start"
			} else if trimmed == "##end" {
				if inTunnels || inMoves {
					return nil, ValidationError{Code: "LATE_DIRECTIVE", Line: lineNum, Message: "##end cannot appear after tunnels or movements"}
				}
				if seenEnd || pendingDirective == "end" {
					return nil, ValidationError{Code: "DUPLICATE_END", Line: lineNum, Message: "duplicate ##end directive"}
				}
				if pendingDirective == "start" {
					return nil, ValidationError{Code: "CONFLICTING_DIRECTIVES", Line: lineNum, Message: "##end cannot immediately follow ##start without a room"}
				}
				pendingDirective = "end"
			}
			continue
		}

		// Transition into movement turns
		if !inMoves && parsedAnts && inTunnels && (looksLikeMovementLine(trimmed) || (blankAfterHeader && !isKnownTunnelExpr(trimmed, farm.Rooms))) {
			inMoves = true
		}

		if inMoves {
			turnNumber++
			moves, err := parseMoveLine(trimmed, lineNum, turnNumber)
			if err != nil {
				return nil, err
			}
			farm.Turns = append(farm.Turns, Turn{
				Number: turnNumber,
				Line:   lineNum,
				Moves:  moves,
			})
			continue
		}

		farm.InputLines = append(farm.InputLines, rawLine)

		// First non-comment line is ant count
		if !parsedAnts {
			if pendingDirective != "" {
				return nil, ValidationError{Code: "DIRECTIVE_BEFORE_ANTS", Line: lineNum, Message: fmt.Sprintf("##%s directive cannot appear before ant count", pendingDirective)}
			}
			ants, err := strconv.Atoi(trimmed)
			if err != nil || ants <= 0 || strings.HasPrefix(trimmed, "+") {
				return nil, ValidationError{Code: "INVALID_ANTS", Line: lineNum, Message: fmt.Sprintf("invalid number of ants %q: expected a positive integer", trimmed)}
			}
			farm.Ants = ants
			parsedAnts = true
			continue
		}

		fields := strings.Fields(trimmed)
		if len(fields) == 3 && !inTunnels {
			name := fields[0]
			if strings.HasPrefix(name, "L") || strings.HasPrefix(name, "#") {
				return nil, ValidationError{Code: "INVALID_ROOM_NAME", Line: lineNum, Room: name, Message: fmt.Sprintf("invalid room name %q: cannot start with 'L' or '#'", name)}
			}
			if _, exists := farm.Rooms[name]; exists {
				return nil, ValidationError{Code: "DUPLICATE_ROOM", Line: lineNum, Room: name, Message: fmt.Sprintf("duplicate room %q", name)}
			}
			x, errX := strconv.Atoi(fields[1])
			y, errY := strconv.Atoi(fields[2])
			if errX != nil || errY != nil {
				return nil, ValidationError{Code: "INVALID_COORDS", Line: lineNum, Room: name, Message: fmt.Sprintf("invalid coordinates for room %q: expected integers", name)}
			}
			c := coord{x, y}
			if prev, exists := usedCoords[c]; exists {
				farm.Warnings = append(farm.Warnings, fmt.Sprintf("line %d: room %q shares coordinates (%d, %d) with %q", lineNum, name, x, y, prev))
			} else {
				usedCoords[c] = name
			}

			room := &Room{
				Name:    name,
				X:       x,
				Y:       y,
				IsStart: pendingDirective == "start",
				IsEnd:   pendingDirective == "end",
			}
			if room.IsStart {
				farm.Start = name
				seenStart = true
			}
			if room.IsEnd {
				farm.End = name
				seenEnd = true
			}
			pendingDirective = ""
			farm.Rooms[name] = room
			farm.RoomOrder = append(farm.RoomOrder, name)
			continue
		}

		// Tunnel definition
		if len(fields) == 1 && strings.Contains(trimmed, "-") {
			if pendingDirective != "" {
				return nil, ValidationError{Code: "DANGLING_DIRECTIVE", Line: lineNum, Message: fmt.Sprintf("##%s directive must be followed by a room definition, got tunnel %q", pendingDirective, trimmed)}
			}
			inTunnels = true
			u, v, err := resolveTunnelEndpoints(trimmed, farm.Rooms, lineNum)
			if err != nil {
				return nil, err
			}
			if u == v {
				return nil, ValidationError{Code: "SELF_LOOP", Line: lineNum, Room: u, Message: fmt.Sprintf("tunnel %q cannot connect a room to itself", trimmed)}
			}
			for _, existing := range farm.Adj[u] {
				if existing == v {
					return nil, ValidationError{Code: "DUPLICATE_TUNNEL", Line: lineNum, Message: fmt.Sprintf("duplicate tunnel between %q and %q", u, v)}
				}
			}
			farm.Tunnels = append(farm.Tunnels, Tunnel{From: u, To: v})
			farm.Adj[u] = append(farm.Adj[u], v)
			farm.Adj[v] = append(farm.Adj[v], u)
			continue
		}

		if inTunnels && len(fields) == 3 {
			return nil, ValidationError{Code: "ROOM_AFTER_TUNNEL", Line: lineNum, Message: fmt.Sprintf("room definition %q cannot appear after tunnels", trimmed)}
		}
		return nil, ValidationError{Code: "INVALID_LINE", Line: lineNum, Message: fmt.Sprintf("unrecognized format %q", trimmed)}
	}

	if !parsedAnts {
		return nil, ValidationError{Code: "MISSING_ANTS", Message: "missing number of ants"}
	}
	if pendingDirective != "" {
		return nil, ValidationError{Code: "DANGLING_DIRECTIVE", Message: fmt.Sprintf("##%s directive at end of input without room definition", pendingDirective)}
	}
	if farm.Start == "" {
		return nil, ValidationError{Code: "MISSING_START", Message: "missing ##start room"}
	}
	if farm.End == "" {
		return nil, ValidationError{Code: "MISSING_END", Message: "missing ##end room"}
	}
	if farm.Start == farm.End {
		return nil, ValidationError{Code: "SAME_START_END", Message: "start and end cannot be the same room"}
	}
	if len(farm.Tunnels) == 0 {
		return nil, ValidationError{Code: "MISSING_TUNNELS", Message: "no tunnels defined in ant farm"}
	}

	return farm, nil
}

func looksLikeMovementLine(line string) bool {
	tokens := strings.Fields(line)
	if len(tokens) == 0 {
		return false
	}
	for _, tok := range tokens {
		dash := strings.IndexByte(tok, '-')
		if !strings.HasPrefix(tok, "L") || dash <= 1 || dash == len(tok)-1 {
			return false
		}
		if _, err := strconv.Atoi(tok[1:dash]); err != nil {
			return false
		}
	}
	return true
}

func isKnownTunnelExpr(expr string, rooms map[string]*Room) bool {
	if strings.ContainsAny(expr, " \t") || !strings.Contains(expr, "-") {
		return false
	}
	for i := 1; i < len(expr)-1; i++ {
		if expr[i] != '-' {
			continue
		}
		if _, okL := rooms[expr[:i]]; okL {
			if _, okR := rooms[expr[i+1:]]; okR {
				return true
			}
		}
	}
	return false
}

func resolveTunnelEndpoints(expr string, rooms map[string]*Room, lineNum int) (string, string, error) {
	type pair struct{ u, v string }
	var matches []pair
	for i := 1; i < len(expr)-1; i++ {
		if expr[i] != '-' {
			continue
		}
		left := expr[:i]
		right := expr[i+1:]
		if _, okL := rooms[left]; okL {
			if _, okR := rooms[right]; okR {
				matches = append(matches, pair{left, right})
			}
		}
	}
	if len(matches) == 1 {
		return matches[0].u, matches[0].v, nil
	}
	if len(matches) > 1 {
		return "", "", ValidationError{Code: "AMBIGUOUS_TUNNEL", Line: lineNum, Message: fmt.Sprintf("ambiguous hyphenated tunnel %q", expr)}
	}
	// Provide specific unknown room name when single hyphen is present
	if strings.Count(expr, "-") == 1 {
		parts := strings.SplitN(expr, "-", 2)
		if _, ok := rooms[parts[0]]; !ok {
			return "", "", ValidationError{Code: "UNKNOWN_TUNNEL_ROOM", Line: lineNum, Room: parts[0], Message: fmt.Sprintf("tunnel %q references unknown room %q", expr, parts[0])}
		}
		return "", "", ValidationError{Code: "UNKNOWN_TUNNEL_ROOM", Line: lineNum, Room: parts[1], Message: fmt.Sprintf("tunnel %q references unknown room %q", expr, parts[1])}
	}
	return "", "", ValidationError{Code: "UNKNOWN_TUNNEL_ROOM", Line: lineNum, Message: fmt.Sprintf("tunnel %q references unknown room(s)", expr)}
}

func parseMoveLine(line string, lineNum, turnNum int) ([]Move, error) {
	tokens := strings.Fields(line)
	if len(tokens) == 0 {
		return nil, ValidationError{Code: "EMPTY_TURN", Line: lineNum, Turn: turnNum, Message: "empty movement turn"}
	}
	moves := make([]Move, 0, len(tokens))
	for _, tok := range tokens {
		if !strings.HasPrefix(tok, "L") {
			return nil, ValidationError{Code: "INVALID_MOVE_SYNTAX", Line: lineNum, Turn: turnNum, Message: fmt.Sprintf("invalid movement token %q: must start with 'L'", tok)}
		}
		dash := strings.IndexByte(tok, '-')
		if dash <= 1 || dash == len(tok)-1 {
			return nil, ValidationError{Code: "INVALID_MOVE_SYNTAX", Line: lineNum, Turn: turnNum, Message: fmt.Sprintf("invalid movement token %q: expected L<ant_id>-<room>", tok)}
		}
		antStr := tok[1:dash]
		antID, err := strconv.Atoi(antStr)
		if err != nil || antID <= 0 {
			return nil, ValidationError{Code: "INVALID_MOVE_SYNTAX", Line: lineNum, Turn: turnNum, Message: fmt.Sprintf("invalid ant id in movement %q", tok)}
		}
		dest := tok[dash+1:]
		moves = append(moves, Move{AntID: antID, To: dest})
	}
	return moves, nil
}
