import { render } from '@testing-library/svelte'
import { Struct } from '@viamrobotics/sdk'
import { flushSync } from 'svelte'
import { describe, expect, it, vi } from 'vitest'

import type { ConfigPropertyChanges } from '#lib/editing/collectConfigPropertyChanges.js'
import type { EmbeddedPropertySaves, PartConfigContext } from '#lib/hooks/usePartConfig.svelte.js'

import { Pose } from '#lib/math/index.js'

import EmbeddedPartConfigHost from './__fixtures__/EmbeddedPartConfigHost.svelte'

vi.mock('#lib/hooks/usePartConfig.svelte.js', (importOriginal) => importOriginal())
vi.mock('#lib/hooks/useFragmentInfo.svelte.js', (importOriginal) => importOriginal())

function configWithArmAt(x: number): Struct {
	return Struct.fromJson({
		components: [
			{
				name: 'arm',
				api: 'rdk:component:arm',
				model: 'fake',
				frame: {
					parent: 'world',
					translation: { x, y: 0, z: 0 },
					orientation: { type: 'ov_degrees', value: { x: 0, y: 0, z: 1, th: 0 } },
				},
			},
		],
	})
}

function renderEmbeddedHost(propertySaves?: EmbeddedPropertySaves) {
	let partConfig: PartConfigContext | undefined
	const setLocalPartConfig = vi.fn<(config: Struct) => void>()

	render(EmbeddedPartConfigHost, {
		current: configWithArmAt(1),
		propertySaves,
		setLocalPartConfig,
		onready: (context) => {
			partConfig = context
		},
	})

	if (partConfig === undefined) {
		throw new Error('EmbeddedPartConfigHost never handed back its context')
	}
	return { partConfig, setLocalPartConfig }
}

function moveArmTo(partConfig: PartConfigContext, x: number) {
	partConfig.updateFrame('arm', 'world', new Pose(x, 0, 0, 0, 0, 1, 0))
	flushSync()
}

describe('canSetAnyProperty for an embedded part config', () => {
	it('is false for a host that saves the whole config', () => {
		const { partConfig } = renderEmbeddedHost()

		expect(partConfig.canSetAnyProperty).toBe(false)
	})

	it('is true for a host that saves through setConfigProperty', () => {
		const { partConfig } = renderEmbeddedHost({
			saved: configWithArmAt(1),
			setConfigPropertyChanges: vi.fn(),
		})

		expect(partConfig.canSetAnyProperty).toBe(true)
	})
})

describe('staging an edit in a host that saves through setConfigProperty', () => {
	it('hands the host the leaf changes from its saved config', () => {
		const setConfigPropertyChanges = vi.fn<(changes: ConfigPropertyChanges) => void>()
		const { partConfig } = renderEmbeddedHost({
			saved: configWithArmAt(1),
			setConfigPropertyChanges,
		})

		moveArmTo(partConfig, 2)

		expect(setConfigPropertyChanges).toHaveBeenLastCalledWith({
			changes: [{ path: 'components.arm.frame.translation.x', value: 2 }],
			removedComponentNames: [],
			hasUnsupportedChanges: false,
		})
	})

	it('still hands the host the whole staged config', () => {
		const { partConfig, setLocalPartConfig } = renderEmbeddedHost({
			saved: configWithArmAt(1),
			setConfigPropertyChanges: vi.fn(),
		})

		moveArmTo(partConfig, 2)

		expect(setLocalPartConfig.mock.lastCall?.[0].toJson()).toMatchObject({
			components: [{ name: 'arm', frame: { translation: { x: 2, y: 0, z: 0 } } }],
		})
	})
})
