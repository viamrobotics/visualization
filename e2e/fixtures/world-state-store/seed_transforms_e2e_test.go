package worldstatestore

import (
	"fmt"
	"os"
	"path/filepath"

	"github.com/golang/geo/r3"
	"github.com/viamrobotics/visualization/draw"
	commonpb "go.viam.com/api/common/v1"
	"go.viam.com/rdk/pointcloud"
	"go.viam.com/rdk/spatialmath"
)

// clientDataDir is the repo's client/data, relative to this package, where `go test` runs.
var clientDataDir = filepath.Join("..", "..", "..", "client", "data")

// seedTransforms returns the scene world-state-store.test.ts expects on load: one transform per
// geometry kind, plus a sphere that shows its axes helper.
func seedTransforms() ([]*commonpb.Transform, error) {
	builders := []func() (*commonpb.Transform, error){
		seedBox, seedSphere, seedCapsule, seedPointCloud, seedMesh, seedAxesHelper,
	}
	transforms := make([]*commonpb.Transform, 0, len(builders))
	for _, build := range builders {
		transform, err := build()
		if err != nil {
			return nil, err
		}
		transforms = append(transforms, transform)
	}
	return transforms, nil
}

// drawGeometry draws a seed geometry at `position` with no axes helper.
func drawGeometry(geometry spatialmath.Geometry, color string, position r3.Vector) (*commonpb.Transform, error) {
	drawn, err := draw.NewDrawnGeometry(geometry, draw.WithGeometryColor(draw.ColorFromName(color)))
	if err != nil {
		return nil, err
	}
	return drawn.Draw(geometry.Label(),
		draw.WithPose(spatialmath.NewPoseFromPoint(position)),
		draw.WithAxesHelper(false),
	)
}

func seedBox() (*commonpb.Transform, error) {
	box, err := spatialmath.NewBox(spatialmath.NewZeroPose(), r3.Vector{X: 300, Y: 300, Z: 300}, "test-box")
	if err != nil {
		return nil, err
	}
	return drawGeometry(box, "dodgerblue", r3.Vector{X: 600})
}

func seedSphere() (*commonpb.Transform, error) {
	sphere, err := spatialmath.NewSphere(spatialmath.NewZeroPose(), 200, "test-sphere")
	if err != nil {
		return nil, err
	}
	return drawGeometry(sphere, "limegreen", r3.Vector{X: -600})
}

func seedCapsule() (*commonpb.Transform, error) {
	capsule, err := spatialmath.NewCapsule(spatialmath.NewZeroPose(), 75, 400, "test-capsule")
	if err != nil {
		return nil, err
	}
	return drawGeometry(capsule, "darkorchid", r3.Vector{Y: 600})
}

func seedPointCloud() (*commonpb.Transform, error) {
	pcdFile, err := os.Open(filepath.Join(clientDataDir, "simple.pcd"))
	if err != nil {
		return nil, fmt.Errorf("opening simple.pcd: %w", err)
	}
	defer pcdFile.Close()

	cloud, err := pointcloud.ReadPCD(pcdFile, pointcloud.BasicType)
	if err != nil {
		return nil, fmt.Errorf("reading simple.pcd: %w", err)
	}
	drawn, err := draw.NewDrawnPointCloud(cloud, draw.WithSinglePointCloudColor(draw.ColorFromName("orange")))
	if err != nil {
		return nil, err
	}
	return drawn.Draw("test-pointcloud",
		draw.WithPose(spatialmath.NewPoseFromPoint(r3.Vector{Y: -600})),
		draw.WithAxesHelper(false),
	)
}

// seedMesh builds its transform by hand so the store holds the PLY bytes exactly as they are on disk.
func seedMesh() (*commonpb.Transform, error) {
	plyData, err := os.ReadFile(filepath.Join(clientDataDir, "lod_100.ply"))
	if err != nil {
		return nil, fmt.Errorf("reading lod_100.ply: %w", err)
	}
	config := draw.NewDrawConfig("test-mesh",
		draw.WithPose(spatialmath.NewPoseFromPoint(r3.Vector{Z: 600})),
		draw.WithAxesHelper(false),
	)
	return &commonpb.Transform{
		Uuid:           config.UUID,
		ReferenceFrame: config.Name,
		PoseInObserverFrame: &commonpb.PoseInFrame{
			ReferenceFrame: config.Parent,
			Pose:           spatialmath.PoseToProtobuf(config.Pose),
		},
		PhysicalObject: &commonpb.Geometry{
			GeometryType: &commonpb.Geometry_Mesh{
				Mesh: &commonpb.Mesh{ContentType: "ply", Mesh: plyData},
			},
		},
		Metadata: draw.MetadataToStruct(draw.NewMetadata(draw.WithMetadataColors(draw.ColorFromName("tomato")))),
	}, nil
}

func seedAxesHelper() (*commonpb.Transform, error) {
	sphere, err := spatialmath.NewSphere(spatialmath.NewZeroPose(), 30, "test-axes-helper")
	if err != nil {
		return nil, err
	}
	drawn, err := draw.NewDrawnGeometry(sphere, draw.WithGeometryColor(draw.ColorFromName("gold")))
	if err != nil {
		return nil, err
	}
	return drawn.Draw("test-axes-helper",
		draw.WithPose(spatialmath.NewPoseFromPoint(r3.Vector{Z: -400})),
		draw.WithAxesHelper(true),
	)
}
