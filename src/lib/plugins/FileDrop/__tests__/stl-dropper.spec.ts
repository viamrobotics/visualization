import { describe, expect, it } from 'vitest'

import { stlDropper } from '../stl-dropper'

const TRIANGLE_STL = `solid triangle
facet normal 0 0 1
outer loop
vertex 0 0 0
vertex 1 0 0
vertex 0 1 0
endloop
endfacet
endsolid triangle
`

const dropStl = (content: ArrayBuffer) =>
	stlDropper({ name: 'part.stl', extension: 'stl', prefix: undefined, content })

describe('stlDropper', () => {
	it('parses an ASCII STL into a geometry with its vertices', async () => {
		const result = await dropStl(new TextEncoder().encode(TRIANGLE_STL).buffer)

		if (!result.success || result.type !== 'stl') throw new Error('expected an stl result')
		expect(result.stl.getAttribute('position').count).toBe(3)
	})

	it('fails a file too short to hold a triangle', async () => {
		const result = await dropStl(new Uint8Array(10).buffer)

		if (result.success) throw new Error('expected a failure')
		expect(result.error.message).toBe('part.stl failed to parse: it holds no triangles.')
	})
})
