import type { Entity, World } from 'koota'

import { render } from '@testing-library/svelte'
import { Struct } from '@viamrobotics/sdk'
import { flushSync } from 'svelte'
import { describe, expect, it, vi } from 'vitest'

import type { FragmentInfo } from '#lib/hooks/useFragmentInfo.svelte.js'
import type { ResourceAppearanceContext } from '#lib/hooks/useResourceAppearance.svelte.js'

import { appearanceColorsByFrame } from '#lib/appearanceColors.js'
import { traits } from '#lib/ecs/index.js'

import ResourceAppearanceHost from './__fixtures__/ResourceAppearanceHost.svelte'

vi.mock('#lib/hooks/usePartConfig.svelte.js', (importOriginal) => importOriginal())
vi.mock('#lib/hooks/useFragmentInfo.svelte.js', (importOriginal) => importOriginal())

const OBSTACLE_COLOR = '#708a8a'

const fragmentObstacle: Record<string, FragmentInfo> = {
	obstacle: {
		id: 'workcell',
		variables: {},
		visualizer: { color: OBSTACLE_COLOR, opacity: 1, show_axes_helper: false },
	},
}

interface HostProps {
	componentNameToFragmentInfo: Record<string, FragmentInfo>
	partConfig: Struct
}

function renderHost(props: HostProps) {
	let context: { world: World; resourceAppearance: ResourceAppearanceContext } | undefined

	render(ResourceAppearanceHost, {
		...props,
		onready: (ready) => {
			context = ready
		},
	})

	if (context === undefined) {
		throw new Error('ResourceAppearanceHost never handed back its context')
	}
	return context
}

function spawnFrame(world: World, name: string): Entity {
	const entity = world.spawn(traits.Name(name), traits.FramesAPI, traits.ShowAxesHelper)
	flushSync()
	return entity
}

function formatHex(appearance: ResourceAppearanceContext, name: string): string | undefined {
	return appearanceColorsByFrame(appearance.current).get(name)?.getHexString()
}

describe('provideResourceAppearance', () => {
	it('draws a fragment-provided obstacle in its saved color and opacity, with no axes helper', () => {
		const { world, resourceAppearance } = renderHost({
			componentNameToFragmentInfo: fragmentObstacle,
			partConfig: Struct.fromJson({ components: [] }),
		})

		const obstacle = spawnFrame(world, 'obstacle')

		expect(`#${formatHex(resourceAppearance, 'obstacle')}`).toBe(OBSTACLE_COLOR)
		expect(obstacle.get(traits.OpacityOverride)).toBe(1)
		expect(obstacle.has(traits.ShowAxesHelper)).toBe(false)
	})

	it('applies the part fragment_mods over the fragment visualizer', () => {
		const { resourceAppearance } = renderHost({
			componentNameToFragmentInfo: fragmentObstacle,
			partConfig: Struct.fromJson({
				components: [],
				fragment_mods: [
					{
						fragment_id: 'workcell',
						mods: [{ $set: { 'components.obstacle.visualizer.color': '#112233' } }],
					},
				],
			}),
		})

		expect(formatHex(resourceAppearance, 'obstacle')).toBe('112233')
	})
})
