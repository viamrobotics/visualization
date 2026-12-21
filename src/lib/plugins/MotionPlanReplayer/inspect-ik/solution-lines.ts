import { Matrix4, Vector3 } from 'three'

import type { FrameDescriptor } from '#lib/motion/frameDescriptors.js'
import type { TrajectoryStep } from '#lib/motion/jointPose.js'

import { computeFrameWorldMatrix } from '#lib/motion/frameWorldMatrix.js'

import type { IKCandidate } from './ik-candidates'
import type { IKOutcome } from './ik-outcome'

import { buildInterpolatedPath } from './interpolate-configuration'

/** Enough samples for a joint-space arc to read as a curve rather than a polyline. */
const SOLUTION_LINE_STEPS = 32

/** Samples per waypoint-to-waypoint segment of the plan that ran. */
const WHAT_RAN_SEGMENT_STEPS = 8

const scratchMatrix = new Matrix4()
const scratchPosition = new Vector3()

/**
 * The end effector's path along one solution's straight-line joint-space move, in world meters.
 * The same move RDK's path check walks, so a mid-path failure lands on it.
 */
export interface SolutionLine {
	id: string
	outcome: IKOutcome
	positions: Float32Array
	/** The point index to mark as where the move fails, or `null` when nothing failed. */
	failureIndex: number | null
}

export interface ToolFrame {
	name: string
	descriptorsByName: ReadonlyMap<string, FrameDescriptor>
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * The frame whose path the lines trace: the one the plan's first goal moves. A goal names a
 * component, and a model component resolves to the frame RDK treats as its end, `terminalOf`.
 */
export function findToolFrame(
	goals: unknown[],
	descriptors: FrameDescriptor[]
): ToolFrame | undefined {
	const [goal] = goals
	const poses = isRecord(goal) && isRecord(goal.poses) ? goal.poses : undefined
	const [goalFrame] = poses ? Object.keys(poses) : []
	if (!goalFrame) return undefined

	const descriptor =
		descriptors.find((entry) => entry.terminalOf === goalFrame) ??
		descriptors.find((entry) => entry.name === goalFrame)
	if (!descriptor) return undefined

	return {
		name: descriptor.name,
		descriptorsByName: new Map(descriptors.map((entry) => [entry.name, entry])),
	}
}

export function buildToolPositions(tool: ToolFrame, steps: TrajectoryStep[]): Float32Array {
	const positions = new Float32Array(steps.length * 3)

	for (const [index, step] of steps.entries()) {
		computeFrameWorldMatrix(tool.descriptorsByName, tool.name, step, scratchMatrix)
		scratchPosition.setFromMatrixPosition(scratchMatrix)
		positions.set([scratchPosition.x, scratchPosition.y, scratchPosition.z], index * 3)
	}

	return positions
}

/**
 * The path step where a candidate fails: the last step when the end pose itself fails, otherwise the
 * last pose the path check accepted. `null` for a successful candidate.
 */
export function findFailureIndex(
	candidate: IKCandidate,
	lastGoodIndex: number,
	lastIndex: number
): number | null {
	if (candidate.outcome === 'successful') return null
	if (!candidate.solution.configurationValid) return lastIndex
	return lastGoodIndex === -1 ? null : lastGoodIndex
}

/**
 * The scrubber's label for {@link findFailureIndex}'s step. A path failure is marked on the last
 * pose that passed, so the failure comes next. An end pose that fails is marked on itself.
 */
export function formatFailureLabel(candidate: IKCandidate): string {
	const isEndFailure = !candidate.solution.configurationValid
	if (candidate.collisionPair) return isEndFailure ? 'Collides here' : 'Before collision'
	return isEndFailure ? 'Fails here' : 'Before failure'
}

export function buildSolutionLine(
	candidate: IKCandidate,
	start: Record<string, number[]>,
	tool: ToolFrame
): SolutionLine | undefined {
	const end = candidate.solution.configuration
	if (!end) return undefined

	const path = buildInterpolatedPath(
		start,
		end,
		SOLUTION_LINE_STEPS,
		candidate.solution.lastGoodInputs
	)

	return {
		id: candidate.id,
		outcome: candidate.outcome,
		positions: buildToolPositions(
			tool,
			path.map((step) => step.configuration)
		),
		failureIndex: findFailureIndex(
			candidate,
			path.findIndex((step) => step.isLastGood),
			path.length - 1
		),
	}
}

/**
 * The plan's own trajectory, densified between waypoints so the line follows the arc the arm
 * swept rather than cutting straight from waypoint to waypoint.
 */
export function buildWhatRanPositions(
	trajectory: TrajectoryStep[],
	tool: ToolFrame
): Float32Array | undefined {
	if (trajectory.length < 2) return undefined

	const steps: TrajectoryStep[] = [trajectory[0]!]
	for (let index = 1; index < trajectory.length; index += 1) {
		const segment = buildInterpolatedPath(
			trajectory[index - 1]!,
			trajectory[index]!,
			WHAT_RAN_SEGMENT_STEPS
		)
		// Each segment starts where the last one ended, so its first sample is a duplicate.
		for (const sample of segment.slice(1)) steps.push(sample.configuration)
	}

	return buildToolPositions(tool, steps)
}
