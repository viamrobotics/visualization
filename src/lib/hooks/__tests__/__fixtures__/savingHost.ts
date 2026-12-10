import { render } from '@testing-library/svelte'
import { Struct } from '@viamrobotics/sdk'
import { flushSync } from 'svelte'
import { vi } from 'vitest'

import type { Frame } from '#lib/frame.js'
import type { PartConfigContext } from '#lib/hooks/usePartConfig.svelte.js'

import { Pose } from '#lib/math/index.js'

import SavingPartConfigHost from './SavingPartConfigHost.svelte'

export function frameAt(x: number, y = 0): Frame {
	return {
		parent: 'world',
		translation: { x, y, z: 0 },
		orientation: { type: 'ov_degrees', value: { x: 0, y: 0, z: 1, th: 0 } },
	}
}

export function serverConfigWith(frame: Frame, attributes: Record<string, unknown> = {}): Struct {
	return Struct.fromJson({
		components: [{ name: 'arm', api: 'rdk:component:arm', model: 'fake', attributes, frame }],
	} as never)
}

export function renderSavingHost() {
	let partConfig: PartConfigContext | undefined
	const onerror = vi.fn<(message: string) => void>()

	render(SavingPartConfigHost, {
		onready: (context) => {
			partConfig = context
		},
		onerror,
	})
	flushSync()

	if (partConfig === undefined) {
		throw new Error('SavingPartConfigHost never handed back its context')
	}
	return { partConfig, onerror }
}

export function moveArm(partConfig: PartConfigContext, x: number, y = 0) {
	partConfig.updateFrame('arm', 'world', new Pose(x, y, 0, 0, 0, 1, 0))
	flushSync()
}
