import { afterEach, describe, expect, it } from 'vitest'

import { drawTransform } from '#lib/draw.js'
import { traits } from '#lib/ecs/index.js'
import { buildGeometryTransform } from '#lib/test-harness/buildGeometryTransform.js'
import { type MountedScene, mountScene } from '#lib/test-harness/mountScene.js'

const TRANSLUCENT_OPACITY = 0.5
const BOX_MM = { x: 100, y: 200, z: 300 }

let scene: MountedScene | undefined

afterEach(() => {
	scene?.unmount()
	scene = undefined
})

async function spawnBox(mounted: MountedScene) {
	const { entity } = drawTransform(
		mounted.world,
		buildGeometryTransform('box', { case: 'box', value: { dimsMm: BOX_MM } }),
		traits.DrawAPI
	)
	await mounted.runFrame()
	return entity
}

describe('instancesFor', () => {
	it('resolves an opaque box to the opaque pass', async () => {
		scene = await mountScene()
		const box = await spawnBox(scene)

		const [instance] = scene.shapes.instancesFor(box)

		expect(instance?.faces).toBe(scene.shapes.opaque.faces)
		expect(instance?.edges).toBe(scene.shapes.opaque.edges)
	})

	it('follows a box into the translucent pass when its opacity drops', async () => {
		scene = await mountScene()
		const box = await spawnBox(scene)

		box.set(traits.Opacity, TRANSLUCENT_OPACITY)
		await scene.runFrame()

		const instances = scene.shapes.instancesFor(box)
		expect(instances).toHaveLength(1)
		expect(instances[0]?.faces).toBe(scene.shapes.translucent.faces)
	})

	it('is empty once the entity is destroyed', async () => {
		scene = await mountScene()
		const box = await spawnBox(scene)

		box.destroy()
		await scene.runFrame()

		expect(scene.shapes.instancesFor(box)).toEqual([])
	})

	it('is empty for an entity that draws no shape', async () => {
		scene = await mountScene()
		const entity = scene.world.spawn(traits.Name('no shape'))

		expect(scene.shapes.instancesFor(entity)).toEqual([])
	})
})
