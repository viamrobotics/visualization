import type { Entity } from 'koota'

import { Box3 } from 'three'
import { afterEach, describe, expect, it } from 'vitest'

import { traits } from '#lib/ecs/index.js'
import { buildFixtureFile } from '#lib/test-harness/buildFixtureFile.js'
import { type MountedScene, mountScene } from '#lib/test-harness/mountScene.js'
import { PointCloud } from '#lib/three/PointCloud.js'

import FileDrop from '../FileDrop.svelte'

const SIMPLE_PCD = 'client/data/simple.pcd'
const LOD_100_PLY = 'client/data/lod_100.ply'
const LOAD_TIMEOUT_MS = 10_000
const BOUNDS_DIGITS = 5

let scene: MountedScene | undefined

afterEach(() => {
	scene?.unmount()
	scene = undefined
})

/** Drops `path` on `<FileDrop>`'s zone the way a browser does, and resolves to the entity it spawned. */
async function dropFixture(mounted: MountedScene, path: string): Promise<Entity> {
	const file = await buildFixtureFile(path)
	const dataTransfer = new DataTransfer()
	dataTransfer.items.add(file)
	const zone = document.querySelector('[aria-label="File drop zone"]')
	if (!zone) throw new Error('<FileDrop> mounted no drop zone')

	zone.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }))

	await expect
		.poll(() => findDroppedEntity(mounted, file.name), {
			timeout: LOAD_TIMEOUT_MS,
			message: `${file.name} spawns a DroppedFile entity once parsed`,
		})
		.toBeDefined()
	const entity = findDroppedEntity(mounted, file.name)
	if (!entity) throw new Error(`${file.name} spawned no entity`)
	return entity
}

function findDroppedEntity(mounted: MountedScene, name: string): Entity | undefined {
	return mounted.world.query(traits.DroppedFile).find((entity) => entity.get(traits.Name) === name)
}

async function waitForPointCloud(mounted: MountedScene, entity: Entity): Promise<PointCloud> {
	await expect
		.poll(
			async () => {
				await mounted.runFrame()
				return mounted.objectFor(entity)
			},
			{ timeout: LOAD_TIMEOUT_MS, message: 'Points.svelte mounts a PointCloud for the entity' }
		)
		.toBeInstanceOf(PointCloud)
	const object = mounted.objectFor(entity)
	if (!(object instanceof PointCloud)) throw new TypeError('the pcd mounted no PointCloud')
	return object
}

describe('FileDrop', () => {
	describe('a dropped simple.pcd', () => {
		it('renders a point cloud holding all 213 points', async () => {
			scene = await mountScene([FileDrop])
			const entity = await dropFixture(scene, SIMPLE_PCD)

			const pointCloud = await waitForPointCloud(scene, entity)

			expect(pointCloud.cloud.getAttribute('position').count).toBe(213)
		})

		it('draws all 213 points, since the cloud is under the point budget', async () => {
			scene = await mountScene([FileDrop])
			const entity = await dropFixture(scene, SIMPLE_PCD)
			const pointCloud = await waitForPointCloud(scene, entity)
			const mounted = scene

			await expect
				.poll(
					async () => {
						await mounted.runFrame()
						return pointCloud.cloud.drawRange.count
					},
					{ timeout: LOAD_TIMEOUT_MS, message: 'the point budget task sets the draw range' }
				)
				.toBe(213)
		})
	})

	describe('a dropped lod_100.ply', () => {
		it('batches one mesh instance whose geometry holds the 223 vertices', async () => {
			scene = await mountScene([FileDrop])
			const entity = await dropFixture(scene, LOD_100_PLY)
			await scene.runFrame()

			const [instance] = scene.shapes.instancesFor(entity)
			if (!instance) throw new Error('the ply drew no instance')
			const geometryId = instance.faces.getGeometryIdAt(instance.faceId)

			expect(scene.shapes.instancesFor(entity)).toHaveLength(1)
			expect(instance.faces.getGeometryRangeAt(geometryId)?.vertexCount).toBe(223)
		})

		it('bounds the instance by the vertices its 99 triangles reference', async () => {
			scene = await mountScene([FileDrop])
			const entity = await dropFixture(scene, LOD_100_PLY)
			await scene.runFrame()

			const [instance] = scene.shapes.instancesFor(entity)
			if (!instance) throw new Error('the ply drew no instance')
			const geometryId = instance.faces.getGeometryIdAt(instance.faceId)
			const { min, max } = instance.faces.getBoundingBoxAt(geometryId, new Box3()) ?? new Box3()

			expect(min.x).toBeCloseTo(-0.191209, BOUNDS_DIGITS)
			expect(min.y).toBeCloseTo(-0.331906, BOUNDS_DIGITS)
			expect(
				min.z,
				'the file also holds an unreferenced vertex 52 at the origin, which must not widen the bounds'
			).toBeCloseTo(0.22895, BOUNDS_DIGITS)
			expect(max.x).toBeCloseTo(0.202461, BOUNDS_DIGITS)
			expect(max.y).toBeCloseTo(0.228366, BOUNDS_DIGITS)
			expect(max.z).toBeCloseTo(0.596167, BOUNDS_DIGITS)
		})
	})
})
