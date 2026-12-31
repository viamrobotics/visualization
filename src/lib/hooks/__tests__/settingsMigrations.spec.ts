import { describe, expect, it } from 'vitest'

import { migrateStoredSettings, SETTINGS_MIGRATION_COUNT } from '../settingsMigrations'

describe('migrateStoredSettings', () => {
	it('drops the bookkeeping field from what it returns', () => {
		const migrated = migrateStoredSettings({ migrationsApplied: SETTINGS_MIGRATION_COUNT })

		expect(migrated).not.toHaveProperty('migrationsApplied')
	})

	it('moves a saved arm models choice to drawing component models alone', () => {
		const migrated = migrateStoredSettings({ migrationsApplied: 2, renderArmModels: 'colliders' })

		expect(migrated).toEqual({ renderComponentModels: 'model' })
	})

	it('keeps a component models choice made after the default changed', () => {
		const migrated = migrateStoredSettings({
			migrationsApplied: SETTINGS_MIGRATION_COUNT,
			renderComponentModels: 'colliders',
		})

		expect(migrated).toEqual({ renderComponentModels: 'colliders' })
	})
})
