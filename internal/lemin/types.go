package lemin

import "fmt"

// Room represents a chamber in the ant farm.
type Room struct {
	Name    string `json:"name"`
	X       int    `json:"x"`
	Y       int    `json:"y"`
	IsStart bool   `json:"isStart"`
	IsEnd   bool   `json:"isEnd"`
}

// Tunnel represents an undirected connection between two rooms.
type Tunnel struct {
	From string `json:"from"`
	To   string `json:"to"`
}

// Move represents a single ant movement in a turn (L<antId>-<room>).
type Move struct {
	AntID int    `json:"antId"`
	To    string `json:"to"`
}

// Turn represents all simultaneous movements occurring on one turn.
type Turn struct {
	Number int    `json:"number"`
	Line   int    `json:"line"`
	Moves  []Move `json:"moves"`
}

// Farm holds the parsed ant farm graph and optional movement turns.
type Farm struct {
	Ants       int              `json:"ants"`
	Rooms      map[string]*Room `json:"rooms"`
	RoomOrder  []string         `json:"roomOrder"`
	Tunnels    []Tunnel         `json:"tunnels"`
	Adj        map[string][]string
	Start      string   `json:"start"`
	End        string   `json:"end"`
	Turns      []Turn   `json:"turns"`
	InputLines []string `json:"inputLines"`
	Warnings   []string `json:"warnings,omitempty"`
}

// ValidationError describes a structural or movement constraint violation.
type ValidationError struct {
	Code    string `json:"code"`
	Message string `json:"message"`
	Line    int    `json:"line,omitempty"`
	Turn    int    `json:"turn,omitempty"`
	AntID   int    `json:"antId,omitempty"`
	Room    string `json:"room,omitempty"`
}

func (e ValidationError) Error() string {
	if e.Turn > 0 {
		return fmt.Sprintf("[turn %d] %s", e.Turn, e.Message)
	}
	if e.Line > 0 {
		return fmt.Sprintf("[line %d] %s", e.Line, e.Message)
	}
	return e.Message
}
