package rdkmotion

import (
	"encoding/json"
	"math/rand/v2"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/golang/geo/r3"
	"go.viam.com/test"
	"google.golang.org/protobuf/encoding/protojson"

	"go.viam.com/rdk/referenceframe"
	"go.viam.com/rdk/spatialmath"

	"rdk-golden/goldenfile"
)

// frameDescriptorsGoldenName is read by src/lib/motion/__tests__/frameDescriptorsGolden.spec.ts.
const frameDescriptorsGoldenName = "frame_descriptors_golden.json"

// frameDescriptorsGoldenProbe records where RDK puts every frame and geometry at one set of inputs.
// Relative holds each frame's pose in the ancestors a live `getPose` could name as its parent.
type frameDescriptorsGoldenProbe struct {
	Inputs     map[string][]float64             `json:"inputs"`
	Frames     map[string]goldenPose            `json:"frames"`
	Geometries map[string]goldenPose            `json:"geometries"`
	Relative   map[string]map[string]goldenPose `json:"relative"`
}

// frameDescriptorsGoldenCase carries the scene twice: as FrameSystem.MarshalJSON writes it, the JSON
// buildFrameDescriptors reads out of a plan dump, and as the FrameSystemConfig protos a robot's
// FrameSystemConfig RPC returns, the input frameSystemToPlanFrames reads.
type frameDescriptorsGoldenCase struct {
	Name        string                        `json:"name"`
	FrameSystem json.RawMessage               `json:"frameSystem"`
	Parts       []json.RawMessage             `json:"parts"`
	NearPole    bool                          `json:"nearPole"`
	Probes      []frameDescriptorsGoldenProbe `json:"probes"`
}

type frameDescriptorsGoldenFile struct {
	Source string                       `json:"source"`
	Cases  []frameDescriptorsGoldenCase `json:"cases"`
}

// sceneCase is a frame system built from parts, the way the motion service builds one.
type sceneCase struct {
	name  string
	parts func(t *testing.T) []*referenceframe.FrameSystemPart
	// nearPole marks a scene with a link oriented inside the orientation vector's 1e-4 pole radius
	// without sitting on the pole. RDK's frame system composes quaternions and keeps that tilt
	// exactly. The TypeScript side stores every pose as a common.v1.Pose orientation vector, the
	// way RDK's own API reports one, and loses about 1e-6 rad of it, so its suites compare the
	// scene to a looser tolerance.
	nearPole bool
}

// TestFrameDescriptorsGolden is a hand port of: FrameSystem.MarshalJSON, the input
// buildFrameDescriptors reads, FrameSystemPart.ToProtobuf, the input frameSystemToPlanFrames reads,
// and FrameSystem.Transform plus FrameSystemGeometries, the world poses both have to compose to.
//
// ToProtobuf is what robot/server builds each entry of the FrameSystemConfig response with.
//
// Model frames are recorded like any other, though buildFrameDescriptors emits no descriptor for
// them. Their pose is only observable in TypeScript through the frames parented to them.
func TestFrameDescriptorsGolden(t *testing.T) {
	golden := frameDescriptorsGoldenFile{
		Source: "go.viam.com/rdk referenceframe NewFrameSystem, FrameSystem.MarshalJSON, FrameSystem.Transform and FrameSystemGeometries",
	}

	for _, testCase := range sceneCases() {
		t.Run(testCase.name, func(t *testing.T) {
			parts := testCase.parts(t)
			fs, err := referenceframe.NewFrameSystem("golden", parts, nil)
			test.That(t, err, test.ShouldBeNil)

			marshaled, err := json.Marshal(fs)
			test.That(t, err, test.ShouldBeNil)

			var names marshaledFrameSystem
			test.That(t, json.Unmarshal(marshaled, &names), test.ShouldBeNil)

			probes := []frameDescriptorsGoldenProbe{}
			for _, inputs := range sceneInputs(fs) {
				probes = append(probes, frameDescriptorsGoldenProbe{
					Inputs:     inputs,
					Frames:     framePoses(t, fs, names.Frames, inputs),
					Geometries: geometryPoses(t, fs, inputs),
					Relative:   relativePoses(t, fs, names, inputs),
				})
			}

			golden.Cases = append(golden.Cases, frameDescriptorsGoldenCase{
				Name:        testCase.name,
				FrameSystem: marshaled,
				Parts:       partsJSON(t, parts),
				NearPole:    testCase.nearPole,
				Probes:      probes,
			})
		})
	}

	goldenfile.Write(t, frameDescriptorsGoldenName, golden)
}

// marshaledFrameSystem is the part of FrameSystem.MarshalJSON the generator walks.
type marshaledFrameSystem struct {
	Frames  map[string]json.RawMessage `json:"frames"`
	Parents map[string]string          `json:"parents"`
}

// The limit probes sit this far between a joint's min and max, near each end of travel without
// touching a bound RDK might clamp.
const (
	nearMinFraction = 0.05
	nearMaxFraction = 0.95
)

// randomProbeCount configurations are drawn uniformly within each joint's limits, from a fixed
// seed so the golden is reproducible.
const (
	randomProbeCount = 3
	randomProbeSeed  = 20261201
)

// sceneInputs is every joint at zero, near both ends of its travel, and at seeded random points
// within its limits. Every non-zero probe moves every joint at once, so a frame composed through
// the wrong parent lands somewhere measurably different. The limit probes take a revolute joint
// past π/2 and, where its limits allow, past π.
func sceneInputs(fs *referenceframe.FrameSystem) []map[string][]float64 {
	random := rand.New(rand.NewPCG(randomProbeSeed, randomProbeSeed))
	patterns := []func(limit referenceframe.Limit) float64{
		func(referenceframe.Limit) float64 { return 0 },
		func(limit referenceframe.Limit) float64 { return lerpLimit(limit, nearMinFraction) },
		func(limit referenceframe.Limit) float64 { return lerpLimit(limit, nearMaxFraction) },
	}
	for range randomProbeCount {
		patterns = append(patterns, func(limit referenceframe.Limit) float64 {
			return lerpLimit(limit, random.Float64())
		})
	}

	probes := make([]map[string][]float64, 0, len(patterns))
	for _, pattern := range patterns {
		inputs := map[string][]float64{}
		for _, name := range fs.FrameNames() {
			limits := fs.Frame(name).DoF()
			if len(limits) == 0 {
				continue
			}
			values := make([]float64, len(limits))
			for index, limit := range limits {
				values[index] = pattern(limit)
			}
			inputs[name] = values
		}
		probes = append(probes, inputs)
	}
	return probes
}

func lerpLimit(limit referenceframe.Limit, fraction float64) float64 {
	return limit.Min + (limit.Max-limit.Min)*fraction
}

// relativePoses records each non-model frame's pose in its immediate parent and in every part
// mount (`<part>_origin`) above it, read with FrameSystem.Transform the way a live `getPose` is.
// Model frames are walked through but never recorded, since the visualizer draws none.
func relativePoses(
	t *testing.T, fs *referenceframe.FrameSystem, marshaled marshaledFrameSystem, inputs map[string][]float64,
) map[string]map[string]goldenPose {
	t.Helper()

	models := modelFrames(t, marshaled)
	linear := referenceframe.FrameSystemInputs(inputs).ToLinearInputs()

	relative := map[string]map[string]goldenPose{}
	for name := range marshaled.Frames {
		if models[name] {
			continue
		}
		poses := map[string]goldenPose{}
		for _, ancestor := range queryableAncestors(name, marshaled.Parents, models) {
			inAncestor, err := fs.Transform(linear, referenceframe.NewZeroPoseInFrame(name), ancestor)
			test.That(t, err, test.ShouldBeNil)
			poses[ancestor] = poseOf(inAncestor.(*referenceframe.PoseInFrame).Pose())
		}
		if len(poses) > 0 {
			relative[name] = poses
		}
	}
	return relative
}

func modelFrames(t *testing.T, marshaled marshaledFrameSystem) map[string]bool {
	t.Helper()

	models := map[string]bool{}
	for name, raw := range marshaled.Frames {
		var frame struct {
			FrameType string `json:"frame_type"`
		}
		test.That(t, json.Unmarshal(raw, &frame), test.ShouldBeNil)
		models[name] = frame.FrameType == "model"
	}
	return models
}

// queryableAncestors is the frame's first non-model parent plus every `_origin` frame above it,
// stopping short of the world, whose poses `frames` already holds.
func queryableAncestors(name string, parents map[string]string, models map[string]bool) []string {
	ancestors := []string{}
	isImmediate := true
	for parent := parents[name]; parent != "" && parent != referenceframe.World; parent = parents[parent] {
		if models[parent] {
			continue
		}
		if isImmediate || strings.HasSuffix(parent, "_origin") {
			ancestors = append(ancestors, parent)
		}
		isImmediate = false
	}
	return ancestors
}

func partsJSON(t *testing.T, parts []*referenceframe.FrameSystemPart) []json.RawMessage {
	t.Helper()

	encoded := make([]json.RawMessage, 0, len(parts))
	for _, part := range parts {
		config, err := part.ToProtobuf()
		test.That(t, err, test.ShouldBeNil)

		raw, err := protojson.Marshal(config)
		test.That(t, err, test.ShouldBeNil)
		encoded = append(encoded, raw)
	}
	return encoded
}

func framePoses(
	t *testing.T, fs *referenceframe.FrameSystem, frames map[string]json.RawMessage, inputs map[string][]float64,
) map[string]goldenPose {
	t.Helper()

	linear := referenceframe.FrameSystemInputs(inputs).ToLinearInputs()

	poses := make(map[string]goldenPose, len(frames))
	for name := range frames {
		world, err := fs.Transform(linear, referenceframe.NewZeroPoseInFrame(name), referenceframe.World)
		test.That(t, err, test.ShouldBeNil)
		poses[name] = poseOf(world.(*referenceframe.PoseInFrame).Pose())
	}
	return poses
}

// geometryPoses is keyed by label, which RDK sets to the name of the frame that owns the geometry:
// `arm:upper_arm` for a model link, `cam_origin` for a part's configured geometry. A label the part
// config set is overwritten.
func geometryPoses(t *testing.T, fs *referenceframe.FrameSystem, inputs map[string][]float64) map[string]goldenPose {
	t.Helper()

	geometries, err := referenceframe.FrameSystemGeometries(fs, inputs)
	test.That(t, err, test.ShouldBeNil)

	poses := map[string]goldenPose{}
	for _, inFrame := range geometries {
		for _, geometry := range inFrame.Geometries() {
			_, duplicate := poses[geometry.Label()]
			test.That(t, duplicate, test.ShouldBeFalse)
			poses[geometry.Label()] = poseOf(geometry.Pose())
		}
	}
	return poses
}

func loadModel(t *testing.T, fixture, name string) referenceframe.Model {
	t.Helper()

	raw, err := os.ReadFile(filepath.Join("data", fixture))
	test.That(t, err, test.ShouldBeNil)

	model, err := referenceframe.UnmarshalModelJSON(raw, name)
	test.That(t, err, test.ShouldBeNil)
	return model
}

func box(t *testing.T, center spatialmath.Pose, dims r3.Vector, label string) spatialmath.Geometry {
	t.Helper()

	geometry, err := spatialmath.NewBox(center, dims, label)
	test.That(t, err, test.ShouldBeNil)
	return geometry
}

func sphere(t *testing.T, center spatialmath.Pose, radius float64, label string) spatialmath.Geometry {
	t.Helper()

	geometry, err := spatialmath.NewSphere(center, radius, label)
	test.That(t, err, test.ShouldBeNil)
	return geometry
}

func poseAt(x, y, z float64, orientation spatialmath.Orientation) spatialmath.Pose {
	return spatialmath.NewPose(r3.Vector{X: x, Y: y, Z: z}, orientation)
}

func sceneCases() []sceneCase {
	return []sceneCase{
		{
			name: "an xArm6 on a table, with a camera and a mimic gripper holding a tool on its end effector",
			parts: func(t *testing.T) []*referenceframe.FrameSystemPart {
				return []*referenceframe.FrameSystemPart{
					{
						FrameConfig: referenceframe.NewLinkInFrame(
							referenceframe.World,
							poseAt(500, -200, 0, &spatialmath.OrientationVectorDegrees{OZ: 1, Theta: 30}),
							"table",
							box(t, poseAt(0, 0, -10, nil), r3.Vector{X: 800, Y: 600, Z: 20}, ""),
						),
					},
					{
						FrameConfig: referenceframe.NewLinkInFrame(
							"table",
							poseAt(-100, 50, 0, &spatialmath.OrientationVectorDegrees{OZ: 1, Theta: -90}),
							"arm",
							nil,
						),
						ModelFrame: loadModel(t, "xarm6.json", "arm"),
					},
					{
						FrameConfig: referenceframe.NewLinkInFrame(
							"arm",
							poseAt(0, 60, 40, &spatialmath.OrientationVectorDegrees{OX: 1, Theta: 15}),
							"cam",
							sphere(t, poseAt(0, 0, 25, nil), 20, ""),
						),
					},
					{
						FrameConfig: referenceframe.NewLinkInFrame(
							"arm",
							poseAt(0, 0, 10, nil),
							"gripper",
							nil,
						),
						ModelFrame: loadModel(t, "test_mimic_gripper.json", "gripper"),
					},
					// The gripper declares `tcp` as its output frame, which is not the child of its last
					// joint in the walk. Only a part parented to the gripper can tell the two apart.
					{
						FrameConfig: referenceframe.NewLinkInFrame(
							"gripper",
							poseAt(0, 0, 15, &spatialmath.OrientationVectorDegrees{OY: 1, Theta: 45}),
							"tool",
							sphere(t, poseAt(0, 0, 5, nil), 8, ""),
						),
					},
				}
			},
		},
		{
			name: "a UR5e riding a gantry carriage",
			parts: func(t *testing.T) []*referenceframe.FrameSystemPart {
				return []*referenceframe.FrameSystemPart{
					{
						FrameConfig: referenceframe.NewLinkInFrame(
							referenceframe.World,
							poseAt(0, 0, 1200, &spatialmath.OrientationVectorDegrees{OZ: -1}),
							"gantry",
							nil,
						),
						ModelFrame: loadModel(t, "example_gantry.json", "gantry"),
					},
					{
						FrameConfig: referenceframe.NewLinkInFrame(
							"gantry",
							poseAt(0, 0, 30, nil),
							"ur",
							nil,
						),
						ModelFrame: loadModel(t, "ur5e.json", "ur"),
					},
				}
			},
		},
		{
			// The SO-101 names its joints "1" to "5" and orients every link with euler_angles, which
			// neither other arm does. Its `kinematics` keeps that encoding through ToProtobuf. The
			// angles are rounded (3.14159 for π), which leaves `base` and `tool` 2.65e-6 rad off the
			// -Z pole.
			name:     "an SO-101 mounted at an angle on a desk, with a camera on its end effector",
			nearPole: true,
			parts: func(t *testing.T) []*referenceframe.FrameSystemPart {
				return []*referenceframe.FrameSystemPart{
					{
						FrameConfig: referenceframe.NewLinkInFrame(
							referenceframe.World,
							poseAt(250, 120, 740, &spatialmath.OrientationVectorDegrees{OX: 0.2, OZ: 1, Theta: 120}),
							"so101",
							nil,
						),
						ModelFrame: loadModel(t, "so101.json", "so101"),
					},
					{
						FrameConfig: referenceframe.NewLinkInFrame(
							"so101",
							poseAt(15, 0, 30, &spatialmath.OrientationVectorDegrees{OY: -1, Theta: 60}),
							"wrist-cam",
							box(t, poseAt(0, 0, 10, nil), r3.Vector{X: 30, Y: 20, Z: 20}, ""),
						),
					},
				}
			},
		},
		{
			// The carriage carries a second collider in `geometries`, and the slide joint a collider of
			// its own. Both are frame-less in the marshaled frame system, so only their labels name them.
			name: "a gantry with a collider on its slide joint and two on its carriage",
			parts: func(t *testing.T) []*referenceframe.FrameSystemPart {
				return []*referenceframe.FrameSystemPart{
					{
						FrameConfig: referenceframe.NewLinkInFrame(
							referenceframe.World,
							poseAt(100, 200, 900, &spatialmath.OrientationVectorDegrees{OX: 1, Theta: 20}),
							"gantry",
							nil,
						),
						ModelFrame: loadModel(t, "multi_collider_gantry.json", "gantry"),
					},
				}
			},
		},
		{
			// Two prismatic joints, so a reader that maps a gantry's lengths onto the wrong axis puts
			// the carriage somewhere else. The lens is static under a static camera under a moving
			// carriage, so its pose depends on joints two parts up.
			name: "an XY gantry carrying a camera with a lens",
			parts: func(t *testing.T) []*referenceframe.FrameSystemPart {
				return []*referenceframe.FrameSystemPart{
					{
						FrameConfig: referenceframe.NewLinkInFrame(
							referenceframe.World,
							poseAt(-300, 100, 1500, &spatialmath.OrientationVectorDegrees{OZ: -1, Theta: 25}),
							"xy",
							nil,
						),
						ModelFrame: loadModel(t, "xy_gantry.json", "xy"),
					},
					{
						FrameConfig: referenceframe.NewLinkInFrame(
							"xy",
							poseAt(10, -15, 40, &spatialmath.OrientationVectorDegrees{OX: 1, Theta: 10}),
							"overhead-cam",
							box(t, poseAt(0, 0, 15, nil), r3.Vector{X: 40, Y: 40, Z: 30}, ""),
						),
					},
					{
						FrameConfig: referenceframe.NewLinkInFrame(
							"overhead-cam",
							poseAt(0, 0, 35, &spatialmath.OrientationVectorDegrees{OY: 1, Theta: 5}),
							"lens",
							sphere(t, poseAt(0, 0, 4, nil), 6, ""),
						),
					},
				}
			},
		},
		{
			// A remote part's frames arrive prefixed with its remote's name, so model nodes carry two
			// colons. The probe mounts on a named link inside the arm instead of on its end effector.
			name: "a UR5e from a remote part, with a probe on one of its links and a camera on its end effector",
			parts: func(t *testing.T) []*referenceframe.FrameSystemPart {
				return []*referenceframe.FrameSystemPart{
					{
						FrameConfig: referenceframe.NewLinkInFrame(
							referenceframe.World,
							poseAt(-400, 300, 0, &spatialmath.OrientationVectorDegrees{OZ: 1, Theta: -45}),
							"rover:ur",
							nil,
						),
						ModelFrame: loadModel(t, "ur5e.json", "rover:ur"),
					},
					{
						FrameConfig: referenceframe.NewLinkInFrame(
							"rover:ur",
							poseAt(0, 40, 20, nil),
							"rover:cam",
							box(t, poseAt(0, 0, 10, nil), r3.Vector{X: 25, Y: 25, Z: 20}, ""),
						),
					},
					{
						FrameConfig: referenceframe.NewLinkInFrame(
							"rover:ur:forearm_link",
							poseAt(120, 0, 60, &spatialmath.OrientationVectorDegrees{OY: -1, Theta: 30}),
							"probe",
							sphere(t, poseAt(0, 0, 0, nil), 10, ""),
						),
					},
				}
			},
		},
	}
}
