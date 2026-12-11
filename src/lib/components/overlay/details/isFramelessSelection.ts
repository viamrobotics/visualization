import type { Entity } from 'koota'

import { traits } from '#lib/ecs/index.js'

/**
 * Whether every selected entity is a component without a frame, so the selection has nothing in
 * the scene to show details for. A saved pose also carries `FramelessComponent`, but it is not a
 * component, so a selection with one is not frameless.
 */
export function isFramelessSelection(entities: readonly Entity[]): boolean {
	return (
		entities.length > 0 &&
		entities.every(
			(entity) => entity.has(traits.FramelessComponent) && !entity.has(traits.SavedPose)
		)
	)
}
