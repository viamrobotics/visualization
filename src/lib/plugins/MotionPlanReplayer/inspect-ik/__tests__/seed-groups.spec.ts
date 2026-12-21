import { describe, expect, it } from 'vitest'

import type { IKSolution } from '../parse-ik-solutions'

import { toCandidates } from '../ik-candidates'
import { groupBySeed } from '../seed-groups'

function buildSolution(overrides: Partial<IKSolution> = {}): IKSolution {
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

describe('groupBySeed', () => {
	it('groups solutions under their seed in seed order, counting each outcome', () => {
		const candidates = toCandidates([
			{ seed: 'seed-a', solutions: [buildSolution(), buildSolution({ configuration: null })] },
			{ seed: 'seed-b', solutions: [buildSolution()] },
		])

		const groups = groupBySeed(candidates.toReversed())

		expect(groups.map((group) => group.seed)).toEqual(['seed-a', 'seed-b'])
		expect(groups[0]?.counts).toEqual({
			successful: 1,
			'mid-path-collision': 0,
			'end-collision': 0,
			'self-collision': 0,
			'constraint-violation': 0,
			'no-solution': 1,
		})
	})

	it('keeps the order solutions arrive in within a seed', () => {
		const candidates = toCandidates([
			{ seed: 'seed-a', solutions: [buildSolution(), buildSolution(), buildSolution()] },
		])

		const [group] = groupBySeed(candidates.toReversed())

		expect(group?.candidates.map((candidate) => candidate.id)).toEqual(['0:2', '0:1', '0:0'])
	})
})
