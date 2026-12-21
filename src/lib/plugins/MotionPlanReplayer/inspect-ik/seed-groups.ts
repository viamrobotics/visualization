import type { IKCandidate } from './ik-candidates'

import { buildEmptyOutcomeCounts, type IKOutcomeCounts } from './ik-outcome'

/** Every solution one seed produced, with how many landed in each outcome. */
export interface SeedGroup {
	seedIndex: number
	seed: string
	candidates: IKCandidate[]
	counts: IKOutcomeCounts
}

/** Groups candidates by seed in seed order. Candidate order within a seed is kept. */
export function groupBySeed(candidates: IKCandidate[]): SeedGroup[] {
	const groups = new Map<number, SeedGroup>()
	for (const candidate of candidates) {
		let group = groups.get(candidate.seedIndex)
		if (!group) {
			group = {
				seedIndex: candidate.seedIndex,
				seed: candidate.seed,
				candidates: [],
				counts: buildEmptyOutcomeCounts(),
			}
			groups.set(candidate.seedIndex, group)
		}
		group.candidates.push(candidate)
		group.counts[candidate.outcome] += 1
	}

	return [...groups.values()].toSorted((a, b) => a.seedIndex - b.seedIndex)
}
