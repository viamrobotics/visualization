package main

import (
	"fmt"
	"math"
	"math/rand/v2"

	"go.viam.com/rdk/spatialmath"
)

const (
	forwardKinematicsRandomGoalsPerModel = 12
	nearLimitGoalsPerModel               = 3
	largeReorientationGoalsPerModel      = 3

	// nearLimitSpanFraction bounds how far, as a fraction of a joint's limit span, a near-limit
	// joint sits from the limit it was drawn against.
	nearLimitSpanFraction = 0.05

	minReorientationRad = math.Pi / 2
	maxReorientationRad = math.Pi
)

// caseGoal is one goal pose of the model's terminal frame in world, with its id parts.
type caseGoal struct {
	category string
	index    int
	pose     spatialmath.Pose
}

// drawGoals draws every goal for model from rng in a fixed order: fk-random, then near-limit,
// then large-reorientation. The model is attached at the world origin, so its own Transform is
// the terminal frame's world pose.
func drawGoals(rng *rand.Rand, model loadedModel) ([]caseGoal, error) {
	forwardKinematicsRandomJoints := drawJointSets(rng, model, forwardKinematicsRandomGoalsPerModel, drawInLimitJoints)
	forwardKinematicsRandomJoints = append(forwardKinematicsRandomJoints, model.extraForwardKinematicsRandomJoints...)
	nearLimitJoints := drawJointSets(rng, model, nearLimitGoalsPerModel, drawNearLimitJoints)

	forwardKinematicsRandomGoals, err := goalsFromJoints(model, categoryForwardKinematicsRandom, forwardKinematicsRandomJoints)
	if err != nil {
		return nil, err
	}
	nearLimitGoals, err := goalsFromJoints(model, categoryNearLimit, nearLimitJoints)
	if err != nil {
		return nil, err
	}

	goals := append(forwardKinematicsRandomGoals, nearLimitGoals...)
	for index := range largeReorientationGoalsPerModel {
		goals = append(goals, caseGoal{
			category: categoryLargeReorientation,
			index:    index,
			pose:     spatialmath.Compose(forwardKinematicsRandomGoals[index].pose, drawLargeRotation(rng)),
		})
	}
	return goals, nil
}

// drawJointSets draws count joint sets from rng with draw, in order.
func drawJointSets(
	rng *rand.Rand,
	model loadedModel,
	count int,
	draw func(*rand.Rand, loadedModel) []float64,
) [][]float64 {
	jointSets := make([][]float64, 0, count)
	for range count {
		jointSets = append(jointSets, draw(rng, model))
	}
	return jointSets
}

// goalsFromJoints runs RDK forward kinematics on each joint set.
func goalsFromJoints(model loadedModel, category string, jointSets [][]float64) ([]caseGoal, error) {
	goals := make([]caseGoal, 0, len(jointSets))
	for index, joints := range jointSets {
		pose, err := model.model.Transform(joints)
		if err != nil {
			return nil, fmt.Errorf("forward kinematics of %s %s goal %d: %w", model.file, category, index, err)
		}
		goals = append(goals, caseGoal{category: category, index: index, pose: pose})
	}
	return goals, nil
}

// drawInLimitJoints draws each joint uniformly between its limits.
func drawInLimitJoints(rng *rand.Rand, model loadedModel) []float64 {
	joints := make([]float64, len(model.limits))
	for i, limit := range model.limits {
		joints[i] = limit.Min + rng.Float64()*(limit.Max-limit.Min)
	}
	return joints
}

// drawNearLimitJoints draws each joint within nearLimitSpanFraction of its span from a limit,
// picking the lower or the upper limit at random per joint.
func drawNearLimitJoints(rng *rand.Rand, model loadedModel) []float64 {
	joints := make([]float64, len(model.limits))
	for i, limit := range model.limits {
		offset := rng.Float64() * nearLimitSpanFraction * (limit.Max - limit.Min)
		isLowerLimit := rng.IntN(2) == 0
		if isLowerLimit {
			joints[i] = limit.Min + offset
		} else {
			joints[i] = limit.Max - offset
		}
	}
	return joints
}

// drawLargeRotation draws a rotation about a uniformly random axis by an angle between
// minReorientationRad and maxReorientationRad. Composed on the right, it turns the goal about its
// own origin, so the goal moves by exactly that angle and keeps its position up to float noise.
func drawLargeRotation(rng *rand.Rand) spatialmath.Pose {
	rotation := &spatialmath.R4AA{
		Theta: minReorientationRad + rng.Float64()*(maxReorientationRad-minReorientationRad),
		RX:    rng.NormFloat64(),
		RY:    rng.NormFloat64(),
		RZ:    rng.NormFloat64(),
	}
	rotation.Normalize()
	return spatialmath.NewPoseFromOrientation(rotation)
}
