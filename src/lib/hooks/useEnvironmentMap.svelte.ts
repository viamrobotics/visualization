import type { DataTexture } from 'three'

import { getContext, setContext } from 'svelte'

export interface ImportedEnvironmentMap {
	/** The file name it was imported from. */
	name: string
	texture: DataTexture
}

/** Holds the imported environment map. Each replaced or reset map's texture is disposed. */
export const createEnvironmentMap = () => {
	let current = $state.raw<ImportedEnvironmentMap>()

	function replace(next: ImportedEnvironmentMap | undefined) {
		current?.texture.dispose()
		current = next
	}

	return {
		/** `undefined` while the bundled studio map is in use. */
		get current() {
			return current
		},

		set: (map: ImportedEnvironmentMap) => replace(map),

		/** Returns to the bundled studio map. */
		reset: () => replace(undefined),
	}
}

export type EnvironmentMapContext = ReturnType<typeof createEnvironmentMap>

const key = Symbol('environment-map-context')

export const provideEnvironmentMap = () => {
	const environmentMap = createEnvironmentMap()
	// Frees the imported texture when the visualizer unmounts.
	$effect(() => () => environmentMap.reset())
	setContext<EnvironmentMapContext>(key, environmentMap)
}

export const useEnvironmentMap = (part: string) => {
	const environmentMap = getContext<EnvironmentMapContext | undefined>(key)
	if (environmentMap === undefined) {
		throw new Error(`${part} must be rendered inside a <Visualizer>.`)
	}
	return environmentMap
}
