import type { Entity } from 'koota'

import { getContext, setContext } from 'svelte'

const VIEW_EXCLUSIONS_CONTEXT_KEY = Symbol('view-exclusions')

/** Hides a renderer's own objects for `entities`, and returns what puts them back. */
export type HideEntities = (entities: readonly Entity[]) => () => void

export interface ViewExclusions {
	/** Lets a renderer take part in `drawWithout`. Returns the unregister. */
	register: (hide: HideEntities) => () => void
	/**
	 * Runs `draw` with every registered renderer's objects for `entities` hidden, then restores
	 * them. For a secondary view that must leave some entities out, such as a point-of-view render
	 * from inside a camera's own geometry.
	 */
	drawWithout: (entities: readonly Entity[], draw: () => void) => void
}

export const provideViewExclusions = (): ViewExclusions => {
	const hiders = new Set<HideEntities>()

	const context: ViewExclusions = {
		register: (hide) => {
			hiders.add(hide)
			return () => hiders.delete(hide)
		},
		drawWithout: (entities, draw) => {
			const restores = [...hiders].map((hide) => hide(entities))
			try {
				draw()
			} finally {
				for (const restore of restores) restore()
			}
		},
	}

	setContext(VIEW_EXCLUSIONS_CONTEXT_KEY, context)
	return context
}

export const useViewExclusions = (part: string): ViewExclusions => {
	const context = getContext<ViewExclusions | undefined>(VIEW_EXCLUSIONS_CONTEXT_KEY)
	if (!context) throw new Error(`${part} must be rendered inside a <SceneProviders>.`)
	return context
}
