import type { EnvironmentMode } from '#lib/hooks/useEnvironment.svelte.js'
import type { PartComponent } from '#lib/hooks/usePartConfig.svelte.js'

import {
	layeredAppearance,
	NO_SAVED_APPEARANCE,
	type SavedAppearance,
	savedAppearanceOf,
} from '#lib/resourceAppearance.js'

/**
 * How each resource is drawn in `mode`, by component name. Build mode edits the saved
 * `visualizer` config, so it draws that alone. Every other mode lays the session's unsaved edits
 * over it. A session edit may name a resource no saved config does, such as a frame the machine
 * reports and nothing configures.
 *
 * @param saved Saved `visualizer` configs, lowest precedence first, such as
 *   `collectSavedVisualizers` returns. Entries that share a name layer key by key, so a later one
 *   wins only the keys it sets.
 */
export const resolvedAppearanceByComponent = (
	saved: readonly PartComponent[] | undefined,
	session: ReadonlyMap<string, Record<string, unknown>>,
	mode: EnvironmentMode | 'none'
): Map<string, SavedAppearance> => {
	const resolved = new Map<string, SavedAppearance>()
	for (const component of saved ?? []) {
		const below = resolved.get(component.name)
		const own = savedAppearanceOf(component)
		resolved.set(component.name, below ? layeredAppearance(below, own) : own)
	}
	if (mode === 'build') return resolved

	for (const [name, visualizer] of session) {
		resolved.set(
			name,
			layeredAppearance(
				resolved.get(name) ?? NO_SAVED_APPEARANCE,
				savedAppearanceOf({ name, visualizer })
			)
		)
	}

	return resolved
}
