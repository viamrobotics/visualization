import type { Entity } from 'koota'
import type { BatchedMesh, BufferGeometry, Color, Matrix4, Object3D } from 'three'

import { getContext, setContext } from 'svelte'

import type {
	MeshSlot,
	Shape,
	ShapeBatches,
	ShapeInstanceIds,
	ShapePassMeshes,
} from '#lib/three/shapeBatches.js'

const SHAPE_BATCHES_CONTEXT_KEY = Symbol('shape-batches')

/** One drawn instance of an entity's shape: its slots in the pass it currently draws in. */
export interface ShapeInstance {
	readonly faces: BatchedMesh
	readonly edges: BatchedMesh
	readonly faceId: number
	readonly edgeId: number
}

/**
 * The shared primitive batches, with each instance tied to the entity it draws.
 * `ShapeBatches` itself stays free of ECS types, so the entity bookkeeping
 * lives here instead.
 */
export interface EntityShapeBatches {
	readonly opaque: ShapePassMeshes
	readonly translucent: ShapePassMeshes

	add: (entity: Entity, shape: Shape) => ShapeInstanceIds
	setMatrix: (ids: ShapeInstanceIds, matrix: Matrix4) => void
	setAppearance: (ids: ShapeInstanceIds, color: Color, opacity: number, visible: boolean) => void
	setShape: (ids: ShapeInstanceIds, shape: Shape) => void
	release: (ids: ShapeInstanceIds) => void

	/** Uploads an arbitrary mesh, shared and refcounted across entities drawing it. */
	registerMesh: (geometry: BufferGeometry) => MeshSlot
	releaseMesh: (geometry: BufferGeometry) => void
	addMesh: (entity: Entity, slot: MeshSlot) => ShapeInstanceIds

	/** The entity a pointer hit landed on, given the faces batch hit and its `batchId`. */
	entityAt: (mesh: Object3D, batchId: number) => Entity | undefined

	/** Hides every shape drawn for `entities` until the returned restore is called. */
	hideEntities: (entities: readonly Entity[]) => () => void

	/** The instances drawn for `entity` right now, resolved to the pass each one is in. */
	instancesFor: (entity: Entity) => readonly ShapeInstance[]
}

export const provideShapeBatches = (batches: ShapeBatches): EntityShapeBatches => {
	// Keyed by handle, not face id: ids repeat across passes and change when opacity moves a shape.
	const entityByHandle = new Map<ShapeInstanceIds, Entity>()
	const handlesByEntity = new Map<Entity, Set<ShapeInstanceIds>>()

	const recordHandle = (entity: Entity, ids: ShapeInstanceIds) => {
		entityByHandle.set(ids, entity)
		const handles = handlesByEntity.get(entity)
		if (handles) handles.add(ids)
		else handlesByEntity.set(entity, new Set([ids]))
	}

	const forgetHandle = (ids: ShapeInstanceIds) => {
		const entity = entityByHandle.get(ids)
		entityByHandle.delete(ids)
		if (entity === undefined) return

		const handles = handlesByEntity.get(entity)
		handles?.delete(ids)
		if (handles?.size === 0) handlesByEntity.delete(entity)
	}

	const context: EntityShapeBatches = {
		opaque: batches.opaque,
		translucent: batches.translucent,

		add: (entity, shape) => {
			const ids = batches.add(shape)
			recordHandle(entity, ids)
			return ids
		},
		setMatrix: batches.setMatrix,
		setAppearance: batches.setAppearance,
		setShape: batches.setShape,
		release: (ids) => {
			forgetHandle(ids)
			batches.release(ids)
		},

		registerMesh: batches.registerMesh,
		releaseMesh: batches.releaseMesh,
		addMesh: (entity, slot) => {
			const ids = batches.addMesh(slot)
			recordHandle(entity, ids)
			return ids
		},

		entityAt: (mesh, batchId) => {
			const ids = batches.instanceAt(mesh, batchId)
			return ids === undefined ? undefined : entityByHandle.get(ids)
		},

		hideEntities: (entities) => {
			const restores: (() => void)[] = []
			for (const entity of entities) {
				for (const ids of handlesByEntity.get(entity) ?? []) restores.push(batches.hide(ids))
			}

			return () => {
				for (const restore of restores) restore()
			}
		},

		instancesFor: (entity) => {
			const instances: ShapeInstance[] = []
			for (const ids of handlesByEntity.get(entity) ?? []) {
				const pass = batches[ids.pass]
				instances.push({ faces: pass.faces, edges: pass.edges, faceId: ids.face, edgeId: ids.edge })
			}
			return instances
		},
	}

	setContext(SHAPE_BATCHES_CONTEXT_KEY, context)

	return context
}

export const useShapeBatches = (): EntityShapeBatches =>
	getContext<EntityShapeBatches>(SHAPE_BATCHES_CONTEXT_KEY)
