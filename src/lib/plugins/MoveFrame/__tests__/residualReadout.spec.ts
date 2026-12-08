import { describe, expect, it } from 'vitest'

import {
	IK_ROTATION_TOLERANCE_DEG,
	IK_TRANSLATION_TOLERANCE_MM,
} from '#lib/motion/ik/ikTolerances.js'

import { residualReadout } from '../residualReadout'

/**
Far enough past a tolerance that the rounded readout still shows it.
*/
const JUST_OVER = 0.1

describe('residualReadout', () => {
	it('is hidden without a residual', () => {
		expect(residualReadout(undefined)).toBeUndefined()
	})

	it('is hidden within tolerance', () => {
		expect(
			residualReadout({
				translationMm: IK_TRANSLATION_TOLERANCE_MM / 2,
				rotationDeg: IK_ROTATION_TOLERANCE_DEG / 2,
			})
		).toBeUndefined()
	})

	it('is hidden exactly at tolerance', () => {
		expect(
			residualReadout({
				translationMm: IK_TRANSLATION_TOLERANCE_MM,
				rotationDeg: IK_ROTATION_TOLERANCE_DEG,
			})
		).toBeUndefined()
	})

	it('shows only the distance when only translation is over', () => {
		expect(residualReadout({ translationMm: 42, rotationDeg: 0.2 })).toBe(
			'Likely out of reach · 42 mm'
		)
	})

	it('shows only the angle when only rotation is over', () => {
		expect(residualReadout({ translationMm: 0.4, rotationDeg: 12 })).toBe(
			'Likely out of reach · 12°'
		)
	})

	it('shows both parts when both are over, rounded', () => {
		expect(residualReadout({ translationMm: 41.6, rotationDeg: 11.7 })).toBe(
			'Likely out of reach · 42 mm, 12°'
		)
	})

	it('shows just over tolerance', () => {
		expect(
			residualReadout({
				translationMm: IK_TRANSLATION_TOLERANCE_MM + JUST_OVER,
				rotationDeg: 0,
			})
		).toBe('Likely out of reach · 1 mm')
	})
})
