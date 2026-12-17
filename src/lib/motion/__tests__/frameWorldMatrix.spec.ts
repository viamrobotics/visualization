import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { Pose } from '#lib/math/index.js'

import type { FrameDescriptor } from '../frameDescriptors'

import { computeFrameWorldMatrix } from '../frameWorldMatrix'

const descriptors: FrameDescriptor[] = [
	{
		kind: 'static',
		name: 'base',
		parent: 'world',
		localPose: new Pose(1000, 0, 0),
		geometry: null,
		uuid: new Uint8Array(16) as Uint8Array<ArrayBuffer>,
	},
	{
		kind: 'joint',
		motion: 'rotational',
		name: 'shoulder',
		parent: 'base',
		axis: { X: 0, Y: 0, Z: 1 },
		componentName: 'arm',
		jointIndex: 0,
		geometry: null,
		uuid: new Uint8Array(16) as Uint8Array<ArrayBuffer>,
	},
	{
		kind: 'static',
		name: 'tip',
		parent: 'shoulder',
		localPose: new Pose(500, 0, 0),
		geometry: null,
		uuid: new Uint8Array(16) as Uint8Array<ArrayBuffer>,
	},
]

const byName = new Map(descriptors.map((descriptor) => [descriptor.name, descriptor]))

function computeTipPosition(step: Record<string, number[]>): Vector3 {
	return new Vector3().setFromMatrixPosition(computeFrameWorldMatrix(byName, 'tip', step))
}

describe('computeFrameWorldMatrix', () => {
	it('composes local poses up to world, in meters', () => {
		const position = computeTipPosition({ arm: [0] })

		expect(position.x).toBeCloseTo(1.5, 6)
		expect(position.y).toBeCloseTo(0, 6)
	})

	it('applies a joint value to every frame below it', () => {
		const position = computeTipPosition({ arm: [Math.PI / 2] })

		expect(position.x).toBeCloseTo(1, 6)
		expect(position.y).toBeCloseTo(0.5, 6)
	})

	it('stops at a parent it has no descriptor for, as if that parent were world', () => {
		const orphan = new Map([
			['tip', { ...descriptors[2]!, parent: 'missing' } satisfies FrameDescriptor],
		])

		const position = new Vector3().setFromMatrixPosition(computeFrameWorldMatrix(orphan, 'tip', {}))

		expect(position.x).toBeCloseTo(0.5, 6)
	})
})
