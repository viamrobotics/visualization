import { MathUtils, type OrthographicCamera, type PerspectiveCamera } from 'three'

/**
 * The world-space height a camera shows at the point it orbits.
 *
 * @param targetDistance Distance from the camera to the point it orbits. Ignored by an
 *   orthographic camera, whose visible height does not depend on it.
 */
export function measureViewHeight(
	camera: PerspectiveCamera | OrthographicCamera,
	targetDistance: number
): number {
	if ('isOrthographicCamera' in camera) {
		return (camera.top - camera.bottom) / camera.zoom
	}

	const halfFov = MathUtils.degToRad(camera.fov) / 2
	return (2 * targetDistance * Math.tan(halfFov)) / camera.zoom
}

/** The distance at which an unzoomed perspective camera shows `viewHeight` at its target. */
export function computePerspectiveDistance(camera: PerspectiveCamera, viewHeight: number): number {
	const halfFov = MathUtils.degToRad(camera.fov) / 2
	return viewHeight / (2 * Math.tan(halfFov))
}

/**
 * The zoom at which an orthographic camera shows `viewHeight`.
 *
 * @param frustumHeight The camera's unzoomed `top - bottom`. Threlte sizes it to the canvas
 *   height in CSS pixels.
 */
export function computeOrthographicZoom(frustumHeight: number, viewHeight: number): number {
	return frustumHeight / viewHeight
}
