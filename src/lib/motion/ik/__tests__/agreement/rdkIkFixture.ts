/**
 * The JSON `cmd/ik-fixtures` writes to `__fixtures__/rdk-ik-cases.json`. The Go generator and the
 * agreement spec both follow this shape. Every pose is the model's terminal frame in the world
 * frame, with the model attached at the world origin, as `rdkModelPlan` attaches it.
 */
export interface RdkIkFixture {
	/** The `go.viam.com/rdk` module version the generator ran against, such as `v1.17.0`. */
	rdkVersion: string
	/** The Go name of the metric `SolveOnce` minimized, such as `ik.NewSquaredNormMetric`. */
	metric: string
	cases: RdkIkCase[]
}

/** Which fixture model a case loads, by its file name in the MotionPlanReplayer fixtures. */
export type RdkIkModelFile =
	| 'rdk-mimic-serial-model.json'
	| 'rdk-mimic-gripper-model.json'
	| 'rdk-xarm6-model.json'
	| 'rdk-ur5e-model.json'

/**
 * How a case's goal was drawn. `fk-random` is forward kinematics of in-limit joints from the
 * generator's fixed RNG seed. `near-limit` is forward kinematics of joints within a few percent
 * of a limit. `large-reorientation` turns an `fk-random` goal by a large rotation, so it may be
 * unreachable.
 */
export type RdkIkGoalCategory = 'fk-random' | 'near-limit' | 'large-reorientation'

/** `zero` seeds every joint at 0. `perturbed` offsets the zero seed by the generator's fixed step, clamped to limits. */
export type RdkIkSeedKind = 'zero' | 'perturbed'

export interface RdkIkGoal {
	positionMm: { x: number; y: number; z: number }
	/** Unit quaternion, real part first, as RDK's `quat.Number{Real, Imag, Jmag, Kmag}`. */
	quaternion: { w: number; x: number; y: number; z: number }
}

/** What one `SolveOnce` call returned for a case. A failed solve stays in the fixture. */
export type RdkIkOutcome =
	{ status: 'solved'; joints: number[]; cost: number } | { status: 'failed'; error: string }

export interface RdkIkCase {
	/** Stable across regenerations: `<model name>/<category>/<goal index>/<seed kind>`. */
	id: string
	model: RdkIkModelFile
	/** The model's `name`, which is the component name `buildIkChain` takes. */
	componentName: string
	category: RdkIkGoalCategory
	seedKind: RdkIkSeedKind
	/**
	 * One value per non-mimic joint, in the order RDK's model lists its DoF: radians for
	 * revolute joints, mm for prismatic. Same units as `IkResult.joints`.
	 */
	seed: number[]
	goal: RdkIkGoal
	rdk: RdkIkOutcome
}
