import { BufferAttribute, type BufferGeometry, EdgesGeometry } from 'three'

/**
 * Builds the outline of `faceGeometry` in the one layout an edges batch accepts:
 * non-indexed `position` from `EdgesGeometry`, plus an all-zero `normal`.
 *
 * No line material reads the normal. three's batching vertex node reads `normal` on every
 * `BatchedMesh` without checking for it (`Batch.js`, through r188), and warns
 * `Vertex attribute "normal" not found` once per material build without one.
 *
 * Every geometry has to carry it, because a batch fixes its attribute set from the first
 * geometry added and rejects later ones that differ.
 *
 * Returns a new geometry. The caller owns it.
 */
export function toEdgesBatchLayout(faceGeometry: BufferGeometry): BufferGeometry {
	const edges = new EdgesGeometry(faceGeometry, 0)
	const vertexCount = edges.getAttribute('position').count
	edges.setAttribute('normal', new BufferAttribute(new Float32Array(vertexCount * 3), 3))
	return edges
}
