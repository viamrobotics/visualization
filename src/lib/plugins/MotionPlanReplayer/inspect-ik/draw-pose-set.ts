import type { Entity, World } from 'koota'

import type { Transform } from '#lib/buf/common/v1/common_pb.js'
import type { Snapshot } from '#lib/buf/draw/v1/snapshot_pb.js'

import { traits } from '#lib/ecs/index.js'
import { type SnapshotEntity } from '#lib/snapshot.js'

import { drawSnapshotStep } from '../draw-snapshot-step'
import { transformsToSnapshot } from '../plan-to-snapshots'
import { namespacedFrameName, namespaceSnapshot } from './namespace-snapshot'
import { OBSTACLE_STYLE, type PoseSet, type PoseStyle } from './pose-sets'
import * as inspectRelations from './relations'
import { OBSTACLE_PREFIX } from './world-state-obstacles'

export interface DrawnSet {
	root: Entity
	entityMap: Map<string, SnapshotEntity>
}

/**
 * Spawns a set's root on its own. It has to exist before the first reconcile so `resolveOrphans` can
 * parent the set's top-level frames onto it within the same flush.
 */
export const createDrawnSet = (world: World, rootName: string): DrawnSet => ({
	root: world.spawn(traits.Name(rootName)),
	entityMap: new Map(),
})

/**
 * Draws one snapshot into an existing set, reusing the entities whose `Transform.uuid` it has seen
 * before. Stepping a set along a trajectory therefore moves the arm in place rather than respawning
 * it, since every snapshot of one path is built from the same frame descriptors.
 *
 * @param movingFrames The frames that move, by drawn name, or `undefined` to draw all in `style`.
 */
export const applySnapshot = (
	world: World,
	drawn: DrawnSet,
	snapshot: Snapshot,
	style: PoseStyle,
	movingFrames: ReadonlySet<string> | undefined
): void => {
	drawn.entityMap = drawSnapshotStep(world, snapshot, drawn.entityMap, {
		members: world.query(inspectRelations.PartOfInspection(drawn.root)),
		movingFrames,
		style,
		onspawn: (spawned) => spawned.entity.add(inspectRelations.PartOfInspection(drawn.root)),
	})
}

const drawSnapshot = (
	world: World,
	rootName: string,
	snapshot: Snapshot,
	style: PoseStyle,
	movingFrames: ReadonlySet<string> | undefined
): DrawnSet => {
	const drawn = createDrawnSet(world, rootName)
	applySnapshot(world, drawn, snapshot, style, movingFrames)
	return drawn
}

/**
 * Names a set of unprefixed frame names the way `namespaceSnapshot` draws them under `prefix`.
 */
export const namespaceFrameNames = (
	prefix: string,
	names: ReadonlySet<string> | undefined
): Set<string> | undefined =>
	names && new Set([...names].map((name) => namespacedFrameName(prefix, name)))

/** @param movingFrames The frames that move along the candidate's path, unprefixed. */
export const drawPoseSet = (
	world: World,
	poseSet: PoseSet,
	snapshot: Snapshot,
	movingFrames: ReadonlySet<string> | undefined
): DrawnSet =>
	drawSnapshot(
		world,
		poseSet.prefix,
		namespaceSnapshot(snapshot, poseSet.prefix),
		poseSet.style,
		namespaceFrameNames(poseSet.prefix, movingFrames)
	)

/**
 * Obstacles keep their `obstacle/` names and stay parented to `world` — they are the fixed scene,
 * not one of the candidate poses, so they are drawn once and survive candidate changes.
 */
export const drawObstacles = (world: World, transforms: Transform[]): DrawnSet =>
	drawSnapshot(world, OBSTACLE_PREFIX, transformsToSnapshot(transforms), OBSTACLE_STYLE, undefined)

export const destroyDrawnSet = (drawn: DrawnSet): void => {
	// `PartOfInspection` is autoDestroy: 'source', so the root takes every member with it.
	if (drawn.root.isAlive()) drawn.root.destroy()
	drawn.entityMap.clear()
}

/**
 * Toggles the root only. Every frame in a pose set is a `ChildOf` descendant of it, and
 * `useInheritedInvisible` walks that chain, so one trait hides the whole arm.
 */
export const setDrawnSetVisible = (drawn: DrawnSet, visible: boolean): void => {
	if (!drawn.root.isAlive()) return
	if (visible) drawn.root.remove(traits.Invisible)
	else drawn.root.add(traits.Invisible)
}
