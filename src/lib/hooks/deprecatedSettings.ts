import type { Settings } from './useSettings.svelte'

/**
 * Copies `value` with `renderArmModels` kept working as an alias of `renderComponentModels`.
 *
 * The alias is not enumerable, so spreading or saving the settings carries the new name alone. An
 * alias passed in as a plain field, as a host merging the old name does, wins over the new name.
 */
export const withDeprecatedSettings = (value: Settings): Settings => {
	const { renderArmModels, ...rest } = value
	const settings: Settings = {
		...rest,
		renderComponentModels: renderArmModels ?? rest.renderComponentModels,
	}

	// Svelte's state proxy calls these with itself as `this`, so the alias stays reactive.
	return Object.defineProperty(settings, 'renderArmModels', {
		configurable: true,
		get(this: Settings) {
			return this.renderComponentModels
		},
		set(this: Settings, models: Settings['renderComponentModels']) {
			this.renderComponentModels = models
		},
	})
}
