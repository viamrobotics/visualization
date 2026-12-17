import type { TrajectoryStep } from '#lib/motion/jointPose.js'

import { largestJointDelta, lerpTrajectoryStep } from '#lib/motion/interpolateTrajectory.js'

import type { IKCandidate } from './ik-candidates'

/**
 * How close two joint values must be to count as the same pose: radians for a revolute joint, about
 * half a degree, and millimeters for a prismatic one. Inspection re-solves IK, so the solution that
 * ran comes back close to the plan's last waypoint rather than equal to it.
 */
const SAME_POSE_TOLERANCE = 0.01

/**
 * The solution the plan moved to: the one whose pose matches the trajectory's last waypoint, the
 * closest when several do. `null` when the plan has no trajectory or no solution matches.
 */
export function findRanCandidateId(
	candidates: IKCandidate[],
	trajectory: TrajectoryStep[]
): string | null {
	const goal = trajectory.at(-1)
	if (!goal) return null

	let closest: { id: string; delta: number } | null = null
	for (const candidate of candidates) {
		const pose = candidate.solution.configuration
		if (!pose) continue

		const delta = largestJointDelta(goal, pose)
		if (delta > SAME_POSE_TOLERANCE) continue
		if (!closest || delta < closest.delta) closest = { id: candidate.id, delta }
	}

	return closest?.id ?? null
}

/**
 * Whether every waypoint lies on the straight joint-space line from the first to the last, which is
 * when the plan's route and its solution's direct path are the same curve.
 */
export function isDirectRoute(trajectory: TrajectoryStep[]): boolean {
	const start = trajectory[0]
	const end = trajectory.at(-1)
	if (!start || !end) return false

	for (const waypoint of trajectory.slice(1, -1)) {
		const alpha = computeLineFraction(start, end, waypoint)
		if (
			alpha === null ||
			largestJointDelta(lerpTrajectoryStep(start, end, alpha), waypoint) > SAME_POSE_TOLERANCE
		) {
			return false
		}
	}

	return true
}

/**
 * How far along the start-to-end line `waypoint` sits, read off the joint that travels furthest.
 * `null` when it sits outside the line's ends, or when nothing travels and the waypoint moved anyway.
 */
function computeLineFraction(
	start: TrajectoryStep,
	end: TrajectoryStep,
	waypoint: TrajectoryStep
): number | null {
	let widest = { component: '', index: 0, range: 0 }
	for (const [component, startValues] of Object.entries(start)) {
		for (const [index, value] of startValues.entries()) {
			const range = (end[component]?.[index] ?? value) - value
			if (Math.abs(range) > Math.abs(widest.range)) widest = { component, index, range }
		}
	}

	if (Math.abs(widest.range) <= SAME_POSE_TOLERANCE) {
		return largestJointDelta(start, waypoint) <= SAME_POSE_TOLERANCE ? 0 : null
	}

	const startValue = start[widest.component]![widest.index]!
	const value = waypoint[widest.component]?.[widest.index]
	if (value === undefined) return null

	const alpha = (value - startValue) / widest.range
	return alpha < 0 || alpha > 1 ? null : alpha
}
