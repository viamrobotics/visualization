import type { Entity, World } from 'koota'

import { getContext, setContext } from 'svelte'

import { traits, useWorld } from '#lib/ecs/index.js'

import type { RemovalGroup, RemovalHandler } from './removalHandler'

import { planRemoval } from './planRemoval'
import { removeSceneEntities } from './removeSceneEntities'

export const ENTITY_REMOVAL_CONTEXT_KEY = Symbol('entity-removal')

export interface EntityRemovalContext {
	/** `entities` grouped by the handler that removes each. Unclaimed entities are left out. */
	plan: (entities: readonly Entity[]) => RemovalGroup[]
	/** @returns The unregister function. */
	register: (handler: RemovalHandler) => () => void
}

/** A removal registry for `world`, seeded with the handler for `Removable` entities. */
export const createEntityRemoval = (world: World): EntityRemovalContext => {
	const handlers: RemovalHandler[] = [
		{
			isUndoable: false,
			claims: (entity) => entity.has(traits.Removable),
			remove: (entities) => removeSceneEntities(world, entities),
		},
	]

	return {
		plan: (entities) => planRemoval(handlers, entities),
		register: (handler) => {
			handlers.push(handler)
			return () => {
				const index = handlers.indexOf(handler)
				if (index !== -1) handlers.splice(index, 1)
			}
		},
	}
}

export const provideEntityRemoval = (): EntityRemovalContext => {
	const context = createEntityRemoval(useWorld())
	setContext(ENTITY_REMOVAL_CONTEXT_KEY, context)
	return context
}

export const useEntityRemoval = (part: string): EntityRemovalContext => {
	const context = getContext<EntityRemovalContext | undefined>(ENTITY_REMOVAL_CONTEXT_KEY)
	if (!context) throw new Error(`${part} must be rendered inside an <App>.`)
	return context
}

/** Contributes `handler` for as long as the calling component is mounted. */
export const useRemovalHandler = (part: string, handler: RemovalHandler): void => {
	const removal = useEntityRemoval(part)
	$effect(() => removal.register(handler))
}
