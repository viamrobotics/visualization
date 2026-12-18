import {
	classifyIKOutcome,
	type CollisionPair,
	findCollisionPair,
	findFailureMessage,
	type IKOutcome,
} from './ik-outcome'
import {
	classifyIKSolution,
	type IKSeedGroup,
	type IKSolution,
	type IKStatus,
} from './parse-ik-solutions'

export interface IKCandidate {
	/** `seedIndex:indexInSeed`, stable for the life of one inspection so rows keep their DOM. */
	id: string
	/** 1-based position in the solver's output, the number the panel calls it by. */
	ordinal: number
	seed: string
	seedIndex: number
	indexInSeed: number
	/** Which checks failed, for drawing the candidate's poses. */
	status: IKStatus
	/** What happened, in the panel's words. */
	outcome: IKOutcome
	collisionPair: CollisionPair | undefined
	solution: IKSolution
}

export function toCandidates(groups: IKSeedGroup[]): IKCandidate[] {
	const candidates: IKCandidate[] = []

	for (const [seedIndex, group] of groups.entries()) {
		for (const [indexInSeed, solution] of group.solutions.entries()) {
			candidates.push({
				id: `${seedIndex}:${indexInSeed}`,
				ordinal: candidates.length + 1,
				seed: group.seed,
				seedIndex,
				indexInSeed,
				status: classifyIKSolution(solution),
				outcome: classifyIKOutcome(solution),
				collisionPair: findCollisionPair(findFailureMessage(solution)),
				solution,
			})
		}
	}

	return candidates
}
