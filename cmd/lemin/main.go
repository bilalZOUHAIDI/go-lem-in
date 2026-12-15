package main

import (
	"fmt"
	"io"
	"os"

	"lem-in-go/internal/lemin"
)

func main() {
	var inputBytes []byte
	var err error
	if len(os.Args) > 1 {
		inputBytes, err = os.ReadFile(os.Args[1])
	} else {
		inputBytes, err = io.ReadAll(os.Stdin)
	}
	if err != nil {
		fmt.Fprintf(os.Stderr, "ERROR: %v\n", err)
		os.Exit(1)
	}

	farm, err := lemin.Parse(string(inputBytes))
	if err != nil {
		fmt.Fprintf(os.Stderr, "ERROR: %v\n", err)
		os.Exit(1)
	}

	turns, err := lemin.Solve(farm)
	if err != nil {
		fmt.Fprintf(os.Stderr, "ERROR: %v\n", err)
		os.Exit(1)
	}

	fmt.Print(lemin.FormatSolution(farm, turns))
}
