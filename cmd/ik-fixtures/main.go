// Command ik-fixtures runs RDK's NloptIK.SolveOnce over a fixed set of goals and seeds for the
// MotionPlanReplayer fixture models and writes the results as the IK agreement fixture.
//
// Run it from the repository root:
//
//	go run ./cmd/ik-fixtures [-models dir] [-out path]
//
// -models is the directory holding the fixture model JSON files, and -out is the fixture to
// write. Both default to their paths relative to the repository root. The output is
// byte-identical across runs against the same rdk version. It needs cgo and nlopt.
package main

import (
	"context"
	"flag"
	"log"

	"go.viam.com/rdk/logging"
)

const (
	defaultModelDir   = "src/lib/plugins/MotionPlanReplayer/__tests__/__fixtures__"
	defaultOutputPath = "src/lib/motion/ik/__tests__/agreement/__fixtures__/rdk-ik-cases.json"
	loggerName        = "ik-fixtures"
)

func main() {
	modelDir := flag.String("models", defaultModelDir, "directory holding the fixture model JSON files")
	outputPath := flag.String("out", defaultOutputPath, "path of the fixture JSON to write")
	flag.Parse()

	if err := run(context.Background(), *modelDir, *outputPath); err != nil {
		log.Fatal(err)
	}
}

func run(ctx context.Context, modelDir, outputPath string) error {
	version, err := rdkVersion()
	if err != nil {
		return err
	}

	cases, err := buildCases(ctx, logging.NewBlankLogger(loggerName), modelDir)
	if err != nil {
		return err
	}
	if err := validateCaseIDs(cases); err != nil {
		return err
	}

	return writeFixture(outputPath, rdkIkFixture{RdkVersion: version, Metric: goalMetricName, Cases: cases})
}
