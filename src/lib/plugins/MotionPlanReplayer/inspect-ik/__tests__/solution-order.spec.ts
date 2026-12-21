import { describe, expect, it } from 'vitest'

import type { IKSolution } from '../parse-ik-solutions'

import { toCandidates } from '../ik-candidates'
import {
	compareRows,
	computeLowestCost,
	formatRowMeasure,
	type RowMeasures,
} from '../solution-order'

function buildSolution(cost: number): IKSolution {
	return {
		cost,
		configuration: { arm: [0] },
		configurationValid: true,
		checkpathValid: true,
		error: undefined,
		firstError: undefined,
		lastGoodInputs: undefined,
	}
}

function buildCandidates(...costs: number[]) {
	return toCandidates([{ seed: 'seed', solutions: costs.map((cost) => buildSolution(cost)) }])
}

function buildCostMeasures(costs: Record<string, number | undefined>): RowMeasures {
	return { travel: new Map(), cost: new Map(Object.entries(costs)) }
}

function sortIds(
	candidates: ReturnType<typeof buildCandidates>,
	measures: RowMeasures,
	mode: 'travel' | 'cost',
	ranId: string | null
): string[] {
	return candidates
		.toSorted((a, b) => compareRows(a, b, mode, measures, ranId))
		.map((candidate) => candidate.id)
}

describe('computeLowestCost', () => {
	it('picks the lowest scored cost and skips unscored solutions', () => {
		expect(computeLowestCost(buildCandidates(0.5, -1, 0.2))).toBe(0.2)
	})

	it('returns undefined when no solution was scored', () => {
		expect(computeLowestCost(buildCandidates(-1, -1))).toBeUndefined()
	})
})

describe('compareRows', () => {
	it('orders by cost, lowest first, with unscored rows last', () => {
		const candidates = buildCandidates(0, 0, 0)
		const measures = buildCostMeasures({ '0:0': undefined, '0:1': 0.9, '0:2': 0.1 })

		expect(sortIds(candidates, measures, 'cost', null)).toEqual(['0:2', '0:1', '0:0'])
	})

	it('orders by joint travel, shortest first', () => {
		const candidates = buildCandidates(0, 0)
		const measures: RowMeasures = {
			travel: new Map([
				['0:0', { degrees: 90, millimeters: 0 }],
				['0:1', { degrees: 10, millimeters: 0 }],
			]),
			cost: new Map(),
		}

		expect(sortIds(candidates, measures, 'travel', null)).toEqual(['0:1', '0:0'])
	})

	it('puts the solution that ran first whatever its cost', () => {
		const candidates = buildCandidates(0, 0)
		const measures = buildCostMeasures({ '0:0': 0.1, '0:1': 0.9 })

		expect(sortIds(candidates, measures, 'cost', '0:1')).toEqual(['0:1', '0:0'])
	})
})

describe('formatRowMeasure', () => {
	it('shows a cost to four places', () => {
		expect(formatRowMeasure('a', 'cost', buildCostMeasures({ a: 0.123_456 }))).toBe('0.1235')
	})

	it('marks a row without a scored cost as unscored', () => {
		expect(formatRowMeasure('a', 'cost', buildCostMeasures({ a: undefined }))).toBe('unscored')
	})
})
