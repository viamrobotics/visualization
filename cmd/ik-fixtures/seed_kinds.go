package main

import (
	"fmt"
	"math"

	"go.viam.com/rdk/referenceframe"
)

const (
	perturbStepRevoluteRad = 0.1
	perturbStepPrismaticMm = 5.0
)

// caseSeed is one starting configuration, in RDK's DoF order: radians revolute, mm prismatic.
type caseSeed struct {
	kind   string
	joints []float64
}

// seedsFor returns the zero seed, then the zero seed offset by each joint type's perturb step and
// clamped to its limits.
func seedsFor(model loadedModel) ([]caseSeed, error) {
	zero := make([]float64, len(model.limits))
	perturbed := make([]float64, len(model.limits))
	for i, limit := range model.limits {
		step, err := perturbStep(model.jointTypes[i])
		if err != nil {
			return nil, fmt.Errorf("%s joint %d: %w", model.file, i, err)
		}
		perturbed[i] = math.Min(math.Max(step, limit.Min), limit.Max)
	}
	return []caseSeed{
		{kind: seedKindZero, joints: zero},
		{kind: seedKindPerturbed, joints: perturbed},
	}, nil
}

func perturbStep(jointType string) (float64, error) {
	switch jointType {
	case referenceframe.RevoluteJoint:
		return perturbStepRevoluteRad, nil
	case referenceframe.PrismaticJoint:
		return perturbStepPrismaticMm, nil
	default:
		return 0, fmt.Errorf("no perturb step for joint type %q", jointType)
	}
}
