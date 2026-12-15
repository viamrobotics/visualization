import { describe, expect, it } from 'vitest'

import { worldStateObstacleTransforms } from '../world-state-obstacles'

describe('worldStateObstacleTransforms', () => {
	it("parents an obstacle to its reference frame's parent, where RDK's planner places it", () => {
		const worldState = {
			obstacles: [
				{
					referenceFrame: 'frame0',
					geometries: [{ box: { dimsMm: { x: 100, y: 100, z: 100 } }, label: 'box0' }],
				},
			],
		}

		const transforms = worldStateObstacleTransforms(worldState, { frame0: 'base', base: 'world' })

		expect(transforms.map((t) => t.poseInObserverFrame?.referenceFrame)).toEqual(['base'])
	})
})
