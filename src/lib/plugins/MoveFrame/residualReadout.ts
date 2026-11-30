import type { IkResidual } from '#lib/motion/ik/solveIk.js'

import {
	IK_ROTATION_TOLERANCE_DEG,
	IK_TRANSLATION_TOLERANCE_MM,
} from '#lib/motion/ik/ikTolerances.js'

/** What the reachability line leads with. "Likely": the IK ghost is an estimate, not the planner. */
const OUT_OF_REACH = 'Likely out of reach'

/**
 * The reachability line for the IK ghost, such as "Likely out of reach · 42 mm, 12°", each part a
 * whole number. A part within its tolerance in `#lib/motion/ik/ikTolerances.js` is left out, so an
 * orientation-only miss reads "Likely out of reach · 12°". `undefined` when there is no residual or
 * both parts are within tolerance.
 */
export const residualReadout = (residual: IkResidual | undefined): string | undefined => {
	if (residual === undefined) return undefined
	const { translationMm, rotationDeg } = residual
	const misses = [
		translationMm > IK_TRANSLATION_TOLERANCE_MM ? `${Math.round(translationMm)} mm` : undefined,
		rotationDeg > IK_ROTATION_TOLERANCE_DEG ? `${Math.round(rotationDeg)}°` : undefined,
	].filter((miss) => miss !== undefined)
	if (misses.length === 0) return undefined
	return `${OUT_OF_REACH} · ${misses.join(', ')}`
}
