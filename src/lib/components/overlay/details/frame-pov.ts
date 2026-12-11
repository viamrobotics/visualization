import type { Entity } from 'koota'

import { type Intrinsics, verticalFovDegrees } from '#lib/cameraIntrinsics.js'

/** What the point-of-view box draws: the scene as a color camera sees it, or as a depth sensor does. */
export type PovMode = 'color' | 'depth'

export const povModeItems: { value: PovMode; label: string }[] = [
	{ value: 'color', label: 'Color' },
	{ value: 'depth', label: 'Depth' },
]

/** Where depth mode first fades to black, in meters: about the reach of a tabletop depth camera. */
export const DEFAULT_MAX_DEPTH_M = 3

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

/**
 * The portal inside `entity`'s point-of-view box, which a `pov` details section can fill with
 * content laid over the render, such as a camera's live image.
 */
export const povOverlayPortalId = (entity: Entity): string => `pov-overlay:${entity}`
