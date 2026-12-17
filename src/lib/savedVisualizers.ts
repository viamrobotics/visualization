import type { PartComponent } from '#lib/hooks/usePartConfig.svelte.js'

/**
 * Every saved `visualizer` config that reaches a resource, as `{ name, visualizer }` entries in
 * precedence order, lowest first: what a fragment declares with the part's `fragment_mods`
 * applied, then the part's own component. A name may appear at both levels, and
 * `resolvedAppearanceByComponent` layers them key by key.
 */
export const collectSavedVisualizers = (
	fragmentVisualizers: ReadonlyMap<string, Record<string, unknown>>,
	components: readonly PartComponent[] | undefined
): PartComponent[] => [
	...[...fragmentVisualizers].map(([name, visualizer]) => ({ name, visualizer })),
	...(components ?? []),
]
