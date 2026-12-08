import { describe, expect, it } from 'vitest'

import { createTrailingPathLookup } from '../trailing-path-lookup'

const asset = (path: string) => ({ path })

describe('createTrailingPathLookup', () => {
	it('resolves a package reference against a folder dropped above the package', () => {
		const base = asset('robots/ur_description/meshes/base.stl')
		const lookup = createTrailingPathLookup([asset('robots/ur_description/urdf/ur5.urdf'), base])

		expect(lookup('ur_description/meshes/base.stl')).toBe(base)
	})

	it('resolves a package reference against a folder dropped below the package', () => {
		const base = asset('meshes/base.stl')
		const lookup = createTrailingPathLookup([base])

		expect(lookup('ur_description/meshes/base.stl')).toBe(base)
	})

	it('ignores case and relative segments', () => {
		const base = asset('robot/Meshes/Base.STL')
		const lookup = createTrailingPathLookup([base])

		expect(lookup('../meshes/base.stl')).toBe(base)
	})

	it('prefers the longest matching suffix', () => {
		const visual = asset('robot/meshes/visual/base.stl')
		const collision = asset('robot/meshes/collision/base.stl')
		const lookup = createTrailingPathLookup([visual, collision])

		expect(lookup('package://robot/meshes/collision/base.stl')).toBe(collision)
	})

	it('resolves nothing when the closest match is ambiguous', () => {
		const lookup = createTrailingPathLookup([asset('ur5/base.stl'), asset('ur10/base.stl')])

		expect(lookup('ur3/base.stl')).toBeUndefined()
	})

	it('resolves nothing when no file shares the name', () => {
		const lookup = createTrailingPathLookup([asset('meshes/base.stl')])

		expect(lookup('meshes/shoulder.stl')).toBeUndefined()
	})
})
