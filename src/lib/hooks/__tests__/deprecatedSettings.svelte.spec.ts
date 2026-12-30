import { flushSync } from 'svelte'
import { describe, expect, it } from 'vitest'

import type { Settings } from '../useSettings.svelte'

import { withDeprecatedSettings } from '../deprecatedSettings'

const settingsWith = (fields: Partial<Settings>) => fields as Settings

describe('withDeprecatedSettings', () => {
	it('drives the component models setting through the old name, reactively', () => {
		const settings = $state(
			withDeprecatedSettings(settingsWith({ renderComponentModels: 'colliders' }))
		)
		const seen: unknown[] = []
		const stop = $effect.root(() => {
			$effect(() => {
				seen.push([settings.renderComponentModels, settings.renderArmModels])
			})
		})
		flushSync()

		settings.renderArmModels = 'model'
		flushSync()
		settings.renderComponentModels = 'colliders+model'
		flushSync()
		stop()

		expect(seen).toEqual([
			['colliders', 'colliders'],
			['model', 'model'],
			['colliders+model', 'colliders+model'],
		])
	})

	it('applies the old name when a host merges it in', () => {
		const current = withDeprecatedSettings(settingsWith({ renderComponentModels: 'colliders' }))

		const merged = withDeprecatedSettings({ ...current, renderArmModels: 'model' })

		expect(merged.renderComponentModels).toBe('model')
	})

	it('saves the new name alone', () => {
		const settings = $state(
			withDeprecatedSettings(settingsWith({ renderComponentModels: 'model' }))
		)

		expect(Object.keys($state.snapshot(settings))).toEqual(['renderComponentModels'])
	})
})
