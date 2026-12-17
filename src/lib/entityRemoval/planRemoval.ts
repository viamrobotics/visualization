import type { Entity } from 'koota'

import type { RemovalGroup, RemovalHandler } from './removalHandler'

/**
 * Groups `entities` by the first handler that claims each, in registration order. An entity no
 * handler claims is left out, so a selection that mixes in, say, a live point cloud still
 * removes the rest.
 */
export const planRemoval = (
	handlers: readonly RemovalHandler[],
	entities: readonly Entity[]
): RemovalGroup[] => {
	const claimed = new Map<RemovalHandler, Entity[]>()

	for (const entity of entities) {
		const handler = handlers.find((candidate) => candidate.claims(entity))
		if (!handler) continue

		const group = claimed.get(handler)
		if (group) group.push(entity)
		else claimed.set(handler, [entity])
	}

	return [...claimed].map(([handler, claimedEntities]) => ({ handler, entities: claimedEntities }))
}
