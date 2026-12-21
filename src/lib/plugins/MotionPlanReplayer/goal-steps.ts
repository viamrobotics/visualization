import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three'

import { largestJointDelta } from '#lib/motion/interpolateTrajectory.js'

import type { FramePoses, PlanGoal, PlanGoals, PoseInFrame } from './plan-goals'

import { SAME_POSE_TOLERANCE } from './inspect-ik/same-pose'

/**
 * How far a waypoint's frame may sit from its goal and still count as reaching it. RDK accepts an
 * end pose inside `goal_threshold` of a squared-norm metric, about 0.3 mm for a threshold of 0.1, so
 * this stays above that while far below any distance a route passes a goal by.
 */
const GOAL_POSITION_TOLERANCE_MM = 1
const GOAL_ORIENTATION_TOLERANCE_DEG = 1

const WORLD_FRAME = 'world'
const M_TO_MM = 1000

const goalMatrix = new Matrix4()
const referenceMatrix = new Matrix4()
const waypointMatrix = new Matrix4()
const goalPosition = new Vector3()
const waypointPosition = new Vector3()
const goalQuaternion = new Quaternion()
const waypointQuaternion = new Quaternion()
const scale = new Vector3()

/**
 * The waypoint where the plan reaches each goal, in goal order. A goal is reached at the first
 * waypoint after the previous goal's that matches it. A goal that matches nowhere is `undefined`,
 * and so is every goal after it, since its segment then has no known start.
 */
export function computeGoalSteps(plan: PlanGoals): (number | undefined)[] {
	const steps: (number | undefined)[] = []
	let searchFrom: number | undefined = 0

	for (const goal of plan.goals) {
		const step: number | undefined =
			searchFrom === undefined ? undefined : findGoalStep(plan, goal, searchFrom)
		steps.push(step)
		searchFrom = step === undefined ? undefined : step + 1
	}

	return steps
}

function findGoalStep(plan: PlanGoals, goal: PlanGoal, searchFrom: number): number | undefined {
	for (let step = searchFrom; step < plan.trajectory.length; step++) {
		if (isGoalReachedAt(plan, goal, step)) return step
	}
	return undefined
}

function isGoalReachedAt(plan: PlanGoals, goal: PlanGoal, step: number): boolean {
	if (goal.poses && Object.keys(goal.poses).length > 0) {
		const waypoint = plan.path[step]
		if (!waypoint) return false
		return Object.entries(goal.poses).every(([frame, target]) =>
			isFramePoseReached(waypoint, frame, target, plan.isPositionOnly)
		)
	}

	if (goal.configuration) {
		const configuration = plan.trajectory[step]
		if (!configuration) return false
		const hasEveryFrame = Object.keys(goal.configuration).every((frame) => frame in configuration)
		return (
			hasEveryFrame && largestJointDelta(goal.configuration, configuration) <= SAME_POSE_TOLERANCE
		)
	}

	return false
}

function isFramePoseReached(
	waypoint: FramePoses,
	frame: string,
	target: PoseInFrame,
	isPositionOnly: boolean
): boolean {
	const actual = waypoint[frame]
	if (actual?.referenceFrame !== WORLD_FRAME || !placeInWorld(waypoint, target, goalMatrix))
		return false

	actual.pose.toMatrix4(waypointMatrix)
	goalMatrix.decompose(goalPosition, goalQuaternion, scale)
	waypointMatrix.decompose(waypointPosition, waypointQuaternion, scale)

	if (goalPosition.distanceTo(waypointPosition) * M_TO_MM > GOAL_POSITION_TOLERANCE_MM) return false
	if (isPositionOnly) return true
	return (
		MathUtils.radToDeg(goalQuaternion.angleTo(waypointQuaternion)) <= GOAL_ORIENTATION_TOLERANCE_DEG
	)
}

/**
 * Writes `target`'s world matrix into `out`. A target in a frame other than world is placed through
 * that frame's world pose at the same waypoint. Returns false when the waypoint does not have it.
 */
function placeInWorld(waypoint: FramePoses, target: PoseInFrame, out: Matrix4): boolean {
	target.pose.toMatrix4(out)
	if (target.referenceFrame === WORLD_FRAME) return true

	const reference = waypoint[target.referenceFrame]
	if (reference?.referenceFrame !== WORLD_FRAME) return false
	out.premultiply(reference.pose.toMatrix4(referenceMatrix))
	return true
}
