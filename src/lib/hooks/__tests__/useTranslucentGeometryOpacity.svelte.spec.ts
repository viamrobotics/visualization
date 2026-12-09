import { render } from '@testing-library/svelte'
import { createWorld, type World } from 'koota'
import { flushSync, tick } from 'svelte'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { traits } from '#lib/ecs/index.js'
import { WORLD_CONTEXT_KEY } from '#lib/ecs/useWorld.js'

import type { useSettings } from '../useSettings.svelte'

import TranslucentGeometryOpacityHost from './__fixtures__/TranslucentGeometryOpacityHost.svelte'

describe('useTranslucentGeometryOpacity', () => {
	let world: World
	let settings: ReturnType<typeof useSettings>

	beforeEach(() => {
		world = createWorld()
		render(TranslucentGeometryOpacityHost, {
			props: { onsettings: (given) => (settings = given) },
			context: new Map([[WORLD_CONTEXT_KEY, world]]),
		})
	})

	afterEach(() => {
		world.destroy()
	})

	it('gives a newly spawned translucent geometry the default geometry opacity', async () => {
		const entity = world.spawn(traits.TranslucentGeometry)

		await tick()

		expect(entity.get(traits.Opacity)).toBe(0.5)
	})

	it('multiplies the setting by the entity’s scale', async () => {
		const entity = world.spawn(traits.TranslucentGeometry({ scale: 0.5 }))

		await tick()

		expect(entity.get(traits.Opacity)).toBe(0.25)
	})

	it('rewrites an existing entity’s opacity when the setting changes', async () => {
		const entity = world.spawn(traits.TranslucentGeometry)
		await tick()

		settings.current.geometryOpacity = 0.8
		flushSync()

		expect(entity.get(traits.Opacity)).toBe(0.8)
	})

	it('leaves the opacity of an entity without the trait alone', async () => {
		const entity = world.spawn(traits.Opacity(0.3))

		settings.current.geometryOpacity = 0.8
		await tick()

		expect(entity.get(traits.Opacity)).toBe(0.3)
	})
})
