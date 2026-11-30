package main

import (
	"context"
	"fmt"
	"math/rand/v2"
	"strconv"
	"strings"

	"go.viam.com/rdk/logging"
	"go.viam.com/rdk/spatialmath"
)

// The PCG state the goal draw starts from. Changing either value redraws every goal.
const (
	goalRngSeedHigh = 0x1c0ffee
	goalRngSeedLow  = 0x5eed
)

// buildCases loads each fixture model and solves every goal from every seed, one call at a time,
// in fixture-model order, then goal draw order, then seed order.
func buildCases(ctx context.Context, logger logging.Logger, modelDir string) ([]rdkIkCase, error) {
	rng := rand.New(rand.NewPCG(goalRngSeedHigh, goalRngSeedLow))

	var cases []rdkIkCase
	for _, spec := range fixtureModels {
		model, err := loadFixtureModel(modelDir, spec)
		if err != nil {
			return nil, err
		}
		goals, err := drawGoals(rng, model)
		if err != nil {
			return nil, err
		}
		seeds, err := seedsFor(model)
		if err != nil {
			return nil, err
		}

		for _, goal := range goals {
			for _, seed := range seeds {
				outcome, err := solveCase(ctx, logger, model, seed.joints, goal)
				if err != nil {
					return nil, err
				}
				cases = append(cases, newCase(model, goal, seed, outcome))
			}
		}
	}
	return cases, nil
}

func newCase(model loadedModel, goal caseGoal, seed caseSeed, outcome rdkIkOutcome) rdkIkCase {
	componentName := model.model.Name()
	return rdkIkCase{
		ID:            strings.Join([]string{componentName, goal.category, strconv.Itoa(goal.index), seed.kind}, "/"),
		Model:         model.file,
		ComponentName: componentName,
		Category:      goal.category,
		SeedKind:      seed.kind,
		Seed:          seed.joints,
		Goal:          goalFromPose(goal.pose),
		Rdk:           outcome,
	}
}

// goalFromPose writes pose's position in mm and its quaternion real part first.
func goalFromPose(pose spatialmath.Pose) rdkIkGoal {
	point := pose.Point()
	quaternion := pose.Orientation().Quaternion()
	return rdkIkGoal{
		PositionMm: rdkIkVector{X: point.X, Y: point.Y, Z: point.Z},
		Quaternion: rdkIkQuaternion{W: quaternion.Real, X: quaternion.Imag, Y: quaternion.Jmag, Z: quaternion.Kmag},
	}
}

// validateCaseIDs fails when two cases share an id, which would make the agreement spec ambiguous.
func validateCaseIDs(cases []rdkIkCase) error {
	seen := map[string]bool{}
	for _, rdkCase := range cases {
		if seen[rdkCase.ID] {
			return fmt.Errorf("duplicate case id %s", rdkCase.ID)
		}
		seen[rdkCase.ID] = true
	}
	return nil
}
