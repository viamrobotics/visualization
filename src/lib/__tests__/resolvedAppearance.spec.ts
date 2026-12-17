import { describe, expect, it } from 'vitest'

import type { FragmentMods } from '#lib/fragmentComponents.js'
import type { FragmentInfo } from '#lib/hooks/useFragmentInfo.svelte.js'
import type { PartComponent } from '#lib/hooks/usePartConfig.svelte.js'

import { resolveFragmentVisualizers } from '#lib/fragmentVisualizers.js'
import { resolvedAppearanceByComponent } from '#lib/resolvedAppearance.js'
import { collectSavedVisualizers } from '#lib/savedVisualizers.js'

const bounds: PartComponent = {
	name: 'bounds-1',
	visualizer: { type: 'bounds', color: '#ff0000', opacity: 0.5 },
}

const session = new Map([['bounds-1', { opacity: 0.2, frames: { floor: { color: '#00ff00' } } }]])

const NO_SESSION: ReadonlyMap<string, Record<string, unknown>> = new Map()

const fragmentObstacle: Record<string, FragmentInfo> = {
	obstacle: {
		id: 'workcell',
		variables: {},
		visualizer: { color: '#708a8a', opacity: 1, show_axes_helper: false },
	},
}

interface Layers {
	fragments?: Record<string, FragmentInfo>
	fragmentMods?: FragmentMods[]
	components?: PartComponent[]
	session?: ReadonlyMap<string, Record<string, unknown>>
	mode?: 'monitor' | 'build'
}

function resolveLayers({
	fragments = {},
	fragmentMods,
	components,
	session: edits = NO_SESSION,
	mode = 'monitor',
}: Layers) {
	return resolvedAppearanceByComponent(
		collectSavedVisualizers(resolveFragmentVisualizers(fragments, fragmentMods), components),
		edits,
		mode
	)
}

function modsFor(fragmentId: string, ...mods: Record<string, unknown>[]): FragmentMods[] {
	return [{ fragment_id: fragmentId, mods }]
}

describe('resolvedAppearanceByComponent', () => {
	it('lays the session edits over the saved appearance outside build mode', () => {
		const resolved = resolvedAppearanceByComponent([bounds], session, 'monitor')

		expect(resolved.get('bounds-1')?.own).toEqual({ color: '#ff0000', opacity: 0.2 })
		expect(resolved.get('bounds-1')?.frames.get('floor')).toEqual({ color: '#00ff00' })
	})

	it('draws only the saved appearance in build mode, which edits it', () => {
		const resolved = resolvedAppearanceByComponent([bounds], session, 'build')

		expect(resolved.get('bounds-1')?.own).toEqual({ color: '#ff0000', opacity: 0.5 })
		expect(resolved.get('bounds-1')?.frames.size).toBe(0)
	})

	it('resolves a session edit on a frame no part component owns', () => {
		const resolved = resolvedAppearanceByComponent(
			[],
			new Map([['fragment-arm', { opacity: 0.3 }]]),
			'monitor'
		)

		expect(resolved.get('fragment-arm')?.own).toEqual({ opacity: 0.3 })
	})

	it("applies a fragment component's saved visualizer", () => {
		const resolved = resolveLayers({ fragments: fragmentObstacle })

		expect(resolved.get('obstacle')?.own).toEqual({
			color: '#708a8a',
			opacity: 1,
			show_axes_helper: false,
		})
	})

	it('lets a fragment_mods leaf $set override one key of the fragment visualizer', () => {
		const resolved = resolveLayers({
			fragments: fragmentObstacle,
			fragmentMods: modsFor('workcell', {
				$set: { 'components.obstacle.visualizer.color': '#112233' },
			}),
		})

		expect(resolved.get('obstacle')?.own).toEqual({
			color: '#112233',
			opacity: 1,
			show_axes_helper: false,
		})
	})

	it('lets a fragment_mods $set of the whole visualizer replace it', () => {
		const resolved = resolveLayers({
			fragments: fragmentObstacle,
			fragmentMods: modsFor('workcell', {
				$set: { 'components.obstacle.visualizer': { opacity: 0.3 } },
			}),
		})

		expect(resolved.get('obstacle')?.own).toEqual({ opacity: 0.3 })
	})

	it('drops a key a fragment_mods $unset removes', () => {
		const resolved = resolveLayers({
			fragments: fragmentObstacle,
			fragmentMods: modsFor('workcell', {
				$unset: { 'components.obstacle.visualizer.show_axes_helper': '' },
			}),
		})

		expect(resolved.get('obstacle')?.own).toEqual({ color: '#708a8a', opacity: 1 })
	})

	it('ignores fragment_mods for a fragment the component does not come from', () => {
		const resolved = resolveLayers({
			fragments: fragmentObstacle,
			fragmentMods: modsFor('other', {
				$set: { 'components.obstacle.visualizer.color': '#112233' },
			}),
		})

		expect(resolved.get('obstacle')?.own.color).toBe('#708a8a')
	})

	it('lets the part component win a name collision only for the keys it sets', () => {
		const resolved = resolveLayers({
			fragments: fragmentObstacle,
			components: [{ name: 'obstacle', visualizer: { color: '#ff0000' } }],
		})

		expect(resolved.get('obstacle')?.own).toEqual({
			color: '#ff0000',
			opacity: 1,
			show_axes_helper: false,
		})
	})

	it('lays session edits over the fragment, its mods, and the part component', () => {
		const resolved = resolveLayers({
			fragments: fragmentObstacle,
			fragmentMods: modsFor('workcell', {
				$set: { 'components.obstacle.visualizer.opacity': 0.8 },
			}),
			components: [{ name: 'obstacle', visualizer: { color: '#ff0000' } }],
			session: new Map([['obstacle', { color: '#0000ff', opacity: 0.1 }]]),
		})

		expect(resolved.get('obstacle')?.own).toEqual({
			color: '#0000ff',
			opacity: 0.1,
			show_axes_helper: false,
		})
	})

	it('ignores session edits over fragment appearance in build mode', () => {
		const resolved = resolveLayers({
			fragments: fragmentObstacle,
			session: new Map([['obstacle', { color: '#0000ff' }]]),
			mode: 'build',
		})

		expect(resolved.get('obstacle')?.own.color).toBe('#708a8a')
	})
})
