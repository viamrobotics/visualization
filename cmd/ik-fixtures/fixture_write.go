package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
)

const (
	fixtureDirMode  = 0o755
	fixtureFileMode = 0o644
)

// writeFixture writes fixture to path as tab-indented JSON with a trailing newline.
func writeFixture(path string, fixture rdkIkFixture) error {
	encoded, err := json.MarshalIndent(fixture, "", "\t")
	if err != nil {
		return fmt.Errorf("encoding the fixture: %w", err)
	}
	if err := os.MkdirAll(filepath.Dir(path), fixtureDirMode); err != nil {
		return fmt.Errorf("creating the directory for %s: %w", path, err)
	}
	if err := os.WriteFile(path, append(encoded, '\n'), fixtureFileMode); err != nil {
		return fmt.Errorf("writing %s: %w", path, err)
	}
	return nil
}
