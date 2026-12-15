/** The part of a zag tree collection that `collectIndexPaths` walks. */
interface VisitableCollection<TNode> {
	getNodeValue: (node: TNode) => string
	visit: (options: { onEnter: (node: TNode, indexPath: number[]) => void }) => void
}

/**
 * Every node's index path, keyed by node value, from one walk of `collection`.
 *
 * A row reads its path from here rather than from a prop, so its path and the `api` that resolves
 * it always come from the same collection. A prop could still hold the previous tree's path for a
 * moment after the collection is replaced, such as on a machine switch.
 */
export function collectIndexPaths<TNode>(
	collection: VisitableCollection<TNode>
): ReadonlyMap<string, readonly number[]> {
	const indexPaths = new Map<string, readonly number[]>()
	collection.visit({
		onEnter: (node, indexPath) => {
			indexPaths.set(collection.getNodeValue(node), [...indexPath])
		},
	})
	return indexPaths
}
