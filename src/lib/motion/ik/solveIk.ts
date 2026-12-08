import { MathUtils, type Matrix4, Quaternion, Vector3 } from 'three'

import type { FrameDescriptor } from '#lib/motion/frameDescriptors.js'

import {
	type ClosedChainIk,
	createClosedChainIk,
	type SeedSolve,
	solveFromSeed,
} from './ikChain.js'
import { IK_ROTATION_TOLERANCE_DEG, IK_TRANSLATION_TOLERANCE_MM } from './ikTolerances.js'

const M_TO_MM = 1000

const scratchAchievedPosition = new Vector3()
const scratchGoalPosition = new Vector3()
const scratchAchievedRotation = new Quaternion()
const scratchGoalRotation = new Quaternion()

/** How far the achieved end-effector pose sits from the goal. */
export interface IkResidual {
	translationMm: number
	rotationDeg: number
}

export interface IkResult {
	/**
	 * One value per joint of the component, positional by `jointIndex`, in the units
	 * `applyInputs` takes: radians for revolute joints, mm for prismatic. Mimic joints have no
	 * column of their own and are not listed.
	 */
	joints: number[]
	residual: IkResidual
	/** True when both residual parts are within the tolerances in `ikTolerances.ts`. */
	reached: boolean
}

/** A solver chain for one component, built once and reused across solves. Opaque to callers. */
export interface IkChain {
	readonly componentName: string
	/** Number of solver joints, equal to the length of `IkResult.joints`. */
	readonly jointCount: number
}

/**
 * Build the chain from the frame system's descriptors for `componentName`, from the world root
 * through its joints to `endFrame`, or to its terminal frame when `endFrame` is omitted. `solveIk`
 * then drives that end frame to the goal, so a camera mounted on an arm is solved for the camera.
 * Returns `undefined` when the component has no joints or `endFrame` is not moved by them.
 */
export const buildIkChain = (
	descriptors: readonly FrameDescriptor[],
	componentName: string,
	endFrame?: string
): IkChain | undefined => {
	return createClosedChainIk(descriptors, componentName, endFrame)
}

/** How far `achieved` sits from `goal`: position distance in mm, rotation angle in degrees. */
const residualBetween = (achieved: Matrix4, goal: Matrix4): IkResidual => {
	scratchAchievedPosition.setFromMatrixPosition(achieved)
	scratchGoalPosition.setFromMatrixPosition(goal)
	scratchAchievedRotation.setFromRotationMatrix(achieved).normalize()
	scratchGoalRotation.setFromRotationMatrix(goal).normalize()

	return {
		translationMm: scratchAchievedPosition.distanceTo(scratchGoalPosition) * M_TO_MM,
		rotationDeg: MathUtils.radToDeg(scratchAchievedRotation.angleTo(scratchGoalRotation)),
	}
}

const isWithinTolerance = ({ translationMm, rotationDeg }: IkResidual): boolean =>
	translationMm <= IK_TRANSLATION_TOLERANCE_MM && rotationDeg <= IK_ROTATION_TOLERANCE_DEG

/**
 * Ranks two residuals that mix mm and degrees, each part measured in multiples of its own
 * tolerance. Lower is closer.
 */
const residualScore = ({ translationMm, rotationDeg }: IkResidual): number =>
	translationMm / IK_TRANSLATION_TOLERANCE_MM + rotationDeg / IK_ROTATION_TOLERANCE_DEG

const resultOf = ({ joints, achieved }: SeedSolve, goal: Matrix4): IkResult => {
	const residual = residualBetween(achieved, goal)
	return { joints, residual, reached: isWithinTolerance(residual) }
}

/**
 * Solve for the component's joints that put its terminal frame at `goal`, a world matrix in
 * scene units. Seeds from `seed`. When that misses the tolerances and `fallbackSeed` is given,
 * retries from it and returns whichever result has the smaller residual. Never throws on an
 * unreachable goal.
 */
export const solveIk = (
	chain: IkChain,
	goal: Matrix4,
	seed: readonly number[],
	fallbackSeed?: readonly number[]
): IkResult => {
	// `IkChain` is opaque to callers. Every one comes from `buildIkChain`, which builds a `ClosedChainIk`.
	const closedChain = chain as ClosedChainIk
	const first = resultOf(solveFromSeed(closedChain, goal, seed), goal)
	if (first.reached || !fallbackSeed) return first

	const fallback = resultOf(solveFromSeed(closedChain, goal, fallbackSeed), goal)
	return residualScore(fallback.residual) < residualScore(first.residual) ? fallback : first
}
