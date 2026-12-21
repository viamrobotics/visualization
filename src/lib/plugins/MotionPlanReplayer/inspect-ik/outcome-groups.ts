import type { IKCandidate } from './ik-candidates'

import {
	buildEmptyOutcomeCounts,
	findFailureMessage,
	formatCollisionPair,
	IK_OUTCOME_ORDER,
	type IKOutcome,
	type IKOutcomeCounts,
} from './ik-outcome'

/** Solutions that failed the same way: the same colliding pair, or no pair for any other failure. */
export interface FailureCauseGroup {
	/** `gripper ↔ table`, or `undefined` for an outcome that is not a collision. */
	cause: string | undefined
	candidates: IKCandidate[]
}

export interface OutcomeGroup {
	outcome: IKOutcome
	/** One entry per cause, the most common first. A non-collision outcome has a single entry. */
	causes: FailureCauseGroup[]
	count: number
}

export function countByOutcome(candidates: IKCandidate[]): IKOutcomeCounts {
	const counts = buildEmptyOutcomeCounts()
	for (const candidate of candidates) counts[candidate.outcome] += 1
	return counts
}

/**
 * Groups candidates by outcome in `IK_OUTCOME_ORDER`, then by colliding pair. Candidate order
 * within a cause is kept, so a caller sorts before grouping. Empty outcomes are left out.
 */
export function groupByOutcome(candidates: IKCandidate[]): OutcomeGroup[] {
	const causesByOutcome = new Map<IKOutcome, Map<string | undefined, IKCandidate[]>>()

	for (const candidate of candidates) {
		let causes = causesByOutcome.get(candidate.outcome)
		if (!causes) {
			causes = new Map()
			causesByOutcome.set(candidate.outcome, causes)
		}

		const cause = candidate.collisionPair ? formatCollisionPair(candidate.collisionPair) : undefined
		const members = causes.get(cause)
		if (members) members.push(candidate)
		else causes.set(cause, [candidate])
	}

	const groups: OutcomeGroup[] = []
	for (const outcome of IK_OUTCOME_ORDER) {
		const causes = causesByOutcome.get(outcome)
		if (!causes) continue

		const causeGroups = [...causes].map(([cause, members]) => ({ cause, candidates: members }))
		groups.push({
			outcome,
			causes: causeGroups.toSorted((a, b) => b.candidates.length - a.candidates.length),
			count: causeGroups.reduce((sum, group) => sum + group.candidates.length, 0),
		})
	}

	return groups
}

/** One distinct failure message and how many solutions reported it. */
export interface FailureMessageCount {
	message: string
	count: number
}

/**
 * The failure messages RDK recorded across `candidates`, the most common first. Solutions that
 * recorded none are left out, so an empty list means nothing was recorded.
 */
export function countFailureMessages(candidates: IKCandidate[]): FailureMessageCount[] {
	const counts = new Map<string, number>()
	for (const candidate of candidates) {
		const message = findFailureMessage(candidate.solution)
		if (message) counts.set(message, (counts.get(message) ?? 0) + 1)
	}

	return [...counts]
		.map(([message, count]) => ({ message, count }))
		.toSorted((a, b) => b.count - a.count)
}
