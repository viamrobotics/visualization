import { describe, expect, it } from 'vitest'

import type { Settings } from '#lib/hooks/useSettings.svelte.js'

import { Snapshot } from '#lib/buf/draw/v1/snapshot_pb.js'

import { applySceneMetadata } from '../snapshot'

describe('applySceneMetadata', () => {
	it.each([
		{ saved: 'RENDER_ARM_MODELS_COLLIDERS', models: 'colliders' },
		{ saved: 'RENDER_ARM_MODELS_COLLIDERS_AND_MODEL', models: 'colliders+model' },
		{ saved: 'RENDER_ARM_MODELS_MODEL', models: 'model' },
	])('reads $saved from a saved JSON snapshot', ({ saved, models }) => {
		// The wire names predate the component models setting, and saved snapshots carry them.
		const snapshot = Snapshot.fromJsonString(
			JSON.stringify({ sceneMetadata: { renderArmModels: saved } })
		)

		const settings = applySceneMetadata({} as Settings, snapshot.sceneMetadata!)

		expect(settings.renderComponentModels).toBe(models)
	})
})
