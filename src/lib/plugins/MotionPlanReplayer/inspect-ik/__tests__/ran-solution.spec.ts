import { describe, expect, it } from 'vitest'

import type { IKSolution } from '../parse-ik-solutions'

import { toCandidates } from '../ik-candidates'
import { findRanCandidateId, isDirectRoute } from '../ran-solution'

function buildSolution(configuration: Record<string, number[]> | null): IKSolution {
	return {
		cost: 1,
		configuration,
		configurationValid: true,
		checkpathValid: true,
		error: undefined,
		firstError: undefined,
		lastGoodInputs: undefined,
	}
}

function buildCandidates(...configurations: (Record<string, number[]> | null)[]) {
	return toCandidates([
		{
			seed: 'seed',
			solutions: configurations.map((configuration) => buildSolution(configuration)),
		},
	])
}

describe('findRanCandidateId', () => {
	it('picks the solution whose pose matches the last waypoint', () => {
		const candidates = buildCandidates({ arm: [1, 1] }, { arm: [0.5, 0.25] })

		const id = findRanCandidateId(candidates, [{ arm: [0, 0] }, { arm: [0.5, 0.25] }])

		expect(id).toBe(candidates[1]!.id)
	})

	it('matches a re-solved pose within half a degree', () => {
		const candidates = buildCandidates({ arm: [0.505, 0.25] })

		const id = findRanCandidateId(candidates, [{ arm: [0.5, 0.25] }])

		expect(id).toBe(candidates[0]!.id)
	})

	it('picks the closest when several solutions match', () => {
		const candidates = buildCandidates({ arm: [0.508, 0.25] }, { arm: [0.501, 0.25] })

		const id = findRanCandidateId(candidates, [{ arm: [0.5, 0.25] }])

		expect(id).toBe(candidates[1]!.id)
	})

	it('finds nothing when no solution lands on the last waypoint', () => {
		const candidates = buildCandidates({ arm: [0.6, 0.25] }, null)

		expect(findRanCandidateId(candidates, [{ arm: [0.5, 0.25] }])).toBe(null)
	})

	it('finds nothing for a plan with no trajectory', () => {
		expect(findRanCandidateId(buildCandidates({ arm: [0] }), [])).toBe(null)
	})
})

describe('isDirectRoute', () => {
	it('accepts a plan of only a start and an end', () => {
		expect(isDirectRoute([{ arm: [0, 0] }, { arm: [1, 2] }])).toBe(true)
	})

	it('accepts waypoints that sit on the straight line', () => {
		expect(isDirectRoute([{ arm: [0, 0] }, { arm: [0.5, 1] }, { arm: [1, 2] }])).toBe(true)
	})

	it('rejects a waypoint off the straight line', () => {
		expect(isDirectRoute([{ arm: [0, 0] }, { arm: [0.5, 0] }, { arm: [1, 2] }])).toBe(false)
	})

	it('rejects a waypoint past the end of the line', () => {
		expect(isDirectRoute([{ arm: [0, 0] }, { arm: [1.5, 3] }, { arm: [1, 2] }])).toBe(false)
	})

	it('rejects a route that leaves and returns to a start it ends on', () => {
		expect(isDirectRoute([{ arm: [0, 0] }, { arm: [1, 0] }, { arm: [0, 0] }])).toBe(false)
	})
})
