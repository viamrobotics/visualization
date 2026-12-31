import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three'

import type { FrameDescriptor, JointFrameDescriptor } from '#lib/motion/frameDescriptors.js'

import {
	computeJointPose,
	descriptorLocalPose,
	jointValueAt,
	type TrajectoryStep,
} from '#lib/motion/jointPose.js'

import type { Frame } from './closed-chain-ik/Frame.js'
import type { IkChain } from './solveIk.js'

import { Goal, Joint, Link, Solver } from './closed-chain-ik/index.js'
import { jointComponentsAbove } from './drivingComponent.js'
import { IK_ROTATION_TOLERANCE_DEG, IK_TRANSLATION_TOLERANCE_MM } from './ikTolerances.js'

/**
 * The seam's opaque `IkChain`, backed by a closed-chain-ik frame tree. This module is the only
 * importer of `./closed-chain-ik/`. Joint values cross it in the units `applyInputs` takes:
 * radians for a revolute joint, mm for a prismatic one, positional by `jointIndex`.
 */
export interface ClosedChainIk extends IkChain {
	/**
	 * Name of the frame `solveFromSeed` drives to the goal and reports as achieved: the descriptor
	 * marked `terminalOf` for this component, the frame children of the model attach to.
	 */
	readonly terminalFrame: string
}

/** One single-seed solve: the joints it settled on, and where they put the terminal frame. */
export interface SeedSolve {
	/** One value per solver joint, positional by `jointIndex`. Mimic joints are not listed. */
	joints: number[]
	/** The terminal frame's world matrix at `joints`, in meters. A fresh instance. */
	achieved: Matrix4
}

// Restated from the vendored `Joint.js`: its `.d.ts` declares `DOF` as an ambient `const enum`,
// which `verbatimModuleSyntax` refuses to read (TS2748).
// eslint-disable-next-line unicorn/no-unused-properties -- index map documents the vendored enum's full layout
const DOF = { X: 0, Y: 1, Z: 2, EX: 3, EY: 4, EZ: 5 } as const

const MM_TO_M = 0.001
const M_TO_MM = 1000

/**
 * Most solver passes one `solveFromSeed` runs. closed-chain-ik has no mimic joints, so each pass
 * holds every mimic at a fixed value, and the values are refreshed between passes.
 */
const MAX_SOLVE_ROUNDS = 60
/** Solver iterations within one pass. */
const SOLVER_ITERATIONS_PER_ROUND = 20
/**
 * The solver stops on its own once the closure error is under these, in meters and radians. Set
 * well under `ikTolerances.ts` so a converged solve does not sit at the edge of the residual gate.
 */
const SOLVER_TRANSLATION_CONVERGE_M = 1e-6
const SOLVER_ROTATION_CONVERGE_RAD = 1e-6
/**
 * A mimic held within this of its source's value, in radians or mm, counts as following it. Above
 * the solver's `Float32Array` rounding.
 */
const MIMIC_FOLLOW_TOLERANCE = 1e-6
/** Two mimic mismatches closer than this give no usable secant slope, in radians or mm. */
const MIN_SECANT_SPAN = 1e-12
/** A round that does not cut the closure error by this fraction of its best so far made no progress. */
const MIN_ROUND_IMPROVEMENT = 0.01
/**
 * Rounds in a row without progress before a solve stops. An unreachable goal times out every round,
 * so without this it would run all `MAX_SOLVE_ROUNDS`.
 */
const MAX_STALLED_ROUNDS = 1
/**
 * The same for a chain with mimic joints, whose descent can pause for a few rounds near a straight
 * arm and then go on to reach the goal.
 */
const MAX_STALLED_MIMIC_ROUNDS = 8

const TRANSLATION_TOLERANCE_M = IK_TRANSLATION_TOLERANCE_MM * MM_TO_M
const ROTATION_TOLERANCE_RAD = MathUtils.degToRad(IK_ROTATION_TOLERANCE_DEG)

// Restated from the vendored `ChainSolver.js`, for the same `const enum` reason as `DOF`.
// eslint-disable-next-line unicorn/no-unused-properties -- index map documents the vendored enum's full layout
const SOLVE_STATUS = { CONVERGED: 0, STALLED: 1, DIVERGED: 2, TIMEOUT: 3 } as const

const Z_AXIS = new Vector3(0, 0, 1)

const scratchMatrix = new Matrix4()
const scratchPosition = new Vector3()
const scratchQuaternion = new Quaternion()
const scratchScale = new Vector3()
const scratchAxis = new Vector3()
const scratchGoalPosition = new Vector3()
const scratchGoalRotation = new Quaternion()
const scratchTerminalPosition = new Vector3()
const scratchTerminalRotation = new Quaternion()

const ZERO_INPUTS: TrajectoryStep = {}

/** A descriptor joint the solver drives, and the closed-chain-ik joint carrying its one DoF. */
interface SolverJoint {
	descriptor: JointFrameDescriptor
	joint: Joint
}

/** A mimic descriptor joint, and the zero-DoF joint whose fixed transform follows its source. */
interface MimicJoint {
	descriptor: JointFrameDescriptor
	joint: Joint
}

/** Everything behind a `ClosedChainIk` that callers never see. */
interface ChainState {
	root: Link
	/** Sorted by `jointIndex`, so position in this array is the solver joint's column. */
	solverJoints: SolverJoint[]
	mimicJoints: MimicJoint[]
	/** The link whose world matrix is each descriptor frame's, keyed by descriptor name. */
	frames: Map<string, Link>
}

/** A built chain's state, plus the goal closed onto its terminal link and the solver over both. */
interface SolvableChainState extends ChainState {
	terminal: Link
	goal: Goal
	solver: Solver
}

const chainStates = new WeakMap<ClosedChainIk, SolvableChainState>()

const stateOf = (chain: ClosedChainIk): SolvableChainState => {
	const state = chainStates.get(chain)
	if (!state) throw new Error(`"${chain.componentName}" was not built by createClosedChainIk`)
	return state
}

const isOwnedBy = (descriptor: FrameDescriptor, componentName: string): boolean =>
	descriptor.kind === 'joint'
		? descriptor.componentName === componentName
		: descriptor.name.startsWith(`${componentName}:`)

const isSolverJoint = (descriptor: FrameDescriptor): descriptor is JointFrameDescriptor =>
	descriptor.kind === 'joint' && !descriptor.mimic

const isMetric = (descriptor: JointFrameDescriptor): boolean =>
	descriptor.motion === 'translational'

/** Converts a value from `applyInputs` units (radians or mm) to the solver's (radians or meters). */
const toSolverUnits = (descriptor: JointFrameDescriptor, value: number): number =>
	isMetric(descriptor) ? value * MM_TO_M : value

/** Converts a value from the solver's units (radians or meters) to `applyInputs` units. */
const fromSolverUnits = (descriptor: JointFrameDescriptor, value: number): number =>
	isMetric(descriptor) ? value * M_TO_MM : value

/** Converts a model limit from RDK units (degrees or mm) to `applyInputs` units. */
const limitToInputUnits = (descriptor: JointFrameDescriptor, limit: number): number =>
	isMetric(descriptor) ? limit : MathUtils.degToRad(limit)

/** Converts a model limit from RDK units (degrees or mm) to the solver's. Infinities pass through. */
const limitToSolverUnits = (descriptor: JointFrameDescriptor, limit: number): number =>
	isMetric(descriptor) ? limit * MM_TO_M : MathUtils.degToRad(limit)

/**
 * Writes the frame's local position and rotation, then flags it dirty. Bypasses `setPosition` and
 * `setQuaternion`, which ignore a change under 1e-5 and would leave a small mimic step unapplied.
 */
const setLocalTransform = (frame: Frame, position: Vector3, quaternion: Quaternion): void => {
	frame.position.set([position.x, position.y, position.z])
	frame.quaternion.set([quaternion.x, quaternion.y, quaternion.z, quaternion.w])
	frame.setMatrixNeedsUpdate()
}

const setLocalMatrix = (frame: Frame, matrix: Matrix4): void => {
	matrix.decompose(scratchPosition, scratchQuaternion, scratchScale)
	setLocalTransform(frame, scratchPosition, scratchQuaternion)
}

/**
 * The rotation `R` with `R · ẑ` along the joint's axis. `setFromUnitVectors` picks a fixed
 * perpendicular for an axis along −Z, so that case is an exact half turn rather than a degenerate cross product.
 */
const axisRotation = (descriptor: JointFrameDescriptor): Quaternion => {
	const { axis } = descriptor
	if (!axis || !Number.isFinite(axis.X) || !Number.isFinite(axis.Y) || !Number.isFinite(axis.Z)) {
		throw new Error(`joint "${descriptor.name}" has a missing or non-numeric axis`)
	}

	scratchAxis.set(axis.X, axis.Y, axis.Z)
	if (scratchAxis.lengthSq() === 0)
		throw new Error(`joint "${descriptor.name}" has a zero-length axis`)

	return new Quaternion().setFromUnitVectors(Z_AXIS, scratchAxis.normalize())
}

/** A zero-DoF joint under `parent` holding one link: the fixed pair every non-solver frame becomes. */
const attachFixedPair = (parent: Link): { joint: Joint; link: Link } => {
	const joint = new Joint()
	joint.clearDoF()
	parent.addChild(joint)

	const link = new Link()
	joint.addChild(link)
	return { joint, link }
}

/**
 * A solver joint becomes a joint rotated by `R`, with one `EZ` or `Z` DoF, holding a link rotated by
 * `R⁻¹`. `R · Rz(θ) · R⁻¹` is the rotation about the axis, so the link lands on the descriptor frame.
 */
const attachSolverJoint = (
	parent: Link,
	descriptor: JointFrameDescriptor
): SolverJoint & { link: Link } => {
	const joint = new Joint()
	joint.setDoF(isMetric(descriptor) ? DOF.Z : DOF.EZ)

	const rotation = axisRotation(descriptor)
	setLocalTransform(joint, scratchPosition.set(0, 0, 0), rotation)

	const { limits } = descriptor
	if (limits) {
		joint.setMinLimits(limitToSolverUnits(descriptor, limits.min))
		joint.setMaxLimits(limitToSolverUnits(descriptor, limits.max))
	}

	parent.addChild(joint)

	const link = new Link()
	setLocalTransform(link, scratchPosition.set(0, 0, 0), rotation.invert())
	joint.addChild(link)

	return { descriptor, joint, link }
}

/** The owned frames plus every ancestor of theirs up to `world`, by name. */
const chainFrameNames = (
	owned: readonly FrameDescriptor[],
	byName: ReadonlyMap<string, FrameDescriptor>
): Set<string> => {
	const names = new Set(owned.map((descriptor) => descriptor.name))
	for (const descriptor of owned) {
		let parent = byName.get(descriptor.parent)
		while (parent && !names.has(parent.name)) {
			names.add(parent.name)
			parent = byName.get(parent.parent)
		}
	}
	return names
}

/** Attaches `descriptor` under `parent`, recording component joints in `state`. Returns its link. */
const attachFrame = (
	state: ChainState,
	componentName: string,
	descriptor: FrameDescriptor,
	parent: Link
): Link => {
	const isComponentJoint = descriptor.kind === 'joint' && descriptor.componentName === componentName
	if (isComponentJoint && !descriptor.mimic) {
		const { link, ...solverJoint } = attachSolverJoint(parent, descriptor)
		state.solverJoints.push(solverJoint)
		return link
	}

	const { joint, link } = attachFixedPair(parent)
	if (isComponentJoint) state.mimicJoints.push({ descriptor, joint })
	else setLocalMatrix(link, descriptorLocalPose(descriptor, ZERO_INPUTS).toMatrix4(scratchMatrix))
	return link
}

/**
 * Builds the alternating link/joint tree. Frames outside the component, including another
 * component's joints, are fixed at their zero-input pose. A parent with no descriptor is the root.
 */
const buildFrameTree = (
	chainDescriptors: readonly FrameDescriptor[],
	componentName: string
): ChainState => {
	const byName = new Map(chainDescriptors.map((descriptor) => [descriptor.name, descriptor]))
	const root = new Link()
	root.name = 'world'

	const state: ChainState = { root, solverJoints: [], mimicJoints: [], frames: new Map() }
	const inProgress = new Set<string>()

	const linkFor = (name: string): Link => {
		const descriptor = byName.get(name)
		if (!descriptor) return root

		const existing = state.frames.get(name)
		if (existing) return existing

		if (inProgress.has(name)) throw new Error(`frame "${name}" is its own ancestor`)
		inProgress.add(name)

		const link = attachFrame(state, componentName, descriptor, linkFor(descriptor.parent))
		link.name = name
		state.frames.set(name, link)
		return link
	}

	for (const descriptor of chainDescriptors) linkFor(descriptor.name)
	state.solverJoints.sort(
		(earlier, later) => earlier.descriptor.jointIndex - later.descriptor.jointIndex
	)
	return state
}

/** Each mimic joint's value when it follows its source at `joints`, as `jointValueAt` gives it. */
const followedMimicValues = (
	state: ChainState,
	componentName: string,
	joints: readonly number[]
): number[] => {
	const step: TrajectoryStep = { [componentName]: [...joints] }
	return state.mimicJoints.map(({ descriptor }) => jointValueAt(descriptor, step))
}

/** Holds each mimic joint at its value in `mimicValues`, positional with `state.mimicJoints`. */
const poseMimicJoints = (state: ChainState, mimicValues: readonly number[]): void => {
	for (const [index, { descriptor, joint }] of state.mimicJoints.entries()) {
		const pose = computeJointPose(descriptor, mimicValues[index] ?? 0)
		setLocalMatrix(joint, pose.toMatrix4(scratchMatrix))
	}
}

/** Poses solver joints at `joints` and each mimic joint from its source, as `jointValueAt` does. */
const poseChain = (state: ChainState, componentName: string, joints: readonly number[]): void => {
	for (const { descriptor, joint } of state.solverJoints) {
		joint.setDoFValues(toSolverUnits(descriptor, joints[descriptor.jointIndex] ?? 0))
	}
	poseMimicJoints(state, followedMimicValues(state, componentName, joints))
}

/** The link's world matrix as a fresh three.js matrix, in meters. */
const worldMatrixOf = (link: Link): Matrix4 => {
	link.updateMatrixWorld()
	return new Matrix4().fromArray(link.matrixWorld)
}

/**
 * The solver joint's value in `applyInputs` units, clamped to the model limits in double precision.
 * The solver stores values and limits as `Float32Array`, so its own clamp can sit a rounding step
 * past a limit.
 */
const solverJointValue = ({ descriptor, joint }: SolverJoint): number => {
	const value = fromSolverUnits(
		descriptor,
		Number(joint.getDoFValue(isMetric(descriptor) ? DOF.Z : DOF.EZ))
	)
	const { limits } = descriptor
	if (!limits) return value
	return MathUtils.clamp(
		value,
		limitToInputUnits(descriptor, limits.min),
		limitToInputUnits(descriptor, limits.max)
	)
}

const solverJointValues = (state: ChainState): number[] =>
	state.solverJoints.map((solverJoint) => solverJointValue(solverJoint))

/** A mimic joint's held values, and how far each sits from its source's, after one solver pass. */
interface MimicRound {
	held: number[]
	mismatch: number[]
}

/**
 * The mimic values to hold next. A secant step on each mimic's mismatch, falling back to its
 * source's value. Holding a mimic at its source's value alone can oscillate without settling, as
 * on a mimic mid-chain with multiplier −1.
 */
const nextMimicValues = (current: MimicRound, previous: MimicRound | undefined): number[] =>
	current.held.map((held, index) => {
		const mismatch = current.mismatch[index] ?? 0
		const previousHeld = previous?.held[index]
		const previousMismatch = previous?.mismatch[index]
		if (previousHeld === undefined || previousMismatch === undefined) return held - mismatch

		const span = mismatch - previousMismatch
		if (Math.abs(span) < MIN_SECANT_SPAN) return held - mismatch
		return held - (mismatch * (held - previousHeld)) / span
	})

const isFollowing = ({ mismatch }: MimicRound): boolean =>
	mismatch.every((value) => Math.abs(value) <= MIMIC_FOLLOW_TOLERANCE)

/** A goal closed onto `terminal`, and a solver over the chain configured for this module's units. */
const attachSolver = (root: Link, terminal: Link): { goal: Goal; solver: Solver } => {
	const goal = new Goal()
	goal.makeClosure(terminal)

	const solver = new Solver(root)
	solver.maxIterations = SOLVER_ITERATIONS_PER_ROUND
	solver.translationConvergeThreshold = SOLVER_TRANSLATION_CONVERGE_M
	solver.rotationConvergeThreshold = SOLVER_ROTATION_CONVERGE_RAD
	return { goal, solver }
}

/**
 * Build the frame tree for `componentName` from the world root, through every frame the component
 * owns, in meters and radians. The chain ends at `endFrame` when given, such as a camera mounted on
 * the arm, and otherwise at the descriptor with `terminalOf === componentName`. Returns `undefined`
 * when the component has no non-mimic joint, when that end frame is missing, or when `endFrame` is
 * not moved by the component's joints. There is no fallback terminal.
 *
 * A component owns its joints by `componentName` and its static frames by the `${componentName}:`
 * name prefix. Their ancestors are included as fixed frames. Joint limits are applied from
 * `descriptor.limits`, and a side without one stays unbounded.
 */
export const createClosedChainIk = (
	descriptors: readonly FrameDescriptor[],
	componentName: string,
	endFrame?: string
): ClosedChainIk | undefined => {
	const owned = descriptors.filter((descriptor) => isOwnedBy(descriptor, componentName))
	if (owned.every((descriptor) => !isSolverJoint(descriptor))) return undefined

	const terminal =
		endFrame === undefined
			? descriptors.find((descriptor) => descriptor.terminalOf === componentName)
			: descriptors.find((descriptor) => descriptor.name === endFrame)
	if (!terminal) return undefined
	if (
		endFrame !== undefined &&
		!jointComponentsAbove(descriptors, endFrame).includes(componentName)
	) {
		return undefined
	}

	const names = chainFrameNames(
		owned.includes(terminal) ? owned : [...owned, terminal],
		new Map(descriptors.map((descriptor) => [descriptor.name, descriptor]))
	)
	const state = buildFrameTree(
		descriptors.filter((descriptor) => names.has(descriptor.name)),
		componentName
	)
	poseChain(state, componentName, [])

	const terminalLink = state.frames.get(terminal.name)
	if (!terminalLink) return undefined

	const chain: ClosedChainIk = {
		componentName,
		jointCount: state.solverJoints.length,
		terminalFrame: terminal.name,
	}
	chainStates.set(chain, {
		...state,
		terminal: terminalLink,
		...attachSolver(state.root, terminalLink),
	})
	return chain
}

/**
 * Pose the chain at `joints`, mimic joints set from their sources, and return the world matrix of
 * every frame in the chain, keyed by descriptor name, in meters. Fresh instances.
 *
 * A value outside its joint's limits is clamped to the limit, as the solver would hold it.
 */
export const frameMatricesAt = (
	chain: ClosedChainIk,
	joints: readonly number[]
): Map<string, Matrix4> => {
	const state = stateOf(chain)
	poseChain(state, chain.componentName, joints)

	const matrices = new Map<string, Matrix4>()
	for (const [name, link] of state.frames) matrices.set(name, worldMatrixOf(link))
	return matrices
}

/**
 * How far the terminal sits from the goal in `scratchGoalPosition` and `scratchGoalRotation`, each
 * part in multiples of its `ikTolerances.ts` tolerance, summed.
 */
const closureScore = (state: SolvableChainState): number => {
	state.terminal.updateMatrixWorld()
	scratchMatrix
		.fromArray(state.terminal.matrixWorld)
		.decompose(scratchTerminalPosition, scratchTerminalRotation, scratchScale)
	return (
		scratchTerminalPosition.distanceTo(scratchGoalPosition) / TRANSLATION_TOLERANCE_M +
		scratchTerminalRotation.angleTo(scratchGoalRotation) / ROTATION_TOLERANCE_RAD
	)
}

const isImprovement = (value: number, best: number): boolean =>
	value < best * (1 - MIN_ROUND_IMPROVEMENT)

/**
 * Runs the solver in bounded rounds until the closure error stops improving: `MAX_STALLED_ROUNDS`
 * rounds in a row without a `MIN_ROUND_IMPROVEMENT` gain, or the rounds run out. For a chain with
 * no mimic joints, where every round only continues the same descent.
 */
const solveUntilStalled = (state: SolvableChainState): void => {
	let bestClosure = Number.POSITIVE_INFINITY
	let stalledRounds = 0

	for (let round = 0; round < MAX_SOLVE_ROUNDS; round++) {
		const statuses = state.solver.solve()
		if (statuses.every((status) => Number(status) !== SOLVE_STATUS.TIMEOUT)) return

		const closure = closureScore(state)
		stalledRounds = isImprovement(closure, bestClosure) ? 0 : stalledRounds + 1
		bestClosure = Math.min(bestClosure, closure)
		if (stalledRounds >= MAX_STALLED_ROUNDS) return
	}
}

/**
 * Runs the solver in bounded rounds, holding mimic joints fixed within a round and moving them
 * toward their sources between rounds, until they follow or the rounds run out. The secant step can
 * go several rounds without a gain and still settle, so only rounds that keep the mimics held, which
 * continue one descent, count as stalled.
 */
const settleMimicJoints = (state: SolvableChainState, componentName: string): void => {
	let held = followedMimicValues(state, componentName, solverJointValues(state))
	let previous: MimicRound | undefined
	let bestClosure = Number.POSITIVE_INFINITY
	let stalledRounds = 0

	for (let round = 0; round < MAX_SOLVE_ROUNDS; round++) {
		poseMimicJoints(state, held)
		const statuses = state.solver.solve()
		// A pass cut off mid-solve has not reached its own minimum yet, so keep the mimics held.
		if (statuses.some((status) => Number(status) === SOLVE_STATUS.TIMEOUT)) {
			const closure = closureScore(state)
			stalledRounds = isImprovement(closure, bestClosure) ? 0 : stalledRounds + 1
			bestClosure = Math.min(bestClosure, closure)
			if (stalledRounds >= MAX_STALLED_MIMIC_ROUNDS) return
			continue
		}

		const followed = followedMimicValues(state, componentName, solverJointValues(state))
		const current = { held, mismatch: held.map((value, index) => value - (followed[index] ?? 0)) }
		if (isFollowing(current)) return

		held = nextMimicValues(current, previous)
		previous = current
		bestClosure = Number.POSITIVE_INFINITY
		stalledRounds = 0
	}
}

/**
 * One solve from one seed toward `goal`, a world matrix in meters for the terminal frame. Returned
 * joints respect each joint's limits. Never throws on an unreachable goal.
 */
export const solveFromSeed = (
	chain: ClosedChainIk,
	goal: Matrix4,
	seed: readonly number[]
): SeedSolve => {
	const state = stateOf(chain)
	goal.decompose(scratchGoalPosition, scratchGoalRotation, scratchScale)
	setLocalTransform(state.goal, scratchGoalPosition, scratchGoalRotation)

	poseChain(
		state,
		chain.componentName,
		state.solverJoints.map(({ descriptor }) => seed[descriptor.jointIndex] ?? 0)
	)
	if (state.mimicJoints.length === 0) solveUntilStalled(state)
	else settleMimicJoints(state, chain.componentName)

	const joints = solverJointValues(state)
	poseChain(state, chain.componentName, joints)
	return { joints, achieved: worldMatrixOf(state.terminal) }
}
