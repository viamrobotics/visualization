package worldstatestore

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"os"
	"testing"

	"github.com/viamrobotics/visualization/draw"
	commonpb "go.viam.com/api/common/v1"
	"go.viam.com/rdk/logging"
	robotclient "go.viam.com/rdk/robot/client"
	"go.viam.com/rdk/services/worldstatestore"
	"go.viam.com/test"
	"go.viam.com/utils/rpc"
	"google.golang.org/protobuf/encoding/protojson"
)

// storeName is the name the robot config in world-state-store.test.ts gives RDK's builtin store.
const storeName = "world-state-store"

func connectRobot(t *testing.T) *robotclient.RobotClient {
	t.Helper()

	host := os.Getenv("VIAM_E2E_HOST")
	apiKeyID := os.Getenv("VIAM_E2E_API_KEY_ID")
	apiKey := os.Getenv("VIAM_E2E_API_KEY")

	if host == "" || apiKeyID == "" || apiKey == "" {
		t.Fatal("Missing VIAM_E2E_HOST, VIAM_E2E_API_KEY_ID, or VIAM_E2E_API_KEY")
	}

	logger := logging.NewDebugLogger("wss-e2e-test")
	robot, err := robotclient.New(
		context.Background(),
		host,
		logger,
		robotclient.WithDialOptions(rpc.WithEntityCredentials(
			apiKeyID,
			rpc.Credentials{
				Type:    rpc.CredentialsTypeAPIKey,
				Payload: apiKey,
			},
		)),
	)
	test.That(t, err, test.ShouldBeNil)
	t.Cleanup(func() { robot.Close(context.Background()) })
	return robot
}

func getWSClient(t *testing.T) worldstatestore.Service {
	t.Helper()
	robot := connectRobot(t)
	ws, err := worldstatestore.FromProvider(robot, storeName)
	test.That(t, err, test.ShouldBeNil)
	return ws
}

// uuidFor returns the uuid draw derives for a transform drawn under `name` in the world frame.
// Each `go test -run` is its own process, so a subtest finds what an earlier one added by name.
func uuidFor(name string) []byte {
	return draw.NewDrawConfig(name).UUID
}

func encodedUUID(name string) string {
	return base64.StdEncoding.EncodeToString(uuidFor(name))
}

// transformJSON returns a transform in the proto JSON form the builtin store's DoCommands take.
func transformJSON(t *testing.T, transform *commonpb.Transform) map[string]any {
	t.Helper()
	encoded, err := protojson.Marshal(transform)
	test.That(t, err, test.ShouldBeNil)

	var decoded map[string]any
	test.That(t, json.Unmarshal(encoded, &decoded), test.ShouldBeNil)
	return decoded
}

// putTransforms adds transforms to the store, replacing any it already holds under the same uuid.
// The builtin store refuses to add a uuid twice, and a retried test would otherwise fail on its own leftovers.
func putTransforms(t *testing.T, ws worldstatestore.Service, transforms ...*commonpb.Transform) {
	t.Helper()
	ctx := context.Background()

	stored, err := ws.ListUUIDs(ctx, nil)
	test.That(t, err, test.ShouldBeNil)
	isStored := make(map[string]bool, len(stored))
	for _, uuid := range stored {
		isStored[string(uuid)] = true
	}

	removals := make([]any, 0)
	additions := make([]any, 0, len(transforms))
	for _, transform := range transforms {
		if isStored[string(transform.GetUuid())] {
			removals = append(removals, map[string]any{
				"uuid": base64.StdEncoding.EncodeToString(transform.GetUuid()),
			})
		}
		additions = append(additions, transformJSON(t, transform))
	}

	// The store applies remove before add within one call, so this replaces atomically.
	cmd := map[string]any{"add": additions}
	if len(removals) > 0 {
		cmd["remove"] = removals
	}
	_, err = ws.DoCommand(ctx, cmd)
	test.That(t, err, test.ShouldBeNil)
}

// updateTransform sets the fields `paths` name on the stored transform with patch's uuid.
// A named field that patch leaves unset is cleared.
func updateTransform(t *testing.T, ws worldstatestore.Service, patch *commonpb.Transform, paths ...string) {
	t.Helper()

	updatedFields := make([]any, 0, len(paths))
	for _, path := range paths {
		updatedFields = append(updatedFields, path)
	}
	item := transformJSON(t, patch)
	item["updatedFields"] = updatedFields

	_, err := ws.DoCommand(context.Background(), map[string]any{"update": []any{item}})
	test.That(t, err, test.ShouldBeNil)
}

func removeTransform(t *testing.T, ws worldstatestore.Service, name string) {
	t.Helper()
	_, err := ws.DoCommand(context.Background(), map[string]any{
		"remove": []any{map[string]any{"uuid": encodedUUID(name)}},
	})
	test.That(t, err, test.ShouldBeNil)
}

func getTransform(t *testing.T, ws worldstatestore.Service, name string) *commonpb.Transform {
	t.Helper()
	transform, err := ws.GetTransform(context.Background(), uuidFor(name), nil)
	test.That(t, err, test.ShouldBeNil)
	return transform
}

// updatePose replaces the stored transform's pose with what `change` makes of it.
func updatePose(t *testing.T, ws worldstatestore.Service, name string, change func(pose *commonpb.Pose)) {
	t.Helper()
	current := getTransform(t, ws, name)
	pose := current.GetPoseInObserverFrame().GetPose()
	change(pose)

	updateTransform(t, ws, &commonpb.Transform{
		Uuid:                current.GetUuid(),
		PoseInObserverFrame: &commonpb.PoseInFrame{Pose: pose},
	}, "pose_in_observer_frame.pose")
}

// updateMetadata replaces the stored transform's metadata with what `change` makes of it.
// Metadata is a protobuf Struct, which the store replaces whole, so this reads it first.
func updateMetadata(t *testing.T, ws worldstatestore.Service, name string, change func(metadata *draw.Metadata)) {
	t.Helper()
	current := getTransform(t, ws, name)
	metadata, err := draw.StructToMetadata(current.GetMetadata())
	test.That(t, err, test.ShouldBeNil)
	change(&metadata)

	updateTransform(t, ws, &commonpb.Transform{
		Uuid:     current.GetUuid(),
		Metadata: draw.MetadataToStruct(metadata),
	}, "metadata")
}
