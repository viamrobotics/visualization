import { describe, expect, it } from 'vitest'

import type { IKSolution } from '../parse-ik-solutions'

import { toCandidates } from '../ik-candidates'
import { buildPathStops, findStopAt } from '../pose-sets'

const WRIST_HITS_TABLE = 'obstacle constraint: violation between arm:wrist and table geometries'
const LAST_STEP = 20

function buildCandidate(overrides: Partial<IKSolution> = {}) {
	const [candidate] = toCandidates([
		{
			seed: 'seed',
			solutions: [
				{
					cost: 1,
					configuration: { arm: [0] },
					configurationValid: true,
					checkpathValid: true,
					error: undefined,
					firstError: undefined,
					lastGoodInputs: undefined,
					...overrides,
				},
			],
		},
	])
	if (!candidate) throw new Error('toCandidates returned no candidate')
	return candidate
}

function describeStops(stops: ReturnType<typeof buildPathStops>) {
	return stops.map(({ kind, label, step }) => ({ kind, label, step }))
}

describe('buildPathStops', () => {
	it('gives a successful solution a start and an end', () => {
		expect(describeStops(buildPathStops(buildCandidate(), null, LAST_STEP))).toEqual([
			{ kind: 'start', label: 'Start', step: 0 },
			{ kind: 'end', label: 'End', step: LAST_STEP },
		])
	})

	it('adds the last pose that passed when the direct path fails partway', () => {
		const candidate = buildCandidate({ checkpathValid: false, firstError: WRIST_HITS_TABLE })

		expect(describeStops(buildPathStops(candidate, 7, LAST_STEP))).toEqual([
			{ kind: 'start', label: 'Start', step: 0 },
			{ kind: 'lastGood', label: 'Before collision', step: 7 },
			{ kind: 'end', label: 'End', step: LAST_STEP },
		])
	})

	it('marks a failing end pose on the end stop alone', () => {
		const candidate = buildCandidate({ configurationValid: false, error: WRIST_HITS_TABLE })

		expect(describeStops(buildPathStops(candidate, LAST_STEP, LAST_STEP))).toEqual([
			{ kind: 'start', label: 'Start', step: 0 },
			{ kind: 'end', label: 'End', step: LAST_STEP },
		])
	})

	it('colors the end of a failing end pose differently from a valid one', () => {
		const valid = buildPathStops(buildCandidate(), null, LAST_STEP).at(-1)
		const failing = buildPathStops(
			buildCandidate({ configurationValid: false, error: WRIST_HITS_TABLE }),
			LAST_STEP,
			LAST_STEP
		).at(-1)

		expect(failing?.style.swatchClass).toBe('bg-danger-dark')
		expect(valid?.style.swatchClass).toBe('bg-success-dark')
	})
})

describe('findStopAt', () => {
	it('reports a failure on the first step over the start', () => {
		const candidate = buildCandidate({ checkpathValid: false, firstError: WRIST_HITS_TABLE })
		const stops = buildPathStops(candidate, 0, LAST_STEP)

		expect(findStopAt(stops, 0)?.kind).toBe('lastGood')
	})

	it('finds no stop between stops', () => {
		const stops = buildPathStops(buildCandidate(), null, LAST_STEP)

		expect(findStopAt(stops, 5)).toBeUndefined()
	})
})
