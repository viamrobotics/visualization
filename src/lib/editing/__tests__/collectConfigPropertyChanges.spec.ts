import { describe, expect, it } from 'vitest'

import type { Frame } from '#lib/frame.js'
import type { FragmentInfo } from '#lib/hooks/useFragmentInfo.svelte.js'
import type { PartComponent, PartConfig, PartModule } from '#lib/hooks/usePartConfig.svelte.js'

import { collectConfigPropertyChanges } from '#lib/editing/collectConfigPropertyChanges.js'

const FRAGMENT_ID = 'fragment-1'

const fragmentInfo: Record<string, FragmentInfo> = {
	'frag-arm': {
		id: FRAGMENT_ID,
		frame: buildFrameAt(30),
		variables: { arm_x: '30' },
		variablePaths: { 'frame.translation.x': 'arm_x' },
	},
}

const registryModule: PartModule = {
	type: 'registry',
	name: 'my-module',
	module_id: 'acme:my-module',
	version: '1.0.0',
}

function buildFrameAt(x: number, y = 0, z = 0): Frame {
	return {
		parent: 'world',
		translation: { x, y, z },
		orientation: { type: 'ov_degrees', value: { x: 0, y: 0, z: 1, th: 0 } },
	}
}

function buildPartWith(frame?: Frame): PartConfig {
	return { components: [{ name: 'arm', model: 'fake', ...(frame && { frame }) }] }
}

function buildPartOf(...components: PartComponent[]): PartConfig {
	return { components }
}

function buildFragmentModsOf(...mods: Record<string, unknown>[]): PartConfig {
	return { components: [], fragment_mods: [{ fragment_id: FRAGMENT_ID, mods }] }
}

describe('collectConfigPropertyChanges frames', () => {
	it('sends a moved part frame as the one leaf that changed', () => {
		const { changes } = collectConfigPropertyChanges(
			buildPartWith(buildFrameAt(1)),
			buildPartWith(buildFrameAt(5)),
			{}
		)

		expect(changes).toEqual([{ path: 'components.arm.frame.translation.x', value: 5 }])
	})

	it('sends a fragment frame staged as a mod as a leaf path, never the mod', () => {
		const { changes } = collectConfigPropertyChanges(
			buildFragmentModsOf(),
			buildFragmentModsOf({ $set: { 'components.frag-arm.frame.translation.y': 12 } }),
			fragmentInfo
		)

		expect(changes).toEqual([{ path: 'components.frag-arm.frame.translation.y', value: 12 }])
	})

	it('sends a variable-backed field as a leaf path, so the server can update the variable', () => {
		const { changes } = collectConfigPropertyChanges(
			buildFragmentModsOf(),
			buildFragmentModsOf({ $set: { 'components.frag-arm.frame': buildFrameAt(44) } }),
			fragmentInfo
		)

		expect(changes).toEqual([{ path: 'components.frag-arm.frame.translation.x', value: 44 }])
	})

	it('edits a frame a whole-frame set mod already overrides through its leaves', () => {
		const { changes } = collectConfigPropertyChanges(
			buildFragmentModsOf({ $set: { 'components.frag-arm.frame': buildFrameAt(40) } }),
			buildFragmentModsOf({ $set: { 'components.frag-arm.frame': buildFrameAt(40, 7) } }),
			fragmentInfo
		)

		expect(changes).toEqual([{ path: 'components.frag-arm.frame.translation.y', value: 7 }])
	})

	it('sends a resized geometry as its changed dimension', () => {
		const { changes } = collectConfigPropertyChanges(
			buildPartWith({ ...buildFrameAt(0), geometry: { type: 'box', x: 10, y: 10, z: 10 } }),
			buildPartWith({ ...buildFrameAt(0), geometry: { type: 'box', x: 10, y: 25, z: 10 } }),
			{}
		)

		expect(changes).toEqual([{ path: 'components.arm.frame.geometry.y', value: 25 }])
	})

	it('sends a geometry whose type changed whole, so no box leaves linger on the sphere', () => {
		const { changes } = collectConfigPropertyChanges(
			buildPartWith({ ...buildFrameAt(0), geometry: { type: 'box', x: 10, y: 10, z: 10 } }),
			buildPartWith({ ...buildFrameAt(0), geometry: { type: 'sphere', r: 4 } }),
			{}
		)

		expect(changes).toEqual([
			{ path: 'components.arm.frame.geometry', value: { type: 'sphere', r: 4 } },
		])
	})

	it('sends an orientation whose type changed whole', () => {
		const quaternion: Frame = {
			...buildFrameAt(0),
			orientation: { type: 'quaternion', value: { x: 0, y: 0, z: 0, w: 1 } },
		}

		const { changes } = collectConfigPropertyChanges(
			buildPartWith(buildFrameAt(0)),
			buildPartWith(quaternion),
			{}
		)

		expect(changes).toEqual([
			{ path: 'components.arm.frame.orientation', value: quaternion.orientation },
		])
	})

	it('sends a frame added to a component that had none whole', () => {
		const { changes } = collectConfigPropertyChanges(
			buildPartWith(),
			buildPartWith(buildFrameAt(3)),
			{}
		)

		expect(changes).toEqual([{ path: 'components.arm.frame', value: buildFrameAt(3) }])
	})

	it('sends no change for a removed part frame, since the server would store a null', () => {
		const { changes } = collectConfigPropertyChanges(
			buildPartWith(buildFrameAt(3)),
			buildPartWith(),
			{}
		)

		expect(changes).toEqual([])
	})

	it('sends a part frame whose geometry was removed whole, never a null leaf', () => {
		const { changes } = collectConfigPropertyChanges(
			buildPartWith({ ...buildFrameAt(0), geometry: { type: 'box', x: 10, y: 10, z: 10 } }),
			buildPartWith(buildFrameAt(0)),
			{}
		)

		expect(changes).toEqual([{ path: 'components.arm.frame', value: buildFrameAt(0) }])
	})

	it('sends a geometry removed from a fragment frame as a null leaf, which keeps its variables', () => {
		const { changes } = collectConfigPropertyChanges(
			buildFragmentModsOf({
				$set: { 'components.frag-arm.frame.geometry': { type: 'sphere', r: 4 } },
			}),
			buildFragmentModsOf(),
			fragmentInfo
		)

		expect(changes).toEqual([{ path: 'components.frag-arm.frame.geometry', value: null }])
	})

	it('sends a fragment frame an unset mod removed as null', () => {
		const { changes } = collectConfigPropertyChanges(
			buildFragmentModsOf(),
			buildFragmentModsOf({ $unset: { 'components.frag-arm.frame': '' } }),
			fragmentInfo
		)

		expect(changes).toEqual([{ path: 'components.frag-arm.frame', value: null }])
	})

	it('sends nothing for a frame edited and then put back to the server value', () => {
		const { changes } = collectConfigPropertyChanges(
			buildFragmentModsOf(),
			buildFragmentModsOf({ $set: { 'components.frag-arm.frame': buildFrameAt(30) } }),
			fragmentInfo
		)

		expect(changes).toEqual([])
	})

	it('sends nothing for orientation noise inside the tolerance', () => {
		const noisy: Frame = {
			...buildFrameAt(0),
			orientation: { type: 'ov_degrees', value: { x: 1e-9, y: 0, z: 0.9999999999, th: 1e-8 } },
		}

		const { changes } = collectConfigPropertyChanges(
			buildPartWith(buildFrameAt(0)),
			buildPartWith(noisy),
			{}
		)

		expect(changes).toEqual([])
	})

	it('sends a numeric change just past the tolerance', () => {
		const { changes } = collectConfigPropertyChanges(
			buildPartWith(buildFrameAt(0)),
			buildPartWith(buildFrameAt(0.00001)),
			{}
		)

		expect(changes).toEqual([{ path: 'components.arm.frame.translation.x', value: 0.00001 }])
	})
})

describe('collectConfigPropertyChanges components, attributes, visualizer and modules', () => {
	it('sends a created component whole, with no separate frame change', () => {
		const created: PartComponent = {
			name: 'cam',
			api: 'rdk:component:camera',
			frame: buildFrameAt(2),
		}

		const { changes, removedComponentNames } = collectConfigPropertyChanges(
			buildPartWith(),
			buildPartOf({ name: 'arm', model: 'fake' }, created),
			{}
		)

		expect(changes).toEqual([{ path: 'components.cam', value: created }])
		expect(removedComponentNames).toEqual([])
	})

	it('sends an edited attribute as its leaf path', () => {
		const baseline = buildPartOf({ name: 'arm', attributes: { speed: 1, nested: { a: 1, b: 2 } } })
		const staged = buildPartOf({ name: 'arm', attributes: { speed: 1, nested: { a: 1, b: 3 } } })

		const { changes } = collectConfigPropertyChanges(baseline, staged, {})

		expect(changes).toEqual([{ path: 'components.arm.attributes.nested.b', value: 3 }])
	})

	it('sends the whole attributes object when a key was removed, never a null leaf', () => {
		const baseline = buildPartOf({ name: 'arm', attributes: { speed: 1, extra: true } })
		const staged = buildPartOf({ name: 'arm', attributes: { speed: 1 } })

		const { changes } = collectConfigPropertyChanges(baseline, staged, {})

		expect(changes).toEqual([{ path: 'components.arm.attributes', value: { speed: 1 } }])
	})

	it('sends the attributes object whole when one of its keys holds a dot', () => {
		const { changes } = collectConfigPropertyChanges(
			buildPartOf({ name: 'arm', attributes: { 'a.b': 1, speed: 2 } }),
			buildPartOf({ name: 'arm', attributes: { 'a.b': 5, speed: 2 } }),
			{}
		)

		expect(changes).toEqual([{ path: 'components.arm.attributes', value: { 'a.b': 5, speed: 2 } }])
	})

	it('sends only the nested level whole when a dotted key sits below it', () => {
		const { changes } = collectConfigPropertyChanges(
			buildPartOf({ name: 'arm', attributes: { speed: 2, pins: { 'gpio.1': 'in' } } }),
			buildPartOf({ name: 'arm', attributes: { speed: 3, pins: { 'gpio.1': 'out' } } }),
			{}
		)

		expect(changes).toEqual([
			{ path: 'components.arm.attributes.speed', value: 3 },
			{ path: 'components.arm.attributes.pins', value: { 'gpio.1': 'out' } },
		])
	})

	it('sends attributes added to a component that had none whole', () => {
		const { changes } = collectConfigPropertyChanges(
			buildPartOf({ name: 'arm' }),
			buildPartOf({ name: 'arm', attributes: { speed: 1 } }),
			{}
		)

		expect(changes).toEqual([{ path: 'components.arm.attributes', value: { speed: 1 } }])
	})

	it('sends an attribute changed from 1e-7 to 0, since the frame tolerance does not apply', () => {
		const baseline = buildPartOf({ name: 'arm', attributes: { gain: 1e-7 } })
		const staged = buildPartOf({ name: 'arm', attributes: { gain: 0 } })

		const { changes } = collectConfigPropertyChanges(baseline, staged, {})

		expect(changes).toEqual([{ path: 'components.arm.attributes.gain', value: 0 }])
	})

	it('sends an edited visualizer field as its leaf path', () => {
		const baseline = buildPartOf({ name: 'arm', visualizer: { color: 'red', opacity: 1 } })
		const staged = buildPartOf({ name: 'arm', visualizer: { color: 'red', opacity: 0.5 } })

		const { changes } = collectConfigPropertyChanges(baseline, staged, {})

		expect(changes).toEqual([{ path: 'components.arm.visualizer.opacity', value: 0.5 }])
	})

	it('sends an empty object for a visualizer the staged component dropped', () => {
		const { changes } = collectConfigPropertyChanges(
			buildPartOf({ name: 'arm', visualizer: { color: 'red' } }),
			buildPartOf({ name: 'arm' }),
			{}
		)

		expect(changes).toEqual([{ path: 'components.arm.visualizer', value: {} }])
	})

	it('sends an added module whole, keyed by name', () => {
		const { changes, hasUnsupportedChanges } = collectConfigPropertyChanges(
			{ ...buildPartWith(), modules: [] },
			{ ...buildPartWith(), modules: [registryModule] },
			{}
		)

		expect(changes).toEqual([{ path: 'modules.my-module', value: registryModule }])
		expect(hasUnsupportedChanges).toBe(false)
	})

	it('lists a deleted component and sends no change for it', () => {
		const { changes, removedComponentNames, hasUnsupportedChanges } = collectConfigPropertyChanges(
			buildPartOf({ name: 'arm', frame: buildFrameAt(1) }, { name: 'cam' }),
			buildPartOf({ name: 'cam' }),
			{}
		)

		expect(removedComponentNames).toEqual(['arm'])
		expect(changes).toEqual([])
		expect(hasUnsupportedChanges).toBe(false)
	})

	it('carries the frame in the create when a component is renamed', () => {
		const renamed: PartComponent = { name: 'arm2', model: 'fake', frame: buildFrameAt(1) }

		const { changes, removedComponentNames } = collectConfigPropertyChanges(
			buildPartWith(buildFrameAt(1)),
			buildPartOf(renamed),
			{}
		)

		expect(removedComponentNames).toEqual(['arm'])
		expect(changes).toEqual([{ path: 'components.arm2', value: renamed }])
	})

	it('sends nothing for a component created and deleted in one session', () => {
		const result = collectConfigPropertyChanges(
			buildPartWith(buildFrameAt(1)),
			buildPartWith(buildFrameAt(1)),
			{}
		)

		expect(result).toEqual({ changes: [], removedComponentNames: [], hasUnsupportedChanges: false })
	})

	it('orders a mixed save as module add, component create, then frame move', () => {
		const created: PartComponent = { name: 'cam', frame: buildFrameAt(9) }

		const result = collectConfigPropertyChanges(
			{ components: [{ name: 'arm', frame: buildFrameAt(1) }, { name: 'old' }] },
			{
				components: [{ name: 'arm', frame: buildFrameAt(4) }, created],
				modules: [registryModule],
			},
			{}
		)

		expect(result).toEqual({
			changes: [
				{ path: 'modules.my-module', value: registryModule },
				{ path: 'components.cam', value: created },
				{ path: 'components.arm.frame.translation.x', value: 4 },
			],
			removedComponentNames: ['old'],
			hasUnsupportedChanges: false,
		})
	})
})

describe('collectConfigPropertyChanges hasUnsupportedChanges', () => {
	it('is true when a part component lost its frame', () => {
		const { hasUnsupportedChanges } = collectConfigPropertyChanges(
			buildPartWith(buildFrameAt(3)),
			buildPartWith(),
			{}
		)

		expect(hasUnsupportedChanges).toBe(true)
	})

	it('is false when a fragment component lost its frame, which a null mod removes', () => {
		const { hasUnsupportedChanges } = collectConfigPropertyChanges(
			buildFragmentModsOf(),
			buildFragmentModsOf({ $unset: { 'components.frag-arm.frame': '' } }),
			fragmentInfo
		)

		expect(hasUnsupportedChanges).toBe(false)
	})

	it('is true when a service changed', () => {
		const { hasUnsupportedChanges } = collectConfigPropertyChanges(
			{ ...buildPartWith(), services: [{ name: 'motion' }] },
			{ ...buildPartWith(), services: [{ name: 'motion' }, { name: 'vision' }] },
			{}
		)

		expect(hasUnsupportedChanges).toBe(true)
	})

	it('is true when a module was removed', () => {
		const { hasUnsupportedChanges } = collectConfigPropertyChanges(
			{ ...buildPartWith(), modules: [registryModule] },
			{ ...buildPartWith(), modules: [] },
			{}
		)

		expect(hasUnsupportedChanges).toBe(true)
	})

	it('is true when a component model changed', () => {
		const { hasUnsupportedChanges } = collectConfigPropertyChanges(
			buildPartOf({ name: 'arm', model: 'fake' }),
			buildPartOf({ name: 'arm', model: 'other' }),
			{}
		)

		expect(hasUnsupportedChanges).toBe(true)
	})

	it('is false when only frames and their staged fragment mods changed', () => {
		const { hasUnsupportedChanges } = collectConfigPropertyChanges(
			{ ...buildPartWith(buildFrameAt(1)), fragment_mods: [] },
			{
				...buildPartWith(buildFrameAt(2)),
				fragment_mods: [
					{
						fragment_id: FRAGMENT_ID,
						mods: [{ $set: { 'components.frag-arm.frame.translation.y': 1 } }],
					},
				],
			},
			fragmentInfo
		)

		expect(hasUnsupportedChanges).toBe(false)
	})

	it('is true when a fragment mod outside a frame changed', () => {
		const { hasUnsupportedChanges } = collectConfigPropertyChanges(
			buildFragmentModsOf(),
			buildFragmentModsOf({
				$set: {
					'components.frag-arm.frame.translation.y': 1,
					'components.frag-arm.attributes.speed': 3,
				},
			}),
			fragmentInfo
		)

		expect(hasUnsupportedChanges).toBe(true)
	})
})
