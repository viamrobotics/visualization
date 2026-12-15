import type { Entity } from 'koota'

import { tick } from 'svelte'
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

async function buildMilkTruckDrawing() {
	const base64 = await commands.readFile(MILK_TRUCK_GLB, 'base64')
	const glb = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
	const model = new Model({ assets: [new ModelAsset({ content: { case: 'data', value: glb } })] })
	return buildDrawing('truck', { case: 'model', value: model })
}

async function drawMilkTruck(mounted: MountedScene): Promise<Entity> {
	const { entity } = drawDrawing(mounted.world, await buildMilkTruckDrawing(), traits.DrawAPI)
	await mounted.runFrame()

	return findAsset(mounted, entity)
}

function findAsset(mounted: MountedScene, drawing: Entity): Entity {
	const [asset] = mounted.world.query(relations.ChildOf(drawing))
	if (!asset) throw new Error('the model drawing spawned no asset entity')
	return asset
}

function countMeshes(mounted: MountedScene, asset: Entity): number {
	let meshCount = 0
	mounted.objectFor(asset)?.traverse((object) => {
		if ('isMesh' in object && object.isMesh) meshCount += 1
	})
	return meshCount
}

function readIsAssetLoading(mounted: MountedScene): boolean | undefined {
	return mounted.world.get(traits.AssetLoading)?.isLoading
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

		expect(
			countMeshes(mounted, asset),
			'two wheel nodes of one primitive each, plus the truck body of three'
		).toBe(5)
	})

	it('reports asset loading as soon as the drawn glb starts parsing', async () => {
		scene = await mountScene()

		drawDrawing(scene.world, await buildMilkTruckDrawing(), traits.DrawAPI)
		await tick()

		expect(readIsAssetLoading(scene)).toBe(true)
	})

	it('reports assets loaded only once the glb scene is mounted', async () => {
		scene = await mountScene()
		const mounted = scene
		const { entity } = drawDrawing(mounted.world, await buildMilkTruckDrawing(), traits.DrawAPI)
		await tick()

		await expect
			.poll(() => readIsAssetLoading(mounted), {
				timeout: LOAD_TIMEOUT_MS,
				message: 'the parse finishes',
			})
			.toBe(false)
		await tick()

		expect(countMeshes(mounted, findAsset(mounted, entity))).toBe(5)
	})
})
