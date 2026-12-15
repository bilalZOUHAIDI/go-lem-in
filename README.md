# LEM-IN VISUALIZER

Interactive ant farm network visualizer and turn-by-turn solution debugger for Go `lem-in` outputs.

## Architecture

- **Client-side Web Application (`web/`)**: React, TypeScript, Vite, Tailwind CSS, Cytoscape.js + synchronized 60fps Canvas ant overlay, Framer Motion, and Recharts. All parsing, graph analysis, movement validation, turn simulation, playback, and statistics execute strictly client-side with zero required backend.
- **Go Host & Reference CLI (`main.go`, `internal/lemin`, `cmd/lemin`)**:
  - `main.go` embeds the built `web/dist` static bundle (`//go:embed all:web/dist`) and serves the app locally, with optional `-file` or `-stdin` preloading.
  - `internal/lemin` + `cmd/lemin` provide a tested Go parser, validator, and multi-path reference solver for generating or testing sample outputs.

### Frontend Modules (`web/src/`)

- `parser/` — Parses standard Lem-in input and separates original farm definitions from `L<ant>-<room>` movement turns.
- `graph/` — Builds adjacency graphs, detects dead-end branches via block-cut reachability, computes BFS shortest paths, and preserves input coordinates in initial layouts.
- `validation/` — Validates ant counts, coordinates, start/end definitions, tunnel references, duplicates, movement syntax, ant IDs, single-move-per-turn, intermediate room collisions/occupancy, and tunnel capacity.
- `simulation/` — Precomputes compact typed-array turn snapshots, room occupancy counts, wait events, and per-ant path traces (tested with 500 ants and 220+ rooms).
- `statistics/` — Computes live metrics, delivery curves over time, path distribution, and room/tunnel constraint explanations without making unverified optimality claims.
- `playback/` — `requestAnimationFrame` turn animation controller with play/pause, stepping, restart, speed multipliers (`0.25x`–`8x`), and instant timeline scrubbing.
- `visualization/` — Cytoscape.js interactive graph paired with a synchronized HTML5 Canvas ant/badge layer.

## Quick Start

### Option 1: Run via Go (single embedded server)

```powershell
# Build & start the embedded visualizer server on http://localhost:8080
go build -o lem-in-visualizer.exe .
.\lem-in-visualizer.exe

# Or preload a Go lem-in output file directly
.\lem-in-visualizer.exe -file examples/03_diamond_suurballe.out

# Or pipe output from your own Go lem-in program
go build -o lemin-cli.exe ./cmd/lemin
.\lemin-cli.exe examples/02_cycles_deadends.in | .\lem-in-visualizer.exe -stdin
```

When running through `lem-in-visualizer.exe`, importing a map-only input file (without `L<ant>-<room>` turns) also enables an explicit **Solve via Go Reference Solver** button (`POST /api/solve`) in the Playback panel, alongside **Attach / Paste Solution Turns** for your own Go program's output.

### Option 2: Standalone Frontend (zero backend)

```powershell
cd web
npm install
npm run dev
```

## Running Tests

```powershell
# Go parser, validator, solver, and embedded HTTP server tests
go test -v ./...

# Frontend unit tests and production build
cd web
npm test
npm run build
```
