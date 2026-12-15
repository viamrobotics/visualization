import { describe, expect, it } from 'vitest'

import { resolveObstacleParentFrame } from '../obstacle-parent-frame'

const PARENTS = { base: 'world', frame0: 'base', gripper: 'arm' }

describe('resolveObstacleParentFrame', () => {
	it.each([
		{ referenceFrame: 'world', expected: 'world' },
		{ referenceFrame: '', expected: 'world' },
		{ referenceFrame: 'base', expected: 'world' },
		{ referenceFrame: 'frame0', expected: 'base' },
		{ referenceFrame: 'gripper', expected: 'arm' },
	])(
		"draws an obstacle in '$referenceFrame' under '$expected', skipping that frame's own pose",
		({ referenceFrame, expected }) => {
			expect(resolveObstacleParentFrame(referenceFrame, PARENTS)).toBe(expected)
		}
	)

	it('keeps a frame the frame system does not know, so the obstacle shows as orphaned', () => {
		expect(resolveObstacleParentFrame('pallet', PARENTS)).toBe('pallet')
	})
})
