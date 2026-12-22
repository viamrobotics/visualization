import { BufferAttribute, BufferGeometry, LineSegments, Mesh, Object3D, Points } from 'three'
import { describe, expect, it } from 'vitest'

import { enableAmbientOcclusion } from '../enableAmbientOcclusion'
import { AMBIENT_OCCLUSION_LAYER } from '../renderLayers'

function buildGeometry({ hasNormals }: { hasNormals: boolean }): BufferGeometry {
	const geometry = new BufferGeometry()
	geometry.setAttribute('position', new BufferAttribute(new Float32Array(9), 3))
	if (hasNormals) {
		geometry.setAttribute('normal', new BufferAttribute(new Float32Array(9), 3))
	}
	return geometry
}

function isOnOcclusionLayer(object: Object3D): boolean {
	return object.layers.isEnabled(AMBIENT_OCCLUSION_LAYER)
}

describe('enableAmbientOcclusion', () => {
	it('enables the layer on a mesh with normals', () => {
		const mesh = new Mesh(buildGeometry({ hasNormals: true }))

		enableAmbientOcclusion(mesh)

		expect(isOnOcclusionLayer(mesh)).toBe(true)
	})

	it('keeps the default layer enabled', () => {
		const mesh = new Mesh(buildGeometry({ hasNormals: true }))

		enableAmbientOcclusion(mesh)

		expect(mesh.layers.isEnabled(0)).toBe(true)
	})

	it.each([
		{ kind: 'a mesh without normals', build: () => new Mesh(buildGeometry({ hasNormals: false })) },
		{ kind: 'lines', build: () => new LineSegments(buildGeometry({ hasNormals: true })) },
		{ kind: 'points', build: () => new Points(buildGeometry({ hasNormals: true })) },
		{ kind: 'a plain object', build: () => new Object3D() },
	])('skips $kind', ({ build }) => {
		const object = build()

		enableAmbientOcclusion(object)

		expect(isOnOcclusionLayer(object)).toBe(false)
	})
})
