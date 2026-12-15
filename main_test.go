package main

import (
	"bytes"
	"encoding/json"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestServerServesSPAAndInitialPayload(t *testing.T) {
	distFS, err := fs.Sub(embeddedDist, "web/dist")
	if err != nil {
		t.Fatalf("failed sub fs: %v", err)
	}

	payload := &initialPayload{
		Content: "1\n##start\ns 0 0\n##end\ne 1 0\ns-e\n\nL1-e\n",
		Source:  "test.out",
	}
	handler := newServerMux(distFS, payload)

	// Index HTML
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 on /, got %d", rec.Code)
	}

	// Health endpoint
	reqHealth := httptest.NewRequest(http.MethodGet, "/api/health", nil)
	recHealth := httptest.NewRecorder()
	handler.ServeHTTP(recHealth, reqHealth)
	if recHealth.Code != http.StatusOK {
		t.Fatalf("expected 200 on /api/health, got %d", recHealth.Code)
	}

	// Preload endpoint
	reqInit := httptest.NewRequest(http.MethodGet, "/api/initial", nil)
	recInit := httptest.NewRecorder()
	handler.ServeHTTP(recInit, reqInit)
	if recInit.Code != http.StatusOK {
		t.Fatalf("expected 200 on /api/initial, got %d", recInit.Code)
	}
	var got initialPayload
	if err := json.Unmarshal(recInit.Body.Bytes(), &got); err != nil {
		t.Fatalf("failed decoding /api/initial: %v", err)
	}
	if got.Source != "test.out" || got.Content != payload.Content {
		t.Fatalf("unexpected preload payload: %+v", got)
	}

	// Optional Go reference solve endpoint
	solveBody := `{"input":"3\n##start\n0 0 0\n1 2 0\n##end\n2 4 0\n0-1\n1-2\n"}`
	reqSolve := httptest.NewRequest(http.MethodPost, "/api/solve", bytes.NewBufferString(solveBody))
	recSolve := httptest.NewRecorder()
	handler.ServeHTTP(recSolve, reqSolve)
	if recSolve.Code != http.StatusOK {
		t.Fatalf("expected 200 on /api/solve, got %d (%s)", recSolve.Code, recSolve.Body.String())
	}
	var solved struct {
		Output string `json:"output"`
	}
	if err := json.Unmarshal(recSolve.Body.Bytes(), &solved); err != nil {
		t.Fatalf("failed decoding /api/solve: %v", err)
	}
	if !strings.Contains(solved.Output, "L1-1") || !strings.Contains(solved.Output, "L3-2") {
		t.Fatalf("unexpected solved output: %s", solved.Output)
	}
}
