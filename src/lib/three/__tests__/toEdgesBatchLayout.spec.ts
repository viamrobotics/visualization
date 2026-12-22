import { BoxGeometry } from 'three'
import { describe, expect, it } from 'vitest'

import { toEdgesBatchLayout } from '../toEdgesBatchLayout'

const BOX_OUTLINE_VERTEX_COUNT = 36
const BOX_OUTLINE_DERIVATION =
	'threshold 0 outlines 12 box edges plus 6 face diagonals, 2 vertices each'

describe('toEdgesBatchLayout', () => {
	it('carries one zero normal per outline vertex', () => {
		const edges = toEdgesBatchLayout(new BoxGeometry())

		const normal = edges.getAttribute('normal')

		expect(normal.count, BOX_OUTLINE_DERIVATION).toBe(BOX_OUTLINE_VERTEX_COUNT)
		expect([...normal.array].every((component) => component === 0)).toBe(true)
	})

	it('keeps the outline positions EdgesGeometry produces', () => {
		const edges = toEdgesBatchLayout(new BoxGeometry())

		expect(edges.getAttribute('position').count, BOX_OUTLINE_DERIVATION).toBe(
			BOX_OUTLINE_VERTEX_COUNT
		)
	})

	it('stays non-indexed, as the edges batch requires', () => {
		expect(toEdgesBatchLayout(new BoxGeometry()).getIndex()).toBe(null)
	})

	it('emits the attribute set every edge geometry in one batch must share', () => {
		const edges = toEdgesBatchLayout(new BoxGeometry())

		expect(Object.keys(edges.attributes).toSorted()).toEqual(['normal', 'position'])
	})
})
