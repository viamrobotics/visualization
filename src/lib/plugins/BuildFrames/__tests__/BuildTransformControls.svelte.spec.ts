import { render } from '@testing-library/svelte'
import { TransformControls } from '@threlte/extras/webgpu'
import { createWorld, type Entity, type World } from 'koota'
import { flushSync } from 'svelte'
import { Matrix4 } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Frame } from '#lib/frame.js'

import { createPartConfigFixture } from '#lib/__tests__/__fixtures__/partConfig.js'
import { traits } from '#lib/ecs/index.js'
import { WORLD_CONTEXT_KEY } from '#lib/ecs/useWorld.js'
import * as useConfigFrames from '#lib/hooks/useConfigFrames.svelte.js'
import * as useFragmentInfo from '#lib/hooks/useFragmentInfo.svelte.js'
import * as usePartConfig from '#lib/hooks/usePartConfig.svelte.js'

import BuildTransformControls from '../BuildTransformControls.svelte'

const FRAME_NAME = 'arm'

const variableBackedFrame: Frame = {
	parent: 'world',
	translation: { x: 1, y: 2, z: 3 },
	orientation: { type: 'ov_degrees', value: { x: 0, y: 0, z: 1, th: 0 } },
}

vi.mock('@threlte/extras/webgpu', () => ({ TransformControls: vi.fn() }))
vi.mock('#lib/three/renderLayers.js', () => ({ isolateTransformControls: vi.fn() }))
vi.mock('#lib/hooks/useSettings.svelte.js', () => ({
	useSettings: () => ({
		current: { transformMode: 'translate', transformSpace: 'world', snapping: false },
	}),
}))
vi.mock('#lib/hooks/useEnvironment.svelte.js', () => ({
	useEnvironment: () => ({ current: { mode: 'build' } }),
}))
vi.mock('#lib/hooks/useControls.svelte.js', () => ({
	useTransformControls: () => ({ setActive: vi.fn() }),
}))
vi.mock('#lib/snapping/useObjectSnapDrag.svelte.js', () => ({
	useObjectSnapDrag: () => ({
		isInverted: false,
		isDragging: false,
		hasTurned: false,
		indicator: undefined,
		end: vi.fn(),
	}),
}))

const selectionOf: { entities: Entity[] } = { entities: [] }

vi.mock('#lib/hooks/useSelectionOrder.svelte.js', () => ({
	useSelectionOrder: () => ({
		get current() {
			return selectionOf.entities
		},
	}),
}))

describe('BuildTransformControls', () => {
	let world: World
	let unmount: () => void

	beforeEach(() => {
		world = createWorld()
		selectionOf.entities = [world.spawn(traits.Name(FRAME_NAME), traits.Editable)]

		vi.mocked(useFragmentInfo.useFragmentInfo).mockReturnValue({
			current: {
				[FRAME_NAME]: {
					id: 'fragment',
					frame: variableBackedFrame,
					variables: { arm_x: 'x' },
					variablePaths: { 'frame.translation.x': 'arm_x' },
				},
			},
		} as ReturnType<typeof useFragmentInfo.useFragmentInfo>)
		vi.mocked(useConfigFrames.useConfigFrames).mockReturnValue({
			unsetFrames: [],
			unresolvedFrames: new Set(),
			current: {},
			fragmentFrames: {},
			effectiveFrames: new Map([[FRAME_NAME, variableBackedFrame]]),
			obstacleFrames: {},
		} as unknown as ReturnType<typeof useConfigFrames.useConfigFrames>)
	})

	afterEach(() => {
		unmount()
		world.destroy()
	})

	const mountWith = (canSetAnyProperty: boolean) => {
		vi.mocked(usePartConfig.usePartConfig).mockReturnValue(
			createPartConfigFixture({ canSetAnyProperty })
		)
		selectionOf.entities[0].add(traits.WorldMatrix(new Matrix4()))
		;({ unmount } = render(BuildTransformControls, {
			context: new Map([[WORLD_CONTEXT_KEY, world]]),
		}))
		flushSync()
	}

	it('mounts the gizmo for a variable-backed frame when any property can be set', () => {
		mountWith(true)

		expect(TransformControls).toHaveBeenCalledTimes(1)
	})

	it('does not mount the gizmo for a variable-backed frame when properties cannot be set', () => {
		mountWith(false)

		expect(TransformControls).not.toHaveBeenCalled()
	})
})
