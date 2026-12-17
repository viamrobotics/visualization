import type { FragmentMods } from '#lib/fragmentComponents.js'
import type { FragmentInfo } from '#lib/hooks/useFragmentInfo.svelte.js'

import { isJsonObject, type JsonObject } from '#lib/jsonObject.js'
import { deleteAtPath, setAtPath } from '#lib/jsonPathEdits.js'

// Not structuredClone: a host's fragment info may be a Svelte state proxy, which it cannot clone.
const copyJson = (value: unknown): unknown => {
	if (Array.isArray(value)) return value.map((entry) => copyJson(entry))
	if (!isJsonObject(value)) return value
	return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, copyJson(entry)]))
}

const copyRecord = (value: JsonObject): JsonObject => copyJson(value) as JsonObject

/** Every mod the part's `fragment_mods` hold for `fragmentId`, across each import of it. */
const collectModsFor = (
	fragmentMods: readonly FragmentMods[],
	fragmentId: string
): JsonObject[] => {
	const mods: JsonObject[] = []
	for (const entry of fragmentMods) {
		if (entry.fragment_id !== fragmentId) continue
		for (const mod of entry.mods ?? []) {
			if (isJsonObject(mod)) mods.push(mod)
		}
	}
	return mods
}

/**
 * Replays `mods` over the `visualizer` config a fragment declares for `componentName`. A `$set`
 * of `components.<name>.visualizer` replaces it, and one beneath it patches one field. An
 * `$unset`, or a `$set` to `null`, removes what it addresses.
 */
const resolveFragmentVisualizer = (
	componentName: string,
	base: JsonObject | undefined,
	mods: readonly JsonObject[]
): JsonObject => {
	const visualizerPath = `components.${componentName}.visualizer`
	const patchPrefix = `${visualizerPath}.`
	let visualizer: JsonObject = base === undefined ? {} : copyRecord(base)

	for (const mod of mods) {
		for (const [operator, operand] of Object.entries(mod)) {
			if (!isJsonObject(operand)) continue

			for (const [path, value] of Object.entries(operand)) {
				if (path !== visualizerPath && !path.startsWith(patchPrefix)) continue

				const isRemoval = operator === '$unset' || (operator === '$set' && value === null)
				if (operator !== '$set' && !isRemoval) continue

				if (path === visualizerPath) {
					visualizer = !isRemoval && isJsonObject(value) ? copyRecord(value) : {}
					continue
				}

				const segments = path.slice(patchPrefix.length).split('.')
				if (isRemoval) deleteAtPath(visualizer, segments)
				else setAtPath(visualizer, segments, copyJson(value))
			}
		}
	}

	return visualizer
}

/**
 * The `visualizer` config each fragment-provided component resolves to once the part's
 * `fragment_mods` apply, by component name. A component left with an empty config is omitted.
 *
 * Every `fragment_mods` entry sharing the component's fragment id applies, not only the first,
 * since a part that imports one fragment twice writes an entry per import.
 */
export const resolveFragmentVisualizers = (
	fragmentInfo: Readonly<Record<string, FragmentInfo>>,
	fragmentMods: readonly FragmentMods[] | undefined
): Map<string, JsonObject> => {
	const resolved = new Map<string, JsonObject>()

	for (const [componentName, info] of Object.entries(fragmentInfo)) {
		const visualizer = resolveFragmentVisualizer(
			componentName,
			info.visualizer,
			collectModsFor(fragmentMods ?? [], info.id)
		)
		if (Object.keys(visualizer).length > 0) resolved.set(componentName, visualizer)
	}

	return resolved
}
