import { describe, expect, it } from 'vitest'

import type { IKSolution } from '../parse-ik-solutions'

import { collectDuplicateSolutions, findLeaderId } from '../duplicate-solutions'
import { toCandidates } from '../ik-candidates'

const WRIST_HITS_TABLE = 'obstacle constraint: violation between arm:wrist and table geometries'
const ELBOW_HITS_WALL = 'obstacle constraint: violation between arm:elbow and wall geometries'

function buildSolution(
	configuration: Record<string, number[]> | null,
	overrides: Partial<IKSolution> = {}
): IKSolution {
	return {
		cost: 1,
		configuration,
		configurationValid: true,
		checkpathValid: true,
		error: undefined,
		firstError: undefined,
		lastGoodInputs: undefined,
		...overrides,
	}
}

function buildCandidates(...solutions: IKSolution[]) {
	return toCandidates([{ seed: 'seed', solutions }])
}

function collectSetIds(candidates: ReturnType<typeof buildCandidates>): string[][] {
	return [...collectDuplicateSolutions(candidates).values()].map((members) =>
		members.map((member) => member.id)
	)
}

describe('collectDuplicateSolutions', () => {
	it('merges solutions whose poses differ by less than half a degree, the earliest leading', () => {
		const candidates = buildCandidates(
			buildSolution({ arm: [0.5, 0.25] }),
			buildSolution({ arm: [1, 1] }),
			buildSolution({ arm: [0.505, 0.25] })
		)

		expect(collectSetIds(candidates)).toEqual([['0:0', '0:2'], ['0:1']])
	})

	it('keeps poses apart once one joint differs by more than the tolerance', () => {
		const candidates = buildCandidates(
			buildSolution({ arm: [0.5, 0.25] }),
			buildSolution({ arm: [0.5, 0.262] })
		)

		expect(collectSetIds(candidates)).toEqual([['0:0'], ['0:1']])
	})

	it('keeps the same pose apart when the outcomes differ', () => {
		const candidates = buildCandidates(
			buildSolution({ arm: [0.5, 0.25] }),
			buildSolution({ arm: [0.5, 0.25] }, { checkpathValid: false, firstError: WRIST_HITS_TABLE })
		)

		expect(collectSetIds(candidates)).toEqual([['0:0'], ['0:1']])
	})

	it('keeps the same pose apart when it collides with a different pair', () => {
		const candidates = buildCandidates(
			buildSolution({ arm: [0.5, 0.25] }, { checkpathValid: false, firstError: WRIST_HITS_TABLE }),
			buildSolution({ arm: [0.5, 0.25] }, { checkpathValid: false, firstError: ELBOW_HITS_WALL })
		)

		expect(collectSetIds(candidates)).toEqual([['0:0'], ['0:1']])
	})

	it('never merges attempts that found no pose', () => {
		const candidates = buildCandidates(buildSolution(null), buildSolution(null))

		expect(collectSetIds(candidates)).toEqual([['0:0'], ['0:1']])
	})

	it('leads a merged set with its lowest scored cost', () => {
		const candidates = buildCandidates(
			buildSolution({ arm: [0.5, 0.25] }, { cost: 0.9 }),
			buildSolution({ arm: [0.5, 0.25] }, { cost: -1 }),
			buildSolution({ arm: [0.505, 0.25] }, { cost: 0.2 })
		)

		expect(collectSetIds(candidates)).toEqual([['0:2', '0:0', '0:1']])
	})

	it('keeps the same pose apart when it broke a different constraint', () => {
		const candidates = buildCandidates(
			buildSolution(
				{ arm: [0.5, 0.25] },
				{ configurationValid: false, error: 'orientation off by 3°' }
			),
			buildSolution(
				{ arm: [0.5, 0.25] },
				{ configurationValid: false, error: 'linear deviation 4 mm' }
			)
		)

		expect(collectSetIds(candidates)).toEqual([['0:0'], ['0:1']])
	})
})

describe('findLeaderId', () => {
	it('resolves a merged solution to the one that leads its set', () => {
		const candidates = buildCandidates(
			buildSolution({ arm: [0.5, 0.25] }),
			buildSolution({ arm: [0.505, 0.25] })
		)

		expect(findLeaderId(collectDuplicateSolutions(candidates), '0:1')).toBe('0:0')
	})
})
