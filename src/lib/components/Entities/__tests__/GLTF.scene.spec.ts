import type { Entity } from 'koota'

import { afterEach, describe, expect, it } from 'vitest'
import { commands } from 'vitest/browser'

import { Model, ModelAsset } from '#lib/buf/draw/v1/drawing_pb.js'
import { drawDrawing } from '#lib/draw.js'
import { relations, traits } from '#lib/ecs/index.js'
import { buildDrawing } from '#lib/test-harness/buildDrawing.js'
import { type MountedScene, mountScene } from '#lib/test-harness/mountScene.js'

const MILK_TRUCK_GLB = 'draw/fixtures/CesiumMilkTruck.glb'
const LOAD_TIMEOUT_MS = 10_000

let scene: MountedScene | undefined

afterEach(() => {
	scene?.unmount()
	scene = undefined
})

async function drawMilkTruck(mounted: MountedScene): Promise<Entity> {
	const base64 = await commands.readFile(MILK_TRUCK_GLB, 'base64')
	const glb = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
	const model = new Model({ assets: [new ModelAsset({ content: { case: 'data', value: glb } })] })

	const { entity } = drawDrawing(
		mounted.world,
		buildDrawing('truck', { case: 'model', value: model }),
		traits.DrawAPI
	)
	await mounted.runFrame()

	const [asset] = mounted.world.query(relations.ChildOf(entity))
	if (!asset) throw new Error('the model drawing spawned no asset entity')
	return asset
}

describe('GLTF', () => {
	it('mounts the parsed glb scene under its asset entity, one mesh per drawn primitive', async () => {
		scene = await mountScene()
		const mounted = scene
		const asset = await drawMilkTruck(mounted)

		await expect
			.poll(() => mounted.objectFor(asset), {
				timeout: LOAD_TIMEOUT_MS,
				message: 'GLTF.svelte mounts the scene once the glb has parsed',
			})
			.toBeDefined()

		let meshCount = 0
		mounted.objectFor(asset)?.traverse((object) => {
			if ('isMesh' in object && object.isMesh) meshCount += 1
		})
		expect(meshCount, 'two wheel nodes of one primitive each, plus the truck body of three').toBe(5)
	})
})
