package main

import (
	"embed"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"

	"lem-in-go/internal/lemin"
)

//go:embed all:web/dist
var embeddedDist embed.FS

type initialPayload struct {
	Content string `json:"content"`
	Source  string `json:"source"`
}

func main() {
	addr := flag.String("addr", ":8080", "HTTP listen address")
	filePath := flag.String("file", "", "Optional Lem-in output file to preload in the visualizer")
	readStdin := flag.Bool("stdin", false, "Read Lem-in output from stdin to preload in the visualizer")
	openBrowser := flag.Bool("open", false, "Automatically open the visualizer URL in the default browser")
	flag.Parse()

	var initial *initialPayload
	if *readStdin {
		raw, err := io.ReadAll(os.Stdin)
		if err != nil {
			log.Fatalf("failed reading stdin: %v", err)
		}
		initial = &initialPayload{
			Content: string(raw),
			Source:  "stdin",
		}
	} else if *filePath != "" {
		raw, err := os.ReadFile(*filePath)
		if err != nil {
			log.Fatalf("failed reading %s: %v", *filePath, err)
		}
		initial = &initialPayload{
			Content: string(raw),
			Source:  filepath.Base(*filePath),
		}
	}

	distFS, err := fs.Sub(embeddedDist, "web/dist")
	if err != nil {
		log.Fatalf("failed mounting embedded web assets: %v", err)
	}

	mux := newServerMux(distFS, initial)

	url := displayURL(*addr)
	fmt.Printf("LEM-IN VISUALIZER serving at %s\n", url)
	if initial != nil {
		fmt.Printf("Preloaded %d bytes from %s\n", len(initial.Content), initial.Source)
	}

	if *openBrowser {
		go tryOpenBrowser(url)
	}

	if err := http.ListenAndServe(*addr, mux); err != nil {
		log.Fatalf("server stopped: %v", err)
	}
}

func newServerMux(distFS fs.FS, initial *initialPayload) http.Handler {
	mux := http.NewServeMux()
	fileServer := http.FileServer(http.FS(distFS))

	mux.HandleFunc("/api/initial", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if initial == nil {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		_ = json.NewEncoder(w).Encode(initial)
	})

	mux.HandleFunc("/api/health", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_, _ = w.Write([]byte(`{"status":"ok"}`))
	})

	mux.HandleFunc("/api/solve", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			Input string `json:"input"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 4<<20)).Decode(&req); err != nil {
			http.Error(w, "invalid JSON payload", http.StatusBadRequest)
			return
		}
		farm, err := lemin.Parse(req.Input)
		if err != nil {
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
			return
		}
		turns, err := lemin.Solve(farm)
		if err != nil {
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(map[string]string{
			"output": lemin.FormatSolution(farm, turns),
		})
	})

	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		cleanPath := strings.TrimPrefix(r.URL.Path, "/")
		if cleanPath == "" {
			cleanPath = "index.html"
		}
		if _, err := fs.Stat(distFS, cleanPath); err != nil {
			// SPA fallback to index.html
			r2 := r.Clone(r.Context())
			r2.URL.Path = "/"
			fileServer.ServeHTTP(w, r2)
			return
		}
		fileServer.ServeHTTP(w, r)
	})

	return mux
}

func displayURL(addr string) string {
	if strings.HasPrefix(addr, ":") {
		return "http://localhost" + addr
	}
	if strings.HasPrefix(addr, "0.0.0.0:") {
		return "http://localhost:" + strings.TrimPrefix(addr, "0.0.0.0:")
	}
	return "http://" + addr
}

func tryOpenBrowser(url string) {
	switch runtime.GOOS {
	case "windows":
		_ = exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
	case "darwin":
		_ = exec.Command("open", url).Start()
	default:
		_ = exec.Command("xdg-open", url).Start()
	}
}
