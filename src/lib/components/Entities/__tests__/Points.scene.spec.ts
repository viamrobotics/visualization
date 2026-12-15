import { afterEach, describe, expect, it } from 'vitest'

import { Points } from '#lib/buf/draw/v1/drawing_pb.js'
import { drawDrawing } from '#lib/draw.js'
import { traits } from '#lib/ecs/index.js'
import { buildDrawing, packFloats } from '#lib/test-harness/buildDrawing.js'
import { type MountedScene, mountScene } from '#lib/test-harness/mountScene.js'
import { PointCloud } from '#lib/three/PointCloud.js'

let scene: MountedScene | undefined

afterEach(() => {
	scene?.unmount()
	scene = undefined
})

async function drawFivePoints(mounted: MountedScene) {
	const points = new Points({
		positions: packFloats(0, 0, 0, 1000, 0, 0, 0, 1000, 0, 0, 0, 1000, 1000, 1000, 1000),
	})
	const drawing = buildDrawing('points', { case: 'points', value: points })
	const { entity } = drawDrawing(mounted.world, drawing, traits.DrawAPI)
	await mounted.runFrame()

	const object = mounted.objectFor(entity)
	if (!(object instanceof PointCloud)) throw new TypeError('the points mounted no PointCloud')
	return object
}

describe('Points', () => {
	it('gives the point cloud one vertex per point', async () => {
		scene = await mountScene()

		const pointCloud = await drawFivePoints(scene)

		expect(pointCloud.cloud.getAttribute('position').count).toBe(5)
	})

	it('places the fourth point 1 m up z, converted from mm', async () => {
		scene = await mountScene()

		const pointCloud = await drawFivePoints(scene)

		expect(pointCloud.cloud.getAttribute('position').getZ(3)).toBe(1)
	})
})
