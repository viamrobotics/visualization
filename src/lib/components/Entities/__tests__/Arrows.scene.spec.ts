import { afterEach, describe, expect, it } from 'vitest'

import { Arrows } from '#lib/buf/draw/v1/drawing_pb.js'
import { drawDrawing } from '#lib/draw.js'
import { traits } from '#lib/ecs/index.js'
import { buildDrawing, packFloats } from '#lib/test-harness/buildDrawing.js'
import { type MountedScene, mountScene } from '#lib/test-harness/mountScene.js'
import { InstancedArrows } from '#lib/three/InstancedArrows/InstancedArrows.js'

let scene: MountedScene | undefined

afterEach(() => {
	scene?.unmount()
	scene = undefined
})

describe('Arrows', () => {
	it('draws one instanced arrow per pose', async () => {
		scene = await mountScene()
		const arrows = new Arrows({
			poses: packFloats(0, 0, 0, 0, 0, 1, 1000, 0, 0, 0, 0, 1, 0, 1000, 0, 0, 1, 0),
		})

		const { entity } = drawDrawing(
			scene.world,
			buildDrawing('arrows', { case: 'arrows', value: arrows }),
			traits.DrawAPI
		)
		await scene.runFrame()

		const object = scene.objectFor(entity)
		expect(object).toBeInstanceOf(InstancedArrows)
		expect((object as InstancedArrows).count).toBe(3)
	})
})
