import { largestJointDelta } from '#lib/motion/interpolateTrajectory.js'

import type { IKCandidate } from './ik-candidates'

import { findFailureMessage, formatCollisionPair } from './ik-outcome'
import { isScored } from './parse-ik-solutions'
import { SAME_POSE_TOLERANCE } from './same-pose'

/**
 * Merges solutions that seeds converged on together: the same outcome, the same cause, and end poses
 * within {@link SAME_POSE_TOLERANCE}. A collision's cause is its colliding pair, and any other failure's
 * is RDK's message, so solutions that broke different constraints stay apart. Merged solutions share a
 * direct path, so they draw the same line. A solution without a pose is never merged.
 *
 * @returns Each leading solution's id mapped to every solution it stands for, leader first. The
 *   lowest scored cost leads, so a row's name and cost belong to the same solution. Ties keep input order.
 */
export function collectDuplicateSolutions(
	candidates: IKCandidate[]
): ReadonlyMap<string, IKCandidate[]> {
	const sets = new Map<string, IKCandidate[]>()

	for (const candidate of candidates) {
		const leader = findMatchingLeader(sets, candidate)
		if (leader) sets.get(leader.id)?.push(candidate)
		else sets.set(candidate.id, [candidate])
	}

	const leaders = new Map<string, IKCandidate[]>()
	for (const members of sets.values()) {
		const ordered = members.toSorted(compareCost)
		const [leader] = ordered
		if (leader) leaders.set(leader.id, ordered)
	}
	return leaders
}

/** The id of the set leader `id` was merged into, or `id` itself when it leads one. */
export function findLeaderId(
	sets: ReadonlyMap<string, IKCandidate[]>,
	id: string
): string | undefined {
	for (const [leaderId, members] of sets) {
		if (members.some((member) => member.id === id)) return leaderId
	}
	return undefined
}

function findMatchingLeader(
	sets: ReadonlyMap<string, IKCandidate[]>,
	candidate: IKCandidate
): IKCandidate | undefined {
	const pose = candidate.solution.configuration
	if (!pose) return undefined

	for (const [leader] of sets.values()) {
		const leaderPose = leader?.solution.configuration
		if (
			!leader ||
			!leaderPose ||
			leader.outcome !== candidate.outcome ||
			formatCause(leader) !== formatCause(candidate)
		)
			continue
		if (largestJointDelta(leaderPose, pose) <= SAME_POSE_TOLERANCE) return leader
	}

	return undefined
}

function formatCause(candidate: IKCandidate): string | undefined {
	return candidate.collisionPair
		? formatCollisionPair(candidate.collisionPair)
		: findFailureMessage(candidate.solution)
}

/** Lowest scored cost first, unscored last. */
function compareCost(a: IKCandidate, b: IKCandidate): number {
	const left = a.solution.cost
	const right = b.solution.cost
	if (!isScored(left) || !isScored(right)) return Number(!isScored(left)) - Number(!isScored(right))
	return left - right
}
