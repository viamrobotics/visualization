import type { Entity, World } from 'koota'

import { collectSelectableSubtree } from './collectSelectableSubtree'
import { selectOnly } from './selectOnly'
import * as traits from './traits'

/**
 * Selects each root with its selectable descendants.
 *
 * @param mode `replace` makes them the whole selection. `toggle` adds them to it, or takes them
 *   out when every one is already selected.
 */
export const selectSubtrees = (
	world: World,
	roots: Iterable<Entity>,
	mode: 'replace' | 'toggle'
): void => {
	const picked = new Set<Entity>()
	for (const root of roots) {
		collectSelectableSubtree(world, root, picked)
	}

	if (mode === 'replace') {
		selectOnly(world, ...picked)
		return
	}

	const isAllSelected = [...picked].every((entity) => entity.has(traits.Selected))
	for (const entity of picked) {
		if (isAllSelected) entity.remove(traits.Selected)
		else if (!entity.has(traits.Selected)) entity.add(traits.Selected)
	}
}
