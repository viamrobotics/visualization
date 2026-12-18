import { createWorld, type Entity, type World } from 'koota'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { traits } from '#lib/ecs/index.js'

import { planRemoval } from '../planRemoval'
import { type RemovalHandler } from '../removalHandler'

let world: World

function buildHandler(claims: (entity: Entity) => boolean): RemovalHandler {
	return { isUndoable: false, claims, remove: vi.fn() }
}

beforeEach(() => {
	world = createWorld()
})

afterEach(() => {
	world.destroy()
})

describe('planRemoval', () => {
	it('groups each entity under the first handler that claims it', () => {
		const drawn = world.spawn(traits.Name('drawn'), traits.Removable)
		const frame = world.spawn(traits.Name('frame'), traits.FramesAPI)
		const removable = buildHandler((entity) => entity.has(traits.Removable))
		const anything = buildHandler(() => true)

		const groups = planRemoval([removable, anything], [drawn, frame])

		expect(groups).toStrictEqual([
			{ handler: removable, entities: [drawn] },
			{ handler: anything, entities: [frame] },
		])
	})

	it('leaves out entities no handler claims', () => {
		const pointCloud = world.spawn(traits.Name('points'), traits.Points)
		const removable = buildHandler((entity) => entity.has(traits.Removable))

		expect(planRemoval([removable], [pointCloud])).toStrictEqual([])
	})
})
