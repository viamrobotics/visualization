import { describe, expect, it } from 'vitest'

import { computePathSteps } from '../interpolate-configuration'

describe('computePathSteps', () => {
	it.each([
		{ move: 'a 120° joint move', largest: { degrees: 120, millimeters: 0 }, steps: 61 },
		{ move: 'a 100 mm slide', largest: { degrees: 0, millimeters: 100 }, steps: 21 },
		{
			move: 'whichever unit needs more frames',
			largest: { degrees: 20, millimeters: 100 },
			steps: 21,
		},
		{ move: 'a tiny move, floored to scrub', largest: { degrees: 1, millimeters: 0 }, steps: 10 },
		{ move: 'a huge move, capped', largest: { degrees: 3000, millimeters: 0 }, steps: 200 },
	])('gives $move $steps frames', ({ largest, steps }) => {
		expect(computePathSteps(largest)).toBe(steps)
	})
})
