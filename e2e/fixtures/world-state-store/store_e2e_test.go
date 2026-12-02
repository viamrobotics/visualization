package worldstatestore

import (
	"fmt"
	"testing"

	"github.com/golang/geo/r3"
	"github.com/viamrobotics/visualization/draw"
	commonpb "go.viam.com/api/common/v1"
	"go.viam.com/rdk/pointcloud"
	"go.viam.com/rdk/spatialmath"
	"go.viam.com/test"
)

const updatingPointCloudName = "updating-pointcloud"

var (
	turquoise = draw.Color{R: 72, G: 209, B: 204, A: 255}
	magenta   = draw.Color{R: 255, G: 0, B: 255, A: 255}
)

func TestSeedTransforms(t *testing.T) {
	ws := getWSClient(t)
	transforms, err := seedTransforms()
	test.That(t, err, test.ShouldBeNil)
	putTransforms(t, ws, transforms...)
}

// coralBox draws a 200mm coral box 300mm above the world origin.
func coralBox(t *testing.T, name string) *commonpb.Transform {
	t.Helper()
	box, err := spatialmath.NewBox(spatialmath.NewZeroPose(), r3.Vector{X: 200, Y: 200, Z: 200}, name)
	test.That(t, err, test.ShouldBeNil)

	drawn, err := draw.NewDrawnGeometry(box, draw.WithGeometryColor(draw.ColorFromName("coral")))
	test.That(t, err, test.ShouldBeNil)

	transform, err := drawn.Draw(name, draw.WithPose(spatialmath.NewPoseFromPoint(r3.Vector{Z: 300})))
	test.That(t, err, test.ShouldBeNil)
	return transform
}

func TestTransformUpdate(t *testing.T) {
	ws := getWSClient(t)
	const name = "dynamic-sphere"

	t.Run("AddTransform", func(t *testing.T) {
		putTransforms(t, ws, coralBox(t, name))
	})

	t.Run("MoveTransform", func(t *testing.T) {
		updatePose(t, ws, name, func(pose *commonpb.Pose) {
			pose.X, pose.Y, pose.Z = -300, 0, 300
		})
	})

	t.Run("RotateTransform", func(t *testing.T) {
		updatePose(t, ws, name, func(pose *commonpb.Pose) {
			pose.OX, pose.OY, pose.OZ, pose.Theta = 1, 0, 0, 45
		})
	})

	t.Run("UpdateColor", func(t *testing.T) {
		updateMetadata(t, ws, name, func(metadata *draw.Metadata) {
			alpha := draw.DefaultOpacity
			if len(metadata.Colors) > 0 {
				alpha = metadata.Colors[0].A
			}
			metadata.SetColors([]draw.Color{{R: 30, G: 144, B: 255, A: alpha}})
		})
	})

	t.Run("UpdateOpacity", func(t *testing.T) {
		updateMetadata(t, ws, name, func(metadata *draw.Metadata) {
			for i := range metadata.Colors {
				metadata.Colors[i].A = 96
			}
		})
	})

	t.Run("ToggleAxesHelper", func(t *testing.T) {
		updateMetadata(t, ws, name, func(metadata *draw.Metadata) {
			metadata.SetShowAxesHelper(false)
		})
	})

	t.Run("ToggleInvisibility", func(t *testing.T) {
		updateMetadata(t, ws, name, func(metadata *draw.Metadata) {
			metadata.SetInvisible(true)
		})
	})

	t.Run("Cleanup", func(t *testing.T) {
		removeTransform(t, ws, name)
	})
}

func TestTransformRemoval(t *testing.T) {
	ws := getWSClient(t)
	const name = "removable-sphere"

	t.Run("AddTransform", func(t *testing.T) {
		putTransforms(t, ws, coralBox(t, name))
	})

	t.Run("RemoveTransform", func(t *testing.T) {
		removeTransform(t, ws, name)
	})
}

func TestPointCloudUpdate(t *testing.T) {
	ws := getWSClient(t)

	t.Run("AddPointCloud", func(t *testing.T) {
		cloud, err := makeGrid(10, 10, 20.0, 0)
		test.That(t, err, test.ShouldBeNil)

		drawn, err := draw.NewDrawnPointCloud(cloud, draw.WithSinglePointCloudColor(turquoise))
		test.That(t, err, test.ShouldBeNil)

		transform, err := drawn.Draw(updatingPointCloudName,
			draw.WithPose(spatialmath.NewPoseFromPoint(r3.Vector{X: 1000, Y: 1000})),
			draw.WithAxesHelper(false),
		)
		test.That(t, err, test.ShouldBeNil)
		putTransforms(t, ws, transform)
	})

	// Stacks a second grid on the first and recolors the whole cloud.
	t.Run("UpdatePointCloud", func(t *testing.T) {
		merged := pointcloud.NewBasicPointCloud(200)
		test.That(t, appendGrid(merged, 10, 10, 20.0, 0), test.ShouldBeNil)
		test.That(t, appendGrid(merged, 10, 10, 20.0, 100), test.ShouldBeNil)

		drawn, err := draw.NewDrawnPointCloud(merged, draw.WithSinglePointCloudColor(magenta))
		test.That(t, err, test.ShouldBeNil)

		drafted, err := drawn.Draw(updatingPointCloudName, draw.WithAxesHelper(false))
		test.That(t, err, test.ShouldBeNil)

		updateTransform(t, ws, &commonpb.Transform{
			Uuid:           uuidFor(updatingPointCloudName),
			PhysicalObject: drafted.GetPhysicalObject(),
			Metadata:       drafted.GetMetadata(),
		}, "physical_object", "metadata")
	})

	t.Run("Cleanup", func(t *testing.T) {
		removeTransform(t, ws, updatingPointCloudName)
	})
}

// makeGrid returns a flat rows x cols grid of points at the given Z offset.
func makeGrid(rows, cols int, spacing, z float64) (pointcloud.PointCloud, error) {
	cloud := pointcloud.NewBasicPointCloud(rows * cols)
	if err := appendGrid(cloud, rows, cols, spacing, z); err != nil {
		return nil, err
	}
	return cloud, nil
}

// appendGrid adds a rows x cols grid of points, centered on the origin in X and Y.
func appendGrid(cloud pointcloud.PointCloud, rows, cols int, spacing, z float64) error {
	xOffset := float64(cols-1) * spacing / 2
	yOffset := float64(rows-1) * spacing / 2
	for row := range rows {
		for col := range cols {
			point := r3.Vector{
				X: float64(col)*spacing - xOffset,
				Y: float64(row)*spacing - yOffset,
				Z: z,
			}
			if err := cloud.Set(point, pointcloud.NewBasicData()); err != nil {
				return fmt.Errorf("setting grid point: %w", err)
			}
		}
	}
	return nil
}
