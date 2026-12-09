import { OrthographicCamera, PerspectiveCamera } from 'three'
import { describe, expect, it } from 'vitest'

import { ambientOcclusionRadius } from '../ambientOcclusionRadius'

describe('ambientOcclusionRadius', () => {
	it('lands near SSAO’s 0.5 m default at the scene’s default camera', () => {
		const camera = new PerspectiveCamera(50)

		expect(ambientOcclusionRadius(camera, Math.hypot(3, 3, 3))).toBeCloseTo(0.485, 3)
	})

	it('spans 10% of the visible height of a perspective view', () => {
		const camera = new PerspectiveCamera(90)

		expect(
			ambientOcclusionRadius(camera, 1),
			'a 90° view 1 m from its target sees 2 m top to bottom'
		).toBeCloseTo(0.2, 6)
	})

	it('grows with distance to the target', () => {
		const camera = new PerspectiveCamera(90)

		expect(ambientOcclusionRadius(camera, 10)).toBeCloseTo(2, 6)
	})

	it('shrinks as a perspective camera zooms in', () => {
		const camera = new PerspectiveCamera(90)
		camera.zoom = 2

		expect(ambientOcclusionRadius(camera, 1)).toBeCloseTo(0.1, 6)
	})

	it('sizes an orthographic view from its frustum and zoom', () => {
		const camera = new OrthographicCamera(-1, 1, 1, -1)
		camera.zoom = 200

		expect(ambientOcclusionRadius(camera, 1)).toBeCloseTo(0.001, 8)
	})

	it('ignores the target distance for an orthographic view', () => {
		const camera = new OrthographicCamera(-1, 1, 1, -1)
		camera.zoom = 200

		expect(ambientOcclusionRadius(camera, 100)).toBeCloseTo(0.001, 8)
	})
})
