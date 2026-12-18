import { render } from '@testing-library/svelte'
import { type Entity, type Trait, type World } from 'koota'
import { flushSync } from 'svelte'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { traits } from '#lib/ecs/index.js'

import HideLiveFoldersHost from './__fixtures__/HideLiveFoldersHost.svelte'

describe('useHideLiveFolders', () => {
	let world: World
	let setActivePlan: (activePlanIndex: number | null) => Promise<void>
	let setShowing: (isShowing: boolean) => Promise<void>

	beforeEach(() => {
		const { rerender } = render(HideLiveFoldersHost, {
			props: { activePlanIndex: null, onReady: (readyWorld: World) => (world = readyWorld) },
		})
		setActivePlan = (activePlanIndex) => rerender({ activePlanIndex })
		setShowing = (isShowing) => setActivePlan(isShowing ? 0 : null)
	})

	afterEach(() => world.destroy())

	const spawnFolder = (id: string, sources: Trait[]): Entity =>
		world.spawn(
			traits.Folder({
				id,
				name: id,
				order: 0,
				claims: 'sources',
				sources,
				placeholder: undefined,
				pinned: false,
				collapsed: false,
				sceneless: false,
				hasSettings: false,
			})
		)

	const isHidden = (folder: Entity) => folder.has(traits.Invisible)

	it.each([
		['frames', traits.FramesAPI],
		['point clouds', traits.PointCloudAPI],
		['vision objects', traits.PointCloudObjectAPI],
	])('hides the live %s folder while a plan shows', async (_label, source) => {
		const folder = spawnFolder('live', [source])

		await setShowing(true)

		expect(isHidden(folder)).toBe(true)
	})

	it('leaves folders that are not the live machine visible', async () => {
		const drawn = spawnFolder('drawn', [traits.DrawAPI])

		await setShowing(true)

		expect(isHidden(drawn)).toBe(false)
	})

	it('hides a live folder that appears while a plan shows', async () => {
		await setShowing(true)

		const frames = spawnFolder('frames', [traits.FramesAPI])
		flushSync()

		expect(isHidden(frames)).toBe(true)
	})

	it('keeps the live folders hidden when switching from one plan to another', async () => {
		const frames = spawnFolder('frames', [traits.FramesAPI])
		await setActivePlan(0)

		await setActivePlan(1)

		expect(isHidden(frames)).toBe(true)
	})

	it('reveals the live folders once the plan stops showing', async () => {
		const frames = spawnFolder('frames', [traits.FramesAPI])
		await setShowing(true)

		await setShowing(false)

		expect(isHidden(frames)).toBe(false)
	})

	it('keeps a folder the user hid hidden once the plan stops showing', async () => {
		const frames = spawnFolder('frames', [traits.FramesAPI])
		frames.add(traits.Invisible)
		await setShowing(true)

		await setShowing(false)

		expect(isHidden(frames), 'stopping the replay revealed a user-hidden folder').toBe(true)
	})

	it('leaves a folder the user revealed mid-replay visible', async () => {
		const frames = spawnFolder('frames', [traits.FramesAPI])
		await setShowing(true)

		frames.remove(traits.Invisible)
		spawnFolder('pointclouds', [traits.PointCloudAPI])
		flushSync()

		expect(isHidden(frames), 'the hook hid a folder the user had revealed').toBe(false)
	})

	it('hides the live folders again on the next showing', async () => {
		const frames = spawnFolder('frames', [traits.FramesAPI])
		await setShowing(true)
		await setShowing(false)

		await setShowing(true)

		expect(isHidden(frames)).toBe(true)
	})
})
