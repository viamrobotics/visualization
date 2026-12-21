import { largestJointDelta } from '#lib/motion/interpolateTrajectory.js'

import type { IKCandidate } from './ik-candidates'

import { formatCollisionPair } from './ik-outcome'
import { SAME_POSE_TOLERANCE } from './same-pose'

/**
 * Merges solutions that seeds converged on together: the same outcome, the same colliding pair, and
 * end poses within {@link SAME_POSE_TOLERANCE}. Those share a direct path, so they draw the same line.
 * A solution without a pose is never merged, since there is no pose to compare.
 *
 * @returns Each leading solution's id mapped to every solution it stands for, leader first. Leaders
 *   follow the input order, so the earliest solution of each set leads it.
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

	return sets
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
	return candidate.collisionPair ? formatCollisionPair(candidate.collisionPair) : undefined
}
