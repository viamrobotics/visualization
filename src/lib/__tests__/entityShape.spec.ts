import { createWorld, type World } from 'koota'
import { afterEach, describe, expect, it } from 'vitest'

import { traits } from '#lib/ecs/index.js'
import { entityShape } from '#lib/entityShape.js'

describe('entityShape', () => {
	let world: World

	afterEach(() => {
		world?.destroy()
	})

	const spawn = (...shapeTraits: Parameters<World['spawn']>) => {
		world = createWorld()
		return world.spawn(...shapeTraits)
	}

	it.each([
		['a box', traits.Box({ x: 1, y: 2, z: 3 }), { type: 'box', x: 1, y: 2, z: 3 }],
		['a sphere', traits.Sphere({ r: 4 }), { type: 'sphere', r: 4 }],
		['a capsule', traits.Capsule({ r: 5, l: 60 }), { type: 'capsule', r: 5, l: 60 }],
		[
			'a solid cylinder, without capped',
			traits.Cylinder({ r: 10, l: 100, capped: true }),
			{ type: 'cylinder', r: 10, l: 100 },
		],
		[
			'an open cylinder, with capped false',
			traits.Cylinder({ r: 10, l: 100, capped: false }),
			{ type: 'cylinder', r: 10, l: 100, capped: false },
		],
	])('reads %s', (_name, shapeTrait, expected) => {
		expect(entityShape(spawn(shapeTrait))).toEqual(expected)
	})

	it('reads no shape off an entity without one', () => {
		expect(entityShape(spawn(traits.Name('frame')))).toBeUndefined()
	})
})
