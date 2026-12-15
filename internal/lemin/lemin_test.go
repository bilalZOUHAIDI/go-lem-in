package lemin

import (
	"fmt"
	"math/rand"
	"strings"
	"testing"
)

func TestParseAndValidateValidSolution(t *testing.T) {
	input := `3
##start
start 0 0
roomA 2 0
roomB 4 0
roomC 6 0
##end
end 8 0
start-roomA
roomA-roomB
roomB-roomC
roomC-end

L1-roomA
L2-roomA L1-roomB
L3-roomA L2-roomB L1-roomC
L3-roomB L2-roomC L1-end
L3-roomC L2-end
L3-end
`
	farm, err := Parse(input)
	if err != nil {
		t.Fatalf("unexpected parse error: %v", err)
	}
	if farm.Ants != 3 || farm.Start != "start" || farm.End != "end" {
		t.Fatalf("unexpected parsed farm metadata: %+v", farm)
	}
	if len(farm.Turns) != 6 {
		t.Fatalf("expected 6 turns, got %d", len(farm.Turns))
	}
	errs := Validate(farm)
	if len(errs) != 0 {
		t.Fatalf("expected 0 validation errors, got %v", errs)
	}
}

func TestValidateRejectsViolations(t *testing.T) {
	tests := []struct {
		name     string
		input    string
		wantCode string
	}{
		{
			name: "unknown ant ID",
			input: `2
##start
s 0 0
##end
e 2 0
s-e

L1-e
L3-e
`,
			wantCode: "UNKNOWN_ANT",
		},
		{
			name: "ant moves twice in one turn",
			input: `1
##start
s 0 0
a 1 0
##end
e 2 0
s-a
a-e

L1-a L1-e
`,
			wantCode: "DUPLICATE_ANT_MOVE",
		},
		{
			name: "two ants enter same intermediate room",
			input: `2
##start
s 0 0
a 1 0
b 1 1
##end
e 2 0
s-a
s-b
a-e
b-e
s-b

`,
			wantCode: "DUPLICATE_TUNNEL",
		},
		{
			name: "collision in intermediate room",
			input: `2
##start
s 0 0
a 1 0
b 1 1
m 2 0
##end
e 3 0
s-a
s-b
a-m
b-m
m-e

L1-a L2-b
L1-m L2-m
`,
			wantCode: "SAME_TURN_ROOM_COLLISION",
		},
		{
			name: "entering occupied room that did not vacate",
			input: `2
##start
s 0 0
a 1 0
b 1 1
m 2 0
##end
e 3 0
s-a
s-b
a-m
b-m
m-e

L1-a L2-b
L1-m
L2-m
`,
			wantCode: "OCCUPIED_ROOM",
		},
		{
			name: "tunnel conflict direct edge",
			input: `2
##start
s 0 0
##end
e 2 0
s-e

L1-e L2-e
`,
			wantCode: "TUNNEL_CONFLICT",
		},
		{
			name: "invalid tunnel jump",
			input: `1
##start
s 0 0
a 1 0
##end
e 2 0
s-a
a-e

L1-e
`,
			wantCode: "INVALID_TUNNEL",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			farm, err := Parse(tc.input)
			if err != nil {
				if ve, ok := err.(ValidationError); ok && ve.Code == tc.wantCode {
					return
				}
				t.Fatalf("unexpected parse error: %v", err)
			}
			errs := Validate(farm)
			for _, e := range errs {
				if e.Code == tc.wantCode {
					return
				}
			}
			t.Fatalf("expected error code %s, got %+v", tc.wantCode, errs)
		})
	}
}

func TestSolveDiamondAndLargeGraph(t *testing.T) {
	// Classic Suurballe diamond where 2 disjoint paths outperform greedy shortest path
	diamond := `6
##start
start 0 2
a 2 0
b 4 0
c 2 4
d 4 4
m1 2 2
m2 4 2
##end
end 6 2
start-a
a-b
b-end
start-m1
m1-m2
m2-end
start-c
c-d
d-end
a-m1
m2-d
`
	farm, err := Parse(diamond)
	if err != nil {
		t.Fatalf("parse failed: %v", err)
	}
	turns, err := Solve(farm)
	if err != nil {
		t.Fatalf("solve failed: %v", err)
	}
	out := FormatSolution(farm, turns)
	parsedOut, err := Parse(out)
	if err != nil {
		t.Fatalf("re-parse failed: %v", err)
	}
	if errs := Validate(parsedOut); len(errs) != 0 {
		t.Fatalf("validation failed on solved diamond: %+v", errs)
	}

	// Stress test: 500 ants, ~220 rooms with cycles & dead ends
	rng := rand.New(rand.NewSource(42))
	var sb strings.Builder
	sb.WriteString("500\n##start\nstart 0 50\n##end\nend 220 50\n")
	// 5 parallel chains of 40 rooms + cross-links + dead ends
	for lane := 0; lane < 5; lane++ {
		y := lane * 25
		for step := 1; step <= 40; step++ {
			fmt.Fprintf(&sb, "r%d_%d %d %d\n", lane, step, step*5, y)
		}
	}
	// 20 dead-end rooms
	for d := 0; d < 20; d++ {
		fmt.Fprintf(&sb, "dead_%d %d %d\n", d, 20+d*8, 130+rng.Intn(30))
	}
	for lane := 0; lane < 5; lane++ {
		fmt.Fprintf(&sb, "start-r%d_1\n", lane)
		for step := 1; step < 40; step++ {
			fmt.Fprintf(&sb, "r%d_%d-r%d_%d\n", lane, step, lane, step+1)
		}
		fmt.Fprintf(&sb, "r%d_40-end\n", lane)
	}
	// Cross links & dead ends
	for step := 5; step <= 35; step += 5 {
		fmt.Fprintf(&sb, "r0_%d-r1_%d\n", step, step)
		fmt.Fprintf(&sb, "r2_%d-r3_%d\n", step, step)
	}
	for d := 0; d < 20; d++ {
		lane := d % 5
		step := 2 + (d * 2)
		if step <= 40 {
			fmt.Fprintf(&sb, "r%d_%d-dead_%d\n", lane, step, d)
		}
	}

	largeFarm, err := Parse(sb.String())
	if err != nil {
		t.Fatalf("large parse failed: %v", err)
	}
	largeTurns, err := Solve(largeFarm)
	if err != nil {
		t.Fatalf("large solve failed: %v", err)
	}
	largeOut := FormatSolution(largeFarm, largeTurns)
	parsedLarge, err := Parse(largeOut)
	if err != nil {
		t.Fatalf("large re-parse failed: %v", err)
	}
	if errs := Validate(parsedLarge); len(errs) != 0 {
		t.Fatalf("large validation failed: %+v", errs)
	}
	if len(largeTurns) >= 200 {
		t.Fatalf("expected efficient multi-path schedule under 200 turns, got %d", len(largeTurns))
	}
}
