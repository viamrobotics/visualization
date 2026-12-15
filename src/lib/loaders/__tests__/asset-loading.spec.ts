import { describe, expect, it } from 'vitest'

import { assetLoadingManager, onAssetLoadingChange, trackAssetLoad } from '../asset-loading'
import { gltfLoader } from '../gltf'

function recordLoadingStates(): { states: boolean[]; stop: () => void } {
	const states: boolean[] = []
	const stop = onAssetLoadingChange((isLoading) => {
		states.push(isLoading)
	})
	return { states, stop }
}

describe('trackAssetLoad', () => {
	it('reports loading while the load is pending and idle once it resolves', async () => {
		const { promise, resolve } = Promise.withResolvers<string>()
		const { states, stop } = recordLoadingStates()

		const tracked = trackAssetLoad('model', promise)
		resolve('parsed')

		expect(await tracked).toBe('parsed')
		expect(states).toEqual([false, true, false])
		stop()
	})

	it('returns to idle and rethrows when the load rejects', async () => {
		const failure = new Error('bad glb')
		const { states, stop } = recordLoadingStates()

		const tracked = trackAssetLoad('model', Promise.reject(failure))

		await expect(tracked).rejects.toBe(failure)
		expect(states).toEqual([false, true, false])
		stop()
	})

	it('stays loading until the last of two overlapping loads settles', async () => {
		const first = Promise.withResolvers<void>()
		const second = Promise.withResolvers<void>()
		const { states, stop } = recordLoadingStates()

		const trackedFirst = trackAssetLoad('first', first.promise)
		const trackedSecond = trackAssetLoad('second', second.promise)
		first.resolve()
		await trackedFirst

		expect(states, 'one load still pending').toEqual([false, true])

		second.resolve()
		await trackedSecond

		expect(states).toEqual([false, true, false])
		stop()
	})
})

describe('gltfLoader', () => {
	it('reports its URL loads to assetLoadingManager', () => {
		expect(gltfLoader.manager).toBe(assetLoadingManager)
	})
})
