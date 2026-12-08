import { type Entity, type World } from 'koota'

import { createFolderResolver, worldFolders } from '#lib/ecs/folderMembership.js'
import { ChildOf } from '#lib/ecs/relations.js'
import { Folder, InheritedInvisible, Invisible, Name } from '#lib/ecs/traits.js'
import { useWorld } from '#lib/ecs/useWorld.js'

type FolderFor = (entity: Entity) => Entity | undefined

/**
Walks up `ChildOf` and returns true if the entity itself, any ancestor, or the folder that
claims it has `Invisible`. Memoizes via `cache` so siblings in the same flush reuse a parent's
result. A folder entity never inherits from a folder: hiding Other must not dim the rest.
*/
const hasInherited = (
	entity: Entity,
	cache: Map<Entity, boolean>,
	folderFor: FolderFor
): boolean => {
	const cached = cache.get(entity)
	if (cached !== undefined) return cached
	if (!entity.isAlive()) return false

	const isHiddenByFolder = !entity.has(Folder) && !!folderFor(entity)?.has(Invisible)
	if (entity.has(Invisible) || isHiddenByFolder) {
		cache.set(entity, true)
		return true
	}

	const parent = entity.targetFor(ChildOf)
	const isInherited = parent && parent.isAlive() ? hasInherited(parent, cache, folderFor) : false
	cache.set(entity, isInherited)
	return isInherited
}

const flushDirty = (world: World, dirty: Set<Entity>) => {
	if (dirty.size === 0) return

	const cache = new Map<Entity, boolean>()
	const folderFor = createFolderResolver(worldFolders(world))
	const allEntities = new Set<Entity>()

	const collectChildren = (entity: Entity) => {
		if (allEntities.has(entity)) return
		allEntities.add(entity)
		for (const child of world.query(ChildOf(entity))) {
			collectChildren(child)
		}
	}

	for (const entity of dirty) {
		collectChildren(entity)
	}

	dirty.clear()

	for (const entity of allEntities) {
		if (!entity.isAlive()) {
			continue
		}

		const hasInheritedTrait = hasInherited(entity, cache, folderFor)
		const hasTrait = entity.has(InheritedInvisible)

		if (hasInheritedTrait && !hasTrait) {
			entity.add(InheritedInvisible)
		} else if (!hasInheritedTrait && hasTrait) {
			entity.remove(InheritedInvisible)
		}
	}
}

export const addInheritedInvisibleListeners = (world: World) => {
	const dirty = new Set<Entity>()
	let isScheduled = false

	const schedule = () => {
		if (isScheduled) return
		isScheduled = true

		// Microtask-deferred so a burst of changes is grouped into one subtree walk.
		queueMicrotask(() => {
			isScheduled = false
			flushDirty(world, dirty)
		})
	}

	// A folder change can move any entity in or out of a hidden folder, so it rechecks them all.
	const enqueueAll = () => {
		for (const entity of world.query(Name)) dirty.add(entity)
		schedule()
	}

	const enqueue = (entity: Entity) => {
		if (entity.has(Folder)) {
			enqueueAll()
			return
		}
		dirty.add(entity)
		schedule()
	}

	for (const entity of world.query(Invisible)) {
		enqueue(entity)
	}

	const unsubs = [
		world.onAdd(Invisible, enqueue),
		world.onRemove(Invisible, enqueue),
		// A new entity may land in a folder that is already hidden.
		world.onAdd(Name, enqueue),
		world.onAdd(Folder, enqueueAll),
		world.onChange(Folder, enqueueAll),
		world.onRemove(Folder, enqueueAll),
		world.onAdd(ChildOf, enqueue),
		world.onChange(ChildOf, enqueue),
		world.onRemove(ChildOf, enqueue),
	]

	return () => {
		for (const unsub of unsubs) {
			unsub()
		}
	}
}

export const provideInheritedInvisible = (): void => {
	const world = useWorld()

	$effect(() => addInheritedInvisibleListeners(world))
}
