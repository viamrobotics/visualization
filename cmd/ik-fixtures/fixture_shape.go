package main

// rdkIkFixture is the whole file the agreement spec reads. It and the types below mirror
// RdkIkFixture in src/lib/motion/ik/__tests__/agreement/rdkIkFixture.ts field for field.
type rdkIkFixture struct {
	RdkVersion string      `json:"rdkVersion"`
	Metric     string      `json:"metric"`
	Cases      []rdkIkCase `json:"cases"`
}

// rdkIkCase is one SolveOnce call: a model, a seed, a goal, and what RDK returned.
type rdkIkCase struct {
	ID            string       `json:"id"`
	Model         string       `json:"model"`
	ComponentName string       `json:"componentName"`
	Category      string       `json:"category"`
	SeedKind      string       `json:"seedKind"`
	Seed          []float64    `json:"seed"`
	Goal          rdkIkGoal    `json:"goal"`
	Rdk           rdkIkOutcome `json:"rdk"`
}

// rdkIkGoal is the terminal frame's pose in world: position in mm, quaternion real part first.
type rdkIkGoal struct {
	PositionMm rdkIkVector     `json:"positionMm"`
	Quaternion rdkIkQuaternion `json:"quaternion"`
}

type rdkIkVector struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
	Z float64 `json:"z"`
}

type rdkIkQuaternion struct {
	W float64 `json:"w"`
	X float64 `json:"x"`
	Y float64 `json:"y"`
	Z float64 `json:"z"`
}

// rdkIkOutcome is what one SolveOnce call returned: rdkIkSolved or rdkIkFailed.
type rdkIkOutcome interface {
	isRdkIkOutcome()
}

// rdkIkSolved is the outcome of a SolveOnce call that returned joints.
type rdkIkSolved struct {
	Status string    `json:"status"`
	Joints []float64 `json:"joints"`
	Cost   float64   `json:"cost"`
}

// rdkIkFailed is the outcome of a SolveOnce call that returned an error.
type rdkIkFailed struct {
	Status string `json:"status"`
	Error  string `json:"error"`
}

func (rdkIkSolved) isRdkIkOutcome() {}
func (rdkIkFailed) isRdkIkOutcome() {}

const (
	statusSolved = "solved"
	statusFailed = "failed"

	categoryForwardKinematicsRandom = "fk-random"
	categoryNearLimit               = "near-limit"
	categoryLargeReorientation      = "large-reorientation"

	seedKindZero      = "zero"
	seedKindPerturbed = "perturbed"
)
