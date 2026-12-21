package motionplan

import (
	"errors"
	"fmt"
	"maps"

	motionplanv1 "github.com/viamrobotics/visualization/motionplan/v1"
	"go.viam.com/rdk/motionplan/armplanning"
	"go.viam.com/rdk/referenceframe"
)

var (
	// ErrGoalOutOfRange reports a goal index outside the plan's goals.
	ErrGoalOutOfRange = errors.New("goal index out of range")
	// ErrGoalHasNoPoses reports a goal given as joint positions, which leaves IK nothing to solve.
	ErrGoalHasNoPoses = errors.New("goal has no poses to solve for")
)

// ikSegment is the start configuration and goal poses one IK inspection solves between.
type ikSegment struct {
	start referenceframe.FrameSystemInputs
	goal  referenceframe.FrameSystemPoses
}

// resolveIKSegment picks the goal at goalIndex and the configuration its segment starts from.
// A frame that startConfiguration leaves out keeps its value from the plan's start state.
func resolveIKSegment(
	planRequest *armplanning.PlanRequest,
	goalIndex int32,
	startConfiguration map[string]*motionplanv1.JointPositions,
) (ikSegment, error) {
	if goalIndex < 0 || int(goalIndex) >= len(planRequest.Goals) {
		return ikSegment{}, fmt.Errorf(
			"%w: goal %d of a plan with %d goals", ErrGoalOutOfRange, goalIndex, len(planRequest.Goals),
		)
	}

	goal := planRequest.Goals[goalIndex].Poses()
	if len(goal) == 0 {
		return ikSegment{}, fmt.Errorf("%w: goal %d", ErrGoalHasNoPoses, goalIndex)
	}

	start := referenceframe.FrameSystemInputs{}
	maps.Copy(start, planRequest.StartState.Configuration())
	for frame, positions := range startConfiguration {
		start[frame] = positions.GetValues()
	}

	return ikSegment{start: start, goal: goal}, nil
}
