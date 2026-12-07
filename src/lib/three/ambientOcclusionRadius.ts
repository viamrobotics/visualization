import { MathUtils, type OrthographicCamera, type PerspectiveCamera } from 'three'

/**
 * The share of the view's height the occlusion radius spans. SSAO's own default radius,
 * 0.5 m, is this share at the scene's default camera, which sits about 5.2 m from its
 * target with a 50° field of view.
 */
const VIEW_HEIGHT_FRACTION = 0.1

/**
 * The world-space radius ambient occlusion searches, sized to the view rather than fixed.
 * A fixed radius vanishes on a gripper seen up close and smears into a blob across a whole
 * cell seen from afar. Holding it to a share of the visible height keeps the darkening the
 * same size on screen at every zoom.
 *
 * @param targetDistance Distance from the camera to the point it orbits. Ignored by an
 *   orthographic camera, whose visible height does not depend on it.
 */
export const ambientOcclusionRadius = (
	camera: PerspectiveCamera | OrthographicCamera,
	targetDistance: number
): number => {
	if ('isOrthographicCamera' in camera) {
		return ((camera.top - camera.bottom) / camera.zoom) * VIEW_HEIGHT_FRACTION
	}

	const halfFov = MathUtils.degToRad(camera.fov) / 2
	const viewHeight = (2 * targetDistance * Math.tan(halfFov)) / camera.zoom

	return viewHeight * VIEW_HEIGHT_FRACTION
}
