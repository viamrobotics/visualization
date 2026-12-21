import type { Entity } from 'koota'

import { isSelectable } from '#lib/ecs/index.js'

import type { TreeNode } from './buildTree'

/** Every row under `nodes`, at any depth, that select all may take. Folder rows have nothing to select. */
export const collectSelectableRows = (
	nodes: readonly TreeNode[],
	into: Entity[] = []
): Entity[] => {
	for (const node of nodes) {
		if (!node.folder && isSelectable(node.entity)) into.push(node.entity)
		collectSelectableRows(node.children ?? [], into)
	}

	return into
}
