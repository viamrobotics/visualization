import { describe, expect, it } from 'vitest'

import type { IKSeedGroup, IKSolution } from '../parse-ik-solutions'

import { toCandidates } from '../ik-candidates'
import { groupByOutcome } from '../outcome-groups'

function buildSolution(overrides: Partial<IKSolution>): IKSolution {
	return {
		cost: 1,
		configuration: { arm: [0] },
		configurationValid: true,
		checkpathValid: true,
		error: undefined,
		firstError: undefined,
		lastGoodInputs: undefined,
		...overrides,
	}
}

function buildMidPathCollision(first: string, second: string): IKSolution {
	return buildSolution({
		checkpathValid: false,
		firstError: `violation between ${first} and ${second} geometries`,
	})
}

describe('groupByOutcome', () => {
	it('orders outcomes, then splits collisions by pair with the most common first', () => {
		const groups: IKSeedGroup[] = [
			{
				seed: 'seed-a',
				solutions: [
					buildMidPathCollision('wrist', 'table'),
					buildSolution({}),
					buildMidPathCollision('elbow', 'wall'),
					buildMidPathCollision('wrist', 'table'),
				],
			},
		]

		const result = groupByOutcome(toCandidates(groups))

		expect(result.map((group) => [group.outcome, group.count])).toEqual([
			['successful', 1],
			['mid-path-collision', 3],
		])
		expect(result[1]!.causes.map((cause) => [cause.cause, cause.candidates.length])).toEqual([
			['wrist ↔ table', 2],
			['elbow ↔ wall', 1],
		])
	})

	it('numbers candidates across seeds in solver order', () => {
		const candidates = toCandidates([
			{ seed: 'a', solutions: [buildSolution({})] },
			{ seed: 'b', solutions: [buildSolution({}), buildSolution({})] },
		])

		expect(candidates.map((candidate) => candidate.ordinal)).toEqual([1, 2, 3])
	})
})
