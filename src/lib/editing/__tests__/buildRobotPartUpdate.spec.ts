import { describe, expect, it } from 'vitest'

import type { Frame } from '#lib/frame.js'
import type { PartConfig } from '#lib/hooks/usePartConfig.svelte.js'

import { buildRobotPartUpdate } from '#lib/editing/buildRobotPartUpdate.js'

function buildFrameAt(x: number): Frame {
	return {
		parent: 'world',
		translation: { x, y: 0, z: 0 },
		orientation: { type: 'ov_degrees', value: { x: 0, y: 0, z: 1, th: 0 } },
	}
}

describe('buildRobotPartUpdate', () => {
	it('keeps the baseline frame, attributes, and visualizer of a component whose api changed', () => {
		const baseline: PartConfig = {
			components: [
				{
					name: 'cam',
					api: 'rdk:component:camera',
					frame: buildFrameAt(1),
					attributes: { width: 640 },
					visualizer: { color: 'red' },
				},
			],
		}
		const staged: PartConfig = {
			components: [
				{
					name: 'cam',
					api: 'rdk:component:sensor',
					frame: buildFrameAt(9),
					attributes: { rate: 5 },
					visualizer: { color: 'blue' },
				},
			],
		}

		expect(buildRobotPartUpdate(baseline, staged).components).toEqual([
			{
				name: 'cam',
				api: 'rdk:component:sensor',
				frame: buildFrameAt(1),
				attributes: { width: 640 },
				visualizer: { color: 'red' },
			},
		])
	})

	it('leaves out a frame the staged part component removed', () => {
		const update = buildRobotPartUpdate(
			{ components: [{ name: 'arm', frame: buildFrameAt(1) }] },
			{ components: [{ name: 'arm' }] }
		)

		expect(update.components).toEqual([{ name: 'arm' }])
	})

	it('drops a deleted component and carries a created one whole', () => {
		const update = buildRobotPartUpdate(
			{ components: [{ name: 'arm' }, { name: 'old' }] },
			{ components: [{ name: 'arm' }, { name: 'new', frame: buildFrameAt(2) }] }
		)

		expect(update.components).toEqual([{ name: 'arm' }, { name: 'new', frame: buildFrameAt(2) }])
	})

	it('takes fragments and fragment_mods from the baseline, since the staged mods are a preview', () => {
		const serverMods = [{ fragment_id: 'f', mods: [{ $set: { 'components.a.frame': {} } }] }]
		const baseline = {
			components: [],
			fragments: [{ id: 'f', variables: { arm_x: 5 } }],
			fragment_mods: serverMods,
		}
		const staged = {
			components: [],
			fragments: [{ id: 'f', variables: { arm_x: 1 } }],
			fragment_mods: [{ fragment_id: 'f', mods: [{ $unset: { 'components.a.frame': '' } }] }],
			services: [{ name: 'svc' }],
		}

		expect(buildRobotPartUpdate(baseline, staged)).toEqual({
			components: [],
			fragments: [{ id: 'f', variables: { arm_x: 5 } }],
			fragment_mods: serverMods,
			services: [{ name: 'svc' }],
		})
	})
})
