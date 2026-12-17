import type { Entity } from 'koota'

import { getContext, setContext } from 'svelte'

import { traits, useWorld } from '#lib/ecs/index.js'

import type { RemovalGroup, RemovalHandler } from './removalHandler'

import { planRemoval } from './planRemoval'
import { removeSceneEntities } from './removeSceneEntities'

const ENTITY_REMOVAL_KEY = Symbol('entity-removal')

interface EntityRemovalContext {
	/** `entities` grouped by the handler that removes each. Unclaimed entities are left out. */
	plan: (entities: readonly Entity[]) => RemovalGroup[]
	/** @returns The unregister function. */
	register: (handler: RemovalHandler) => () => void
}

/** Provides the removal registry, seeded with the handler for `Removable` entities. */
export const provideEntityRemoval = (): EntityRemovalContext => {
	const world = useWorld()
	const handlers: RemovalHandler[] = [
		{
			isUndoable: false,
			claims: (entity) => entity.has(traits.Removable),
			remove: (entities) => removeSceneEntities(world, entities),
		},
	]

	const context: EntityRemovalContext = {
		plan: (entities) => planRemoval(handlers, entities),
		register: (handler) => {
			handlers.push(handler)
			return () => {
				const index = handlers.indexOf(handler)
				if (index !== -1) handlers.splice(index, 1)
			}
		},
	}

	setContext(ENTITY_REMOVAL_KEY, context)
	return context
}

export const useEntityRemoval = (part: string): EntityRemovalContext => {
	const context = getContext<EntityRemovalContext | undefined>(ENTITY_REMOVAL_KEY)
	if (!context) throw new Error(`${part} must be rendered inside an <App>.`)
	return context
}

/** Contributes `handler` for as long as the calling component is mounted. */
export const useRemovalHandler = (part: string, handler: RemovalHandler): void => {
	const removal = useEntityRemoval(part)
	$effect(() => removal.register(handler))
}
