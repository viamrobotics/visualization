import { OrthographicCamera, PerspectiveCamera } from 'three'
import { describe, expect, it } from 'vitest'

import {
	computeOrthographicZoom,
	computePerspectiveDistance,
	measureViewHeight,
} from '../cameraViewHeight'

const FRUSTUM_HEIGHT = 780

function buildOrthographicCamera(zoom: number): OrthographicCamera {
	const camera = new OrthographicCamera(-500, 500, FRUSTUM_HEIGHT / 2, -FRUSTUM_HEIGHT / 2)
	camera.zoom = zoom
	return camera
}

describe('measureViewHeight', () => {
	it('spans 2 * distance * tan(fov / 2) for a perspective camera', () => {
		expect(measureViewHeight(new PerspectiveCamera(90), 3)).toBeCloseTo(6, 6)
	})

	it('divides a perspective camera by its zoom', () => {
		const camera = new PerspectiveCamera(90)
		camera.zoom = 2

		expect(measureViewHeight(camera, 3)).toBeCloseTo(3, 6)
	})

	it.each([1, 50])('ignores a distance of %d for an orthographic camera', (distance) => {
		expect(measureViewHeight(buildOrthographicCamera(200), distance)).toBeCloseTo(3.9, 6)
	})
})

describe('computeOrthographicZoom', () => {
	it('zooms to show the given height across the frustum', () => {
		expect(computeOrthographicZoom(FRUSTUM_HEIGHT, 4.875)).toBeCloseTo(160, 6)
	})
})

describe('computePerspectiveDistance', () => {
	it('places a 50° camera where it shows the given height', () => {
		expect(computePerspectiveDistance(new PerspectiveCamera(50), 4.875)).toBeCloseTo(5.227236, 5)
	})

	it('ignores the camera zoom', () => {
		const camera = new PerspectiveCamera(50)
		camera.zoom = 3

		expect(computePerspectiveDistance(camera, 4.875)).toBeCloseTo(5.227236, 5)
	})
})
