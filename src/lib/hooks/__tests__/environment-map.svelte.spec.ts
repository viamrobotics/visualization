import { DataTexture } from 'three'
import { describe, expect, it, vi } from 'vitest'

import { createEnvironmentMap } from '../useEnvironmentMap.svelte'

const buildMap = (name: string) => {
	const texture = new DataTexture()
	const dispose = vi.spyOn(texture, 'dispose')
	return { map: { name, texture }, dispose }
}

describe('createEnvironmentMap', () => {
	it('starts on the studio map', () => {
		expect(createEnvironmentMap().current).toBeUndefined()
	})

	it('disposes the map a new import replaces', () => {
		const environmentMap = createEnvironmentMap()
		const first = buildMap('first.hdr')
		const second = buildMap('second.hdr')

		environmentMap.set(first.map)
		environmentMap.set(second.map)

		expect(environmentMap.current).toBe(second.map)
		expect(first.dispose).toHaveBeenCalledOnce()
		expect(second.dispose).not.toHaveBeenCalled()
	})

	it('disposes the imported map on reset and returns to the studio map', () => {
		const environmentMap = createEnvironmentMap()
		const imported = buildMap('sky.hdr')

		environmentMap.set(imported.map)
		environmentMap.reset()

		expect(environmentMap.current).toBeUndefined()
		expect(imported.dispose).toHaveBeenCalledOnce()
	})
})
