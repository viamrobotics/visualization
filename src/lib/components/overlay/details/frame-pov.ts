import { type Intrinsics, verticalFovDegrees } from '#lib/cameraIntrinsics.js'

/** Vertical field of view for a frame that is not a camera reporting usable intrinsics. */
export const APPROXIMATE_FOV_DEG = 60

/** Box shape for a frame with no sensor image to match. */
const APPROXIMATE_ASPECT_RATIO = '4 / 3'

/**
 * The CSS `aspect-ratio` of the point-of-view box: the sensor's image shape when the frame
 * reports intrinsics, so the render covers exactly what the camera captures.
 */
export const resolvePovAspectRatio = (intrinsics: Intrinsics | undefined): string =>
	intrinsics ? `${intrinsics.widthPx} / ${intrinsics.heightPx}` : APPROXIMATE_ASPECT_RATIO

/** The caption under the point-of-view render, saying where its projection came from. */
export const formatPovNote = (intrinsics: Intrinsics | undefined): string =>
	intrinsics
		? `${intrinsics.widthPx}×${intrinsics.heightPx}, FOV ${Math.round(verticalFovDegrees(intrinsics))}° from camera intrinsics`
		: `Approximate view, ${APPROXIMATE_FOV_DEG}° FOV`
