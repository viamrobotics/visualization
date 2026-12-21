import { describe, expect, it } from 'vitest'

import type { FrameDescriptor } from '#lib/motion/frameDescriptors.js'

import {
	collectJointMotions,
	computeJointTravel,
	computeLargestJointMove,
	formatJointTravel,
} from '../joint-travel'

function buildJoint(
	motion: 'rotational' | 'translational',
	componentName: string,
	jointIndex: number,
	mimic?: { multiplier: number; offset: number }
): FrameDescriptor {
	return {
		kind: 'joint',
		motion,
		name: `${componentName}:${jointIndex}`,
		parent: 'world',
		axis: { X: 0, Y: 0, Z: 1 },
		componentName,
		jointIndex,
		mimic,
		geometry: null,
		uuid: new Uint8Array(16) as Uint8Array<ArrayBuffer>,
	}
}

describe('computeJointTravel', () => {
	it('sums revolute travel in degrees and prismatic travel in millimeters', () => {
		const motions = collectJointMotions([
			buildJoint('rotational', 'arm', 0),
			buildJoint('rotational', 'arm', 1),
			buildJoint('translational', 'gantry', 0),
		])

		const travel = computeJointTravel(
			{ arm: [0, 0], gantry: [100] },
			{ arm: [Math.PI / 2, -Math.PI / 4], gantry: [-20] },
			motions
		)

		expect(travel.degrees).toBeCloseTo(135, 6)
		expect(travel.millimeters).toBeCloseTo(120, 6)
	})

	it('skips a mimic joint, which has no column of its own', () => {
		const motions = collectJointMotions([
			buildJoint('rotational', 'gripper', 0),
			buildJoint('rotational', 'gripper', 0, { multiplier: -1, offset: 0 }),
		])

		const travel = computeJointTravel({ gripper: [0] }, { gripper: [Math.PI] }, motions)

		expect(travel.degrees).toBeCloseTo(180, 6)
	})
})

describe('formatJointTravel', () => {
	it('shows only the units that moved', () => {
		expect(formatJointTravel({ degrees: 84.4, millimeters: 0 })).toBe('Moves joints 84°')
		expect(formatJointTravel({ degrees: 0, millimeters: 120 })).toBe('Moves joints 120 mm')
		expect(formatJointTravel({ degrees: 10, millimeters: 5 })).toBe('Moves joints 10° and 5 mm')
	})
})

describe('computeLargestJointMove', () => {
	it('keeps the farthest single joint per unit rather than the sum', () => {
		const motions = collectJointMotions([
			buildJoint('rotational', 'arm', 0),
			buildJoint('rotational', 'arm', 1),
			buildJoint('translational', 'arm', 2),
		])

		const largest = computeLargestJointMove(
			{ arm: [0, 0, 0] },
			{ arm: [Math.PI / 2, -Math.PI, 40] },
			motions
		)

		expect(largest).toEqual({ degrees: 180, millimeters: 40 })
	})
})
