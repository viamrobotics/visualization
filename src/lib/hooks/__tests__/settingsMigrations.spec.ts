import { describe, expect, it } from 'vitest'

import { migrateStoredSettings, SETTINGS_MIGRATION_COUNT } from '../settingsMigrations'

describe('migrateStoredSettings', () => {
	it('drops the bookkeeping field from what it returns', () => {
		const migrated = migrateStoredSettings({ migrationsApplied: SETTINGS_MIGRATION_COUNT })

		expect(migrated).not.toHaveProperty('migrationsApplied')
	})

	it('carries a saved arm models choice over to the component models setting', () => {
		const migrated = migrateStoredSettings({ migrationsApplied: 2, renderArmModels: 'colliders' })

		expect(migrated).toEqual({ renderComponentModels: 'colliders' })
	})

	it('leaves the component models default alone when no choice was saved', () => {
		const migrated = migrateStoredSettings({ migrationsApplied: 2 })

		expect(migrated).not.toHaveProperty('renderComponentModels')
	})
})
