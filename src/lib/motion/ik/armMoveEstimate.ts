import { commonApi, robotApi } from '@viamrobotics/sdk'
import { MathUtils, type Matrix4 } from 'three'

import { Pose, type PosePatch } from '#lib/math/index.js'
import { armInputsFromJointPositions } from '#lib/motion/armInputsFromJointPositions.js'
import { buildFrameDescriptors, type FrameDescriptor } from '#lib/motion/frameDescriptors.js'
import { frameSystemToPlanFrames } from '#lib/motion/frameSystemToPlanFrames.js'
import { computeFrameWorldMatrix } from '#lib/motion/frameWorldMatrix.js'

import { endFrameOf } from './drivingComponent.js'
import { buildIkChain, type IkChain, solveIk } from './solveIk.js'

const ARM = 'arm'

/** A full turn puts a rotational joint back at the same pose. */
const FULL_TURN_DEG = 360
/**
 * Starts to try after the arm's current joints, to find a smaller move. A solve from one start finds
 * only about half of the poses an xArm6 or UR5e can reach.
 */
const FALLBACK_START_COUNT = 30
/** Starts to try before calling a target out of reach. Finds nearly every pose those arms can reach. */
const OUT_OF_REACH_START_COUNT = 60
/** Enough passes for the fixed point in `computeStartSteps` to settle. */
const START_STEP_ITERATIONS = 32
/** How far a rotational joint can usefully move: half a turn reaches any angle. */
const ROTATIONAL_SPAN_DEG = 180
/** Stands in for the travel of a sliding joint whose model gives no limits. */
const UNBOUNDED_TRAVEL_MM = 1000
/** A move where no joint uses more than this share of its span is small enough to stop looking. */
const SMALL_MOVE_SHARE = 0.25

/** How far one joint would move: degrees when it rotates, mm when it slides. Signed. */
export interface ArmJointChange {
	motion: 'rotational' | 'translational'
	change: number
}

export type ArmMoveEstimate =
	| {
			isReachable: true
			/** One entry per joint, in the order `GetJointPositions` lists them. */
			jointChanges: ArmJointChange[]
	  }
	/** No joint angles were found for the target. The arm probably can't reach it. */
	| { isReachable: false }

export interface ArmMove {
	/** The arm's `GetJointPositions` values: degrees for a rotational joint, mm for a translational one. */
	jointPositions: readonly number[]
	/** Where the end of the arm is now, at `jointPositions`. */
	currentPose: PosePatch
	/** Where it should go, in the same reference frame as `currentPose`. Any frame works. */
	targetPose: PosePatch
}

export interface ArmMoveEstimator {
	/**
	 * Estimates the joint angles `move` ends at. Runs on the calling thread: about
	 * 20 ms for a far target, 40 ms for one out of reach, and up to about a second for an arm where
	 * one joint mimics another.
	 *
	 * @returns `undefined` when `move` has a non-finite number or the wrong count of joints.
	 */
	estimate: (move: ArmMove) => ArmMoveEstimate | undefined
}

const buildArmDescriptors = (model: commonApi.KinematicModel): FrameDescriptor[] =>
	buildFrameDescriptors(
		frameSystemToPlanFrames([
			new robotApi.FrameSystemConfig({
				frame: new commonApi.Transform({ referenceFrame: ARM }),
				model,
			}),
		])
	)

// A malformed model, such as one with a zero-length joint axis, throws.
const buildArmChain = (descriptors: readonly FrameDescriptor[]): IkChain | undefined => {
	try {
		return buildIkChain(descriptors, ARM)
	} catch {
		return undefined
	}
}

/** One of the arm's own joints, in the units of `GetJointPositions`: degrees or mm. */
interface ArmJoint {
	motion: ArmJointChange['motion']
	min: number
	max: number
	/** The most the joint can usefully move. Puts degrees and mm on one scale. */
	span: number
	/** Another joint follows this one, so a full turn here can move the arm. */
	isMimicked: boolean
}

const computeSpan = (motion: ArmJointChange['motion'], travel: number): number => {
	if (motion === 'rotational') return ROTATIONAL_SPAN_DEG
	return Number.isFinite(travel) && travel > 0 ? travel : UNBOUNDED_TRAVEL_MM
}

/** In the order of the arm's joint positions. */
const collectArmJoints = (descriptors: readonly FrameDescriptor[]): ArmJoint[] => {
	const joints = descriptors.filter((descriptor) => descriptor.kind === 'joint')
	const mimickedIndices = new Set(
		joints.filter(({ mimic }) => mimic).map(({ jointIndex }) => jointIndex)
	)

	return joints
		.filter(({ mimic }) => !mimic)
		.toSorted((earlier, later) => earlier.jointIndex - later.jointIndex)
		.map(({ jointIndex, motion, limits }) => {
			const { min, max } = limits ?? { min: -Infinity, max: Infinity }
			const span = computeSpan(motion, max - min)
			return { motion, min, max, span, isMimicked: mimickedIndices.has(jointIndex) }
		})
}

/** The shortest change from `position` that ends at the same angle as `change` and in limits. */
const computeShortestTurn = (
	{ min, max, isMimicked }: ArmJoint,
	position: number,
	change: number
): number => {
	if (isMimicked) return change

	const sameWay = change % FULL_TURN_DEG
	const otherWay = sameWay - Math.sign(sameWay) * FULL_TURN_DEG
	const isOtherWayInLimits = position + otherWay >= min && position + otherWay <= max
	return isOtherWayInLimits && Math.abs(otherWay) < Math.abs(sameWay) ? otherWay : sameWay
}

/**
 * One step per joint for a quasirandom sequence (Roberts' R sequence), which spreads a few starts
 * evenly over every joint at once. Not random, so the same move always gets the same estimate.
 */
const computeStartSteps = (jointCount: number): number[] => {
	let ratio = 1
	for (let i = 0; i < START_STEP_ITERATIONS; i++) ratio = (1 + ratio) ** (1 / (jointCount + 1))
	return Array.from({ length: jointCount }, (_, joint) => ratio ** -(joint + 1))
}

/**
 * Builds an estimator of how far each joint of an arm would move to put its end at a pose. It is an
 * estimate: whatever runs the move can choose other joint angles, or a longer path around an obstacle.
 *
 * @param model - From the arm's `getKinematicModel`.
 * @returns `undefined` when the model has no joints or can't be solved.
 */
export const createArmMoveEstimator = (
	model: commonApi.KinematicModel
): ArmMoveEstimator | undefined => {
	const descriptors = buildArmDescriptors(model)
	const chain = buildArmChain(descriptors)
	const endFrame = endFrameOf(descriptors, ARM)
	if (!chain || !endFrame) return undefined

	const joints = collectArmJoints(descriptors)
	const startSteps = computeStartSteps(joints.length)
	// Each solve is far slower when one joint follows another.
	const outOfReachStartCount = joints.some(({ isMimicked }) => isMimicked)
		? FALLBACK_START_COUNT
		: OUT_OF_REACH_START_COUNT
	const descriptorsByName = new Map(descriptors.map((descriptor) => [descriptor.name, descriptor]))

	// An arm can read slightly past a limit, where the solver can't follow. Holding the joint at the
	// limit keeps the estimate within that overrun, where the real pose could look out of reach.
	const holdInLimits = (jointPositions: readonly number[]): number[] =>
		jointPositions.map((position, index) => {
			const joint = joints[index]
			return joint ? MathUtils.clamp(position, joint.min, joint.max) : position
		})

	// Near a limit the window slides rather than shrinks, so it still covers every angle.
	const buildFallbackStart = (jointPositions: readonly number[], attempt: number): number[] =>
		joints.map(({ min, max, span }, joint) => {
			const high = Math.min(max, Math.max(jointPositions[joint]! + span, min + 2 * span))
			const low = Math.max(min, Math.min(jointPositions[joint]! - span, max - 2 * span))
			return MathUtils.lerp(low, high, (attempt * startSteps[joint]!) % 1)
		})

	const solveFrom = (
		start: readonly number[],
		goal: Matrix4,
		jointPositions: readonly number[]
	): ArmJointChange[] | undefined => {
		const seed = armInputsFromJointPositions(descriptors, ARM, start)
		if (!seed) return undefined

		const solution = solveIk(chain, goal, seed)
		if (!solution.reached) return undefined

		return joints.map((joint, index) => {
			const { motion } = joint
			const position = jointPositions[index]!
			const value = solution.joints[index]!
			if (motion === 'translational') return { motion, change: value - position }

			const change = MathUtils.radToDeg(value) - position
			return { motion, change: computeShortestTurn(joint, position, change) }
		})
	}

	const computeSpanShares = (jointChanges: readonly ArmJointChange[]): number[] =>
		jointChanges.map(({ change }, index) => Math.abs(change) / joints[index]!.span)

	// Near a pose where two joints line up, a solve from the current joints can jump to a far-off
	// answer, so a large one is only kept once the other starts find nothing smaller.
	const findSmallestMove = (
		goal: Matrix4,
		jointPositions: readonly number[]
	): ArmJointChange[] | undefined => {
		let smallest: ArmJointChange[] | undefined
		let smallestTotal = Infinity
		for (let attempt = 0; attempt <= outOfReachStartCount; attempt++) {
			if (smallest && attempt > FALLBACK_START_COUNT) break

			const start = attempt === 0 ? jointPositions : buildFallbackStart(jointPositions, attempt)
			const found = solveFrom(start, goal, jointPositions)
			if (!found) continue

			const shares = computeSpanShares(found)
			const total = shares.reduce((sum, share) => sum + share, 0)
			if (total < smallestTotal) {
				smallest = found
				smallestTotal = total
			}
			if (Math.max(...shares) <= SMALL_MOVE_SHARE) break
		}
		return smallest
	}

	const estimate = ({
		jointPositions,
		currentPose,
		targetPose,
	}: ArmMove): ArmMoveEstimate | undefined => {
		const current = new Pose().copy(currentPose)
		const target = new Pose().copy(targetPose)
		const inputs = armInputsFromJointPositions(descriptors, ARM, holdInLimits(jointPositions))
		if (
			inputs?.length !== joints.length ||
			inputs.some((input) => !Number.isFinite(input)) ||
			!current.isFinite() ||
			!target.isFinite()
		) {
			return undefined
		}

		// The chain stands on the arm's base, which the caller's frame may not. The step from the
		// current pose to the target is the same in both, so it is applied to the end of the chain.
		const goal = computeFrameWorldMatrix(descriptorsByName, endFrame, { [ARM]: inputs })
			.multiply(current.toMatrix4().invert())
			.multiply(target.toMatrix4())

		const jointChanges = findSmallestMove(goal, jointPositions)
		return jointChanges ? { isReachable: true, jointChanges } : { isReachable: false }
	}

	return { estimate }
}
