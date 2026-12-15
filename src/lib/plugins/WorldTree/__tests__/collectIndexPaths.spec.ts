import * as tree from '@zag-js/tree-view'
import { describe, expect, it } from 'vitest'

import { collectIndexPaths } from '../collectIndexPaths'

interface Node {
	value: string
	children?: Node[]
}

function buildCollection(children: Node[]) {
	return tree.collection<Node>({
		nodeToValue: (node) => node.value,
		rootNode: { value: 'root', children },
	})
}

describe('collectIndexPaths', () => {
	it('keys every node by value to its path from the root', () => {
		const collection = buildCollection([
			{ value: 'a', children: [{ value: 'a1' }, { value: 'a2' }] },
			{ value: 'b' },
		])

		const indexPaths = collectIndexPaths(collection)

		expect(Object.fromEntries(indexPaths)).toEqual({
			a: [0],
			a1: [0, 0],
			a2: [0, 1],
			b: [1],
		})
	})

	it('has no path for a node the collection no longer holds', () => {
		const collection = buildCollection([{ value: 'b' }])

		expect(collectIndexPaths(collection).get('a')).toBeUndefined()
	})
})
