package main

import (
	"context"
	"fmt"
	"time"

	"go.viam.com/rdk/logging"
	"go.viam.com/rdk/motionplan/ik"
)

// The solver settings armplanning's cBiRRT uses for the NloptIK whose SolveOnce it calls, at
// motionplan/armplanning/cBiRRT.go:74 in rdk v1.17.0. SolveOnce reads only isExactSolve and
// useRelativeTolerance. The iteration count and time budget apply to Solve.
const (
	solverIterations     = 1
	isExactSolve         = true
	useRelativeTolerance = true
	solverMaxTime        = time.Second
)

// solveCase runs one SolveOnce from seed toward goal. An error from SolveOnce becomes a failed
// outcome. A solved outcome's cost is the goal metric at RDK's answer.
func solveCase(ctx context.Context, logger logging.Logger, model loadedModel, seed []float64, goal caseGoal) (rdkIkOutcome, error) {
	costFunc, err := newGoalCostFunc(ctx, logger, model, goal.pose)
	if err != nil {
		return nil, err
	}

	solver, err := ik.CreateNloptSolver(logger, solverIterations, isExactSolve, useRelativeTolerance, solverMaxTime)
	if err != nil {
		return nil, fmt.Errorf("creating the nlopt solver: %w", err)
	}

	joints, solveErr := solver.SolveOnce(ctx, costFunc, seed, model.limits)
	if solveErr != nil {
		return rdkIkFailed{Status: statusFailed, Error: solveErr.Error()}, nil
	}
	return rdkIkSolved{Status: statusSolved, Joints: joints, Cost: costFunc(ctx, joints)}, nil
}
