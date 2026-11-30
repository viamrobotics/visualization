import { describe, expect, it } from 'vitest'

import { travelReadout } from '../travelReadout'

describe('travelReadout', () => {
	it.each([
		{
			case: 'a move that also turns',
			delta: { distance: 120.34, angle: 15 },
			expected: '120.3 mm · 15.0°',
		},
		{ case: 'a straight translation', delta: { distance: 400, angle: 0 }, expected: '400.0 mm' },
		{ case: 'a rotation in place', delta: { distance: 0.2, angle: 30 }, expected: '30.0°' },
		{
			case: 'exactly 1 mm, the travel line cutoff',
			delta: { distance: 1, angle: 0 },
			expected: '1.0 mm',
		},
	])('reads $case as "$expected"', ({ delta, expected }) => {
		expect(travelReadout(delta)).toBe(expected)
	})

	it('reads a move that goes nowhere as nothing', () => {
		expect(travelReadout({ distance: 0.4, angle: 0.01 })).toBeUndefined()
	})
})
