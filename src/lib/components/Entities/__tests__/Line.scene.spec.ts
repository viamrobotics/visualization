import type { Line2 } from 'three/addons/lines/webgpu/Line2.js'

import { meshBounds } from '@threlte/extras/webgpu'
import { afterEach, describe, expect, it } from 'vitest'

import { Line } from '#lib/buf/draw/v1/drawing_pb.js'
import { drawDrawing } from '#lib/draw.js'
import { traits } from '#lib/ecs/index.js'
import { buildDrawing, packFloats } from '#lib/test-harness/buildDrawing.js'
import { type MountedScene, mountScene } from '#lib/test-harness/mountScene.js'

const LINE_WIDTH = 4

let scene: MountedScene | undefined

afterEach(() => {
	scene?.unmount()
	scene = undefined
})

async function drawThreePointLine(mounted: MountedScene) {
	const line = new Line({
		positions: packFloats(0, 0, 0, 1000, 0, 0, 1000, 1000, 0),
		lineWidth: LINE_WIDTH,
	})
	const { entity } = drawDrawing(
		mounted.world,
		buildDrawing('line', { case: 'line', value: line }),
		traits.DrawAPI
	)
	await mounted.runFrame()

	const object = mounted.objectFor(entity) as Line2 | undefined
	if (!object) throw new Error('the line mounted no object')
	return object
}

describe('Line', () => {
	it('draws one segment between each pair of consecutive points', async () => {
		scene = await mountScene()

		const line = await drawThreePointLine(scene)

		expect(line.geometry.getAttribute('instanceStart').count).toBe(2)
	})

	it('draws the second point 1 m along x, converted from mm', async () => {
		scene = await mountScene()

		const line = await drawThreePointLine(scene)

		expect(line.geometry.getAttribute('instanceStart').getX(1)).toBe(1)
	})

	it('keeps its own raycast rather than a BVH over the quad each segment is drawn from', async () => {
		scene = await mountScene()

		const line = await drawThreePointLine(scene)

		expect(line.raycast).toBe(meshBounds)
	})
})
