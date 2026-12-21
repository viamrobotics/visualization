import type { Entity, World } from 'koota'

import type { Snapshot } from '#lib/buf/draw/v1/snapshot_pb.js'

import { setOrAddTrait, traits } from '#lib/ecs/index.js'
import { reconcileSnapshotEntities, type SnapshotEntity } from '#lib/snapshot.js'

import { OBSTACLE_STYLE, type PoseStyle } from './inspect-ik/pose-sets'

export interface DrawSnapshotStepOptions {
	/**
	 * Every entity the set owns before this step, sub-entities included. Their opacity, visibility
	 * and axes survive the step, which is what keeps a Details-panel edit while scrubbing.
	 */
	members: Iterable<Entity>
	/**
	 * The frames that move, by drawn name. The rest draw in the obstacle gray. `undefined` when the
	 * set has no motion to judge, which draws every frame in `style`.
	 */
	movingFrames: ReadonlySet<string> | undefined
	/** How a moving frame draws when it first appears. */
	style: PoseStyle
	/** Tags a newly spawned entity as part of the set. */
	onspawn: (spawned: SnapshotEntity) => void
}

interface DisplayState {
	opacity: number | undefined
	isInvisible: boolean
	hasAxes: boolean
}

/**
 * Draws one step of a snapshot sequence into a set, reusing the entities whose `Transform.uuid` it
 * has seen before, so the set moves in place. Defaults land only on first appearance.
 *
 * @returns The set's entity map after the step, to pass to the next one.
 */
export function drawSnapshotStep(
	world: World,
	snapshot: Snapshot,
	entityMap: Map<string, SnapshotEntity>,
	{ members, movingFrames, style, onspawn }: DrawSnapshotStepOptions
): Map<string, SnapshotEntity> {
	// Reconcile resets Opacity and removes Invisible and ShowAxesHelper on every entity it updates.
	const preserved = new Map<Entity, DisplayState>()
	for (const entity of members) {
		preserved.set(entity, {
			opacity: entity.get(traits.Opacity),
			isInvisible: entity.has(traits.Invisible),
			hasAxes: entity.has(traits.ShowAxesHelper),
		})
	}

	// Reconcile garbage-collects only entities in the map it is handed, so a set never sweeps
	// anything outside itself.
	const result = reconcileSnapshotEntities(world, snapshot, entityMap)

	for (const spawned of result.spawned) {
		onspawn(spawned)

		const isMoving = movingFrames?.has(spawned.entity.get(traits.Name) ?? '') ?? true
		const spawnStyle = isMoving ? style : OBSTACLE_STYLE
		// A frame without geometry renders as axes, which no color applies to.
		if (!spawned.entity.has(traits.ReferenceFrame)) {
			setOrAddTrait(spawned.entity, traits.Color, spawnStyle.rgb)
		}
		setOrAddTrait(spawned.entity, traits.Opacity, spawnStyle.opacity)
	}

	for (const [entity, state] of preserved) {
		if (!entity.isAlive()) continue
		if (state.opacity !== undefined) setOrAddTrait(entity, traits.Opacity, state.opacity)
		if (state.isInvisible) entity.add(traits.Invisible)
		else entity.remove(traits.Invisible)
		if (state.hasAxes) entity.add(traits.ShowAxesHelper)
		else entity.remove(traits.ShowAxesHelper)
	}

	return result.current
}
