import { createWorld } from 'koota'
import { BufferGeometry, Matrix4 } from 'three'
import { describe, expect, it } from 'vitest'

import { relations, traits } from '#lib/ecs/index.js'

import { spawnUrdf } from '../spawn-urdf'

describe('spawnUrdf', () => {
	it('spawns a removable root with each part parented to it by relation', () => {
		const world = createWorld()
		const geometry = new BufferGeometry()
		const root = spawnUrdf(world, 'arm.urdf', [
			{
				name: 'base',
				matrix: new Matrix4().makeTranslation(1, 0, 0),
				shape: { type: 'box', x: 1, y: 2, z: 3 },
				color: { r: 1, g: 0, b: 0 },
			},
			{ name: 'link', matrix: new Matrix4(), shape: { type: 'mesh', geometry }, opacity: 0.5 },
		])

		expect(root.get(traits.Name)).toBe('arm.urdf')
		expect(root.has(traits.DroppedFile)).toBe(true)
		expect(root.has(traits.Removable)).toBe(true)

		const children = world.query(relations.ChildOf(root))
		expect(children.map((child) => child.get(traits.Name))).toEqual([
			'arm.urdf/base',
			'arm.urdf/link',
		])

		const [base, link] = children
		expect(base?.get(traits.Box)).toEqual({ x: 1, y: 2, z: 3 })
		expect(base?.get(traits.Color)).toEqual({ r: 1, g: 0, b: 0 })
		expect(base?.get(traits.Matrix)?.elements[12]).toBe(1)
		expect(base?.has(traits.DroppedFile)).toBe(false)
		expect(link?.get(traits.BufferGeometry)).toBe(geometry)
		expect(link?.get(traits.Opacity)).toBe(0.5)

		world.destroy()
	})
})
