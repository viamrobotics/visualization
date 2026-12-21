import { describe, expect, it } from 'vitest'

import type { IKSolution } from '../parse-ik-solutions'

import { toCandidates } from '../ik-candidates'
import { formatFailureLabel } from '../solution-lines'

const WRIST_HITS_TABLE = 'obstacle constraint: violation between arm:wrist and table geometries'

function buildCandidate(overrides: Partial<IKSolution>) {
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

describe('formatFailureLabel', () => {
	it.each([
		{
			failure: 'a path collision, marked on the last pose that passed',
			overrides: { checkpathValid: false, firstError: WRIST_HITS_TABLE },
			label: 'Before collision',
		},
		{
			failure: 'an end pose that collides',
			overrides: { configurationValid: false, error: WRIST_HITS_TABLE },
			label: 'Collides here',
		},
		{
			failure: 'a path constraint failure',
			overrides: { checkpathValid: false, firstError: 'orientation off by 3°' },
			label: 'Before failure',
		},
		{
			failure: 'an end pose that breaks a constraint',
			overrides: { configurationValid: false, error: 'orientation off by 3°' },
			label: 'Fails here',
		},
	])('labels $failure "$label"', ({ overrides, label }) => {
		expect(formatFailureLabel(buildCandidate(overrides))).toBe(label)
	})
})
