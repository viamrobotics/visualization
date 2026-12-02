package main

import (
	"context"
	"fmt"

	"go.viam.com/rdk/logging"
	"go.viam.com/rdk/motionplan/armplanning"
	"go.viam.com/rdk/motionplan/ik"
	"go.viam.com/rdk/referenceframe"
	"go.viam.com/rdk/spatialmath"
)

// goalMetricName is the Go name of the metric armplanning hands its IK solvers for a pose goal,
// at motionplan/armplanning/node.go:644 in rdk v1.17.0, linearized by PlanContext.LinearizeFSMetric.
const goalMetricName = "armplanning.(*PlannerOptions).GetGoalMetric"

const fixtureFrameSystemName = "ik-fixtures"

// newGoalCostFunc builds the cost SolveOnce minimizes for goalPose the way armplanning does: the
// default planner options' goal metric over a frame system holding the model at the world origin,
// flattened to the model's DoF by a PlanContext.
func newGoalCostFunc(ctx context.Context, logger logging.Logger, model loadedModel, goalPose spatialmath.Pose) (ik.CostFunc, error) {
	frameSystem := referenceframe.NewEmptyFrameSystem(fixtureFrameSystemName)
	if err := frameSystem.AddFrame(model.model, frameSystem.World()); err != nil {
		return nil, fmt.Errorf("adding %s to the frame system: %w", model.model.Name(), err)
	}

	plannerOptions := armplanning.NewBasicPlannerOptions()
	startConfiguration := referenceframe.FrameSystemInputs{model.model.Name(): make([]float64, len(model.limits))}
	planContext, err := armplanning.NewPlanContext(ctx, logger, &armplanning.PlanRequest{
		FrameSystem:    frameSystem,
		StartState:     armplanning.NewPlanState(nil, startConfiguration),
		PlannerOptions: plannerOptions,
	}, &armplanning.PlanMeta{})
	if err != nil {
		return nil, fmt.Errorf("building the plan context for %s: %w", model.model.Name(), err)
	}

	goals := referenceframe.FrameSystemPoses{
		model.model.Name(): referenceframe.NewPoseInFrame(referenceframe.World, goalPose),
	}
	return planContext.LinearizeFSMetric(plannerOptions.GetGoalMetric(goals)), nil
}
