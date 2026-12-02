import type { MoveDelta } from './moveTargetPose'

/** Under this the move has no position change worth printing, in mm. Matches the travel line's cutoff. */
export const MIN_TRAVEL_MM = 1
/** Under this the move has no rotation worth printing, in degrees: it would round to 0.0°. */
const MIN_TURN_DEG = 0.05

/**
 * How far a staged move goes, such as "120.3 mm · 15.0°". A rotation in place reads as the angle
 * alone, a translation alone reads as the distance alone, and `undefined` means nothing moves.
 */
export const travelReadout = ({ distance, angle }: MoveDelta): string | undefined => {
	const hasTravel = distance >= MIN_TRAVEL_MM
	const hasTurn = angle >= MIN_TURN_DEG
	if (hasTravel && hasTurn) return `${distance.toFixed(1)} mm · ${angle.toFixed(1)}°`
	if (hasTravel) return `${distance.toFixed(1)} mm`
	if (hasTurn) return `${angle.toFixed(1)}°`
	return undefined
}
