import { createWorld, type Entity, type World } from 'koota'
import { Matrix4 } from 'three'
import { describe, expect, it } from 'vitest'

import { relations, traits } from '#lib/ecs/index.js'

import { snapSceneFor } from '../snapScene'

function spawnBox(world: World, name: string, x: number, parent?: Entity): Entity {
	return world.spawn(
		traits.Name(name),
		traits.WorldMatrix(new Matrix4().makeTranslation(x, 0, 0)),
		traits.Box({ x: 100, y: 100, z: 100 }),
		...(parent ? [relations.ChildOf(parent)] : [])
	)
}

function namesOf(entities: Entity[]): string[] {
	return entities.map((entity) => entity.get(traits.Name) ?? '').toSorted()
}

describe('snapSceneFor', () => {
	it('drags the geometry of every dragged entity and its descendants as one body', () => {
		const world = createWorld()
		const first = world.spawn(traits.Name('first'), traits.WorldMatrix(new Matrix4()))
		spawnBox(world, 'first:shape', 0, first)
		const second = spawnBox(world, 'second', 2)
		spawnBox(world, 'other', 4)

		const scene = snapSceneFor(world, [first, second], new Matrix4())

		expect(
			scene.dragged.map((geometry) => geometry.anchorToGeometry.elements[12]).toSorted()
		).toEqual([0, 2])
	})

	it('leaves only the geometries outside every dragged subtree as targets', () => {
		const world = createWorld()
		const first = world.spawn(traits.Name('first'), traits.WorldMatrix(new Matrix4()))
		spawnBox(world, 'first:shape', 0, first)
		const second = spawnBox(world, 'second', 2)
		spawnBox(world, 'other', 4)

		const scene = snapSceneFor(world, [first, second], new Matrix4())

		expect(namesOf(scene.targets.map((target) => target.entity))).toEqual(['other'])
	})
})
