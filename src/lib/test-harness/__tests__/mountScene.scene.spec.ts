import { afterEach, describe, expect, it } from 'vitest'

import { drawTransform } from '#lib/draw.js'
import { traits } from '#lib/ecs/index.js'

import { buildGeometryTransform } from '../buildGeometryTransform'
import { type MountedScene, mountScene } from '../mountScene'

const BOX_MM = { x: 100, y: 200, z: 300 }

let scene: MountedScene | undefined

afterEach(() => {
	scene?.unmount()
	scene = undefined
})

describe('mountScene', () => {
	it('mounts the real scene and gives a spawned box one batched instance', async () => {
		scene = await mountScene()

		const { entity } = drawTransform(
			scene.world,
			buildGeometryTransform('box', { case: 'box', value: { dimsMm: BOX_MM } }),
			traits.DrawAPI
		)
		await scene.runFrame()

		expect(scene.shapes.instancesFor(entity)).toHaveLength(1)
	})

	it('removes its canvas when unmounted', async () => {
		scene = await mountScene()
		const { renderer } = scene.threlte

		scene.unmount()
		scene = undefined

		expect(renderer.domElement.isConnected).toBe(false)
	})
})
