package motionplan

import (
	"errors"
	"testing"

	"github.com/golang/geo/r3"
	motionplanv1 "github.com/viamrobotics/visualization/motionplan/v1"
	"go.viam.com/rdk/motionplan/armplanning"
	"go.viam.com/rdk/referenceframe"
	"go.viam.com/rdk/spatialmath"
	"go.viam.com/test"
)

func twoGoalRequest() *armplanning.PlanRequest {
	goalPose := func(x float64) referenceframe.FrameSystemPoses {
		return referenceframe.FrameSystemPoses{
			"arm": referenceframe.NewPoseInFrame(referenceframe.World, spatialmath.NewPoseFromPoint(r3.Vector{X: x})),
		}
	}
	return &armplanning.PlanRequest{
		StartState: armplanning.NewPlanState(nil, referenceframe.FrameSystemInputs{
			"arm":     {0, 0, 0},
			"gripper": {5},
		}),
		Goals: []*armplanning.PlanState{
			armplanning.NewPlanState(goalPose(100), nil),
			armplanning.NewPlanState(goalPose(200), nil),
			armplanning.NewPlanState(nil, referenceframe.FrameSystemInputs{"arm": {1, 1, 1}}),
		},
	}
}

func TestResolveIKSegment(t *testing.T) {
	t.Run("solves the named goal", func(t *testing.T) {
		segment, err := resolveIKSegment(twoGoalRequest(), 1, nil)

		test.That(t, err, test.ShouldBeNil)
		test.That(t, segment.goal["arm"].Pose().Point().X, test.ShouldEqual, 200)
	})

	t.Run("starts from the plan's start state when no start configuration is given", func(t *testing.T) {
		segment, err := resolveIKSegment(twoGoalRequest(), 1, nil)

		test.That(t, err, test.ShouldBeNil)
		test.That(t, segment.start, test.ShouldResemble, referenceframe.FrameSystemInputs{
			"arm":     {0, 0, 0},
			"gripper": {5},
		})
	})

	t.Run("takes named frames from the start configuration and the rest from the start state", func(t *testing.T) {
		start := map[string]*motionplanv1.JointPositions{"arm": {Values: []float64{0.5, 0.6, 0.7}}}

		segment, err := resolveIKSegment(twoGoalRequest(), 1, start)

		test.That(t, err, test.ShouldBeNil)
		test.That(t, segment.start, test.ShouldResemble, referenceframe.FrameSystemInputs{
			"arm":     {0.5, 0.6, 0.7},
			"gripper": {5},
		})
	})

	t.Run("rejects a goal given as joint positions", func(t *testing.T) {
		_, err := resolveIKSegment(twoGoalRequest(), 2, nil)

		test.That(t, errors.Is(err, ErrGoalHasNoPoses), test.ShouldBeTrue)
	})

	rangeCases := []struct {
		name      string
		goalIndex int32
	}{
		{"rejects a goal index past the last goal", 3},
		{"rejects a negative goal index", -1},
	}
	for _, tc := range rangeCases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := resolveIKSegment(twoGoalRequest(), tc.goalIndex, nil)

			test.That(t, errors.Is(err, ErrGoalOutOfRange), test.ShouldBeTrue)
		})
	}
}
