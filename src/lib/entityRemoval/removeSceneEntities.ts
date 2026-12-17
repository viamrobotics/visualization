import type { Entity, World } from 'koota'

import { hierarchy, traits } from '#lib/ecs/index.js'

/**
 * Removes `Removable` entities, such as drawn items and dropped files, from the scene. Nothing
 * records them, so this cannot be undone.
 */
export const removeSceneEntities = (world: World, entities: readonly Entity[]): void => {
	for (const entity of entities) {
		if (!world.has(entity)) continue
		// A dropped file's parts mean nothing without it, so they go with it.
		if (entity.has(traits.DroppedFile)) hierarchy.destroyEntityTree(world, entity)
		else entity.destroy()
	}
}
