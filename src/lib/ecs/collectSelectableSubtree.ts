import type { Entity, World } from 'koota'

import { clickSelectionTarget } from './clickSelectionTarget'
import { isSelectable } from './isSelectable'
import { ChildOf } from './relations'

/**
 * `root` and every `ChildOf` descendant a bulk selection may take, each mapped to what a click
 * on it selects, so an obstacle's shapes collapse into the obstacle.
 *
 * @param into Collects across several roots without repeating an entity.
 */
export const collectSelectableSubtree = (
	world: World,
	root: Entity,
	into: Set<Entity> = new Set()
): Set<Entity> => {
	if (isSelectable(root)) into.add(clickSelectionTarget(root))

	for (const child of world.query(ChildOf(root))) {
		collectSelectableSubtree(world, child, into)
	}

	return into
}
