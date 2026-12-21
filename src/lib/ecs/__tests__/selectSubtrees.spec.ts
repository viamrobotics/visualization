import { createWorld, type World } from 'koota'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { ChildOf } from '../relations'
import { selectSubtrees } from '../selectSubtrees'
import * as traits from '../traits'

let world: World

function collectSelectedNames() {
	return world
		.query(traits.Selected)
		.map((entity) => entity.get(traits.Name))
		.toSorted()
}

beforeEach(() => {
	world = createWorld()
})

afterEach(() => {
	world.destroy()
})

describe('selectSubtrees', () => {
	it('replaces the selection with the root and every descendant', () => {
		const other = world.spawn(traits.Name('other'), traits.Selected)
		const root = world.spawn(traits.Name('root'))
		const child = world.spawn(traits.Name('child'), ChildOf(root))
		world.spawn(traits.Name('grandchild'), ChildOf(child))

		selectSubtrees(world, [root], 'replace')

		expect({
			selected: collectSelectedNames(),
			isOtherSelected: other.has(traits.Selected),
		}).toStrictEqual({ selected: ['child', 'grandchild', 'root'], isOtherSelected: false })
	})

	it('leaves out hidden and non-selectable descendants', () => {
		const root = world.spawn(traits.Name('root'))
		world.spawn(traits.Name('hidden'), traits.Invisible, ChildOf(root))
		world.spawn(traits.Name('inherited'), traits.InheritedInvisible, ChildOf(root))
		world.spawn(traits.Name('locked'), traits.NonSelectable, ChildOf(root))

		selectSubtrees(world, [root], 'replace')

		expect(collectSelectedNames()).toStrictEqual(['root'])
	})

	it('selects an obstacle in place of its shapes', () => {
		const obstacle = world.spawn(traits.Name('obstacle'))
		world.spawn(traits.Name('obstacle:shape'), traits.ObstacleShape, ChildOf(obstacle))

		selectSubtrees(world, [obstacle], 'replace')

		expect(collectSelectedNames()).toStrictEqual(['obstacle'])
	})

	it('adds the subtree to the selection on toggle', () => {
		world.spawn(traits.Name('other'), traits.Selected)
		const root = world.spawn(traits.Name('root'))
		world.spawn(traits.Name('child'), ChildOf(root))

		selectSubtrees(world, [root], 'toggle')

		expect(collectSelectedNames()).toStrictEqual(['child', 'other', 'root'])
	})

	it('takes a fully selected subtree out of the selection on toggle', () => {
		world.spawn(traits.Name('other'), traits.Selected)
		const root = world.spawn(traits.Name('root'), traits.Selected)
		world.spawn(traits.Name('child'), traits.Selected, ChildOf(root))

		selectSubtrees(world, [root], 'toggle')

		expect(collectSelectedNames()).toStrictEqual(['other'])
	})
})
