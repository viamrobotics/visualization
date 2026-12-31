package main

import (
	"errors"
	"fmt"
	"path/filepath"

	"go.viam.com/rdk/referenceframe"
)

// fixtureModel is one RDK model JSON file the generator solves against.
type fixtureModel struct {
	// file is the model's file name in the MotionPlanReplayer fixtures, as the seam's RdkIkModelFile.
	file string
	// expectedDoF is the count of non-mimic joints in file. A model whose DoF differs counted a mimic.
	expectedDoF int
	// extraForwardKinematicsRandomJoints are goals beyond the drawn ones, each as joints in RDK's DoF order.
	extraForwardKinematicsRandomJoints [][]float64
}

// loadedModel is a parsed fixture model with the per-DoF facts the case drawer needs.
type loadedModel struct {
	fixtureModel
	model  referenceframe.Model
	limits []referenceframe.Limit
	// jointTypes holds referenceframe.RevoluteJoint or referenceframe.PrismaticJoint per DoF.
	jointTypes []string
}

// serialMissedFromZeroJoints is the serial goal phase 1 found the TS solver misses from zeros by 105 mm.
var serialMissedFromZeroJoints = []float64{-0.4, -2.6}

var fixtureModels = []fixtureModel{
	{
		file:                               "rdk-mimic-serial-model.json",
		expectedDoF:                        2,
		extraForwardKinematicsRandomJoints: [][]float64{serialMissedFromZeroJoints},
	},
	{
		file:        "rdk-mimic-gripper-model.json",
		expectedDoF: 1,
	},
	{
		file:        "rdk-xarm6-model.json",
		expectedDoF: 6,
	},
	{
		file:        "rdk-ur5e-model.json",
		expectedDoF: 6,
	},
}

var errDoFMismatch = errors.New("model DoF does not match its non-mimic joint count")

// movableFrameLister is the part of *referenceframe.SimpleModel that names joints in DoF order.
type movableFrameLister interface {
	MoveableFrameNames() []string
}

// loadFixtureModel parses spec's file from modelDir with RDK's own JSON model parser, keeping the
// model's own name, and checks that its DoF excludes mimic joints.
func loadFixtureModel(modelDir string, spec fixtureModel) (loadedModel, error) {
	path := filepath.Join(modelDir, spec.file)
	model, err := referenceframe.ParseModelJSONFile(path, "")
	if err != nil {
		return loadedModel{}, fmt.Errorf("parsing %s: %w", path, err)
	}

	limits := model.DoF()
	if len(limits) != spec.expectedDoF {
		return loadedModel{}, fmt.Errorf("%s has %d DoF, want %d: %w", spec.file, len(limits), spec.expectedDoF, errDoFMismatch)
	}

	jointTypes, err := jointTypesInDoFOrder(model)
	if err != nil {
		return loadedModel{}, fmt.Errorf("%s: %w", spec.file, err)
	}
	if len(jointTypes) != len(limits) {
		return loadedModel{}, fmt.Errorf("%s names %d movable joints for %d DoF: %w", spec.file, len(jointTypes), len(limits), errDoFMismatch)
	}

	return loadedModel{fixtureModel: spec, model: model, limits: limits, jointTypes: jointTypes}, nil
}

// jointTypesInDoFOrder matches the model's movable frames, in DoF order, to its joint configs.
func jointTypesInDoFOrder(model referenceframe.Model) ([]string, error) {
	lister, ok := model.(movableFrameLister)
	if !ok {
		return nil, fmt.Errorf("model %s cannot list its movable frames", model.Name())
	}

	typeByJoint := map[string]string{}
	for _, joint := range model.ModelConfig().Joints {
		typeByJoint[joint.ID] = joint.Type
	}

	frameNames := lister.MoveableFrameNames()
	jointTypes := make([]string, 0, len(frameNames))
	for _, name := range frameNames {
		jointType, found := typeByJoint[name]
		if !found {
			return nil, fmt.Errorf("movable frame %s has no joint config", name)
		}
		jointTypes = append(jointTypes, jointType)
	}
	return jointTypes, nil
}
