import type { ResourceName } from '@viamrobotics/sdk'

import { describe, expect, it } from 'vitest'

import { findLegacyWidgetKey } from '../findLegacyWidgetKey'

const resource = (subtype: string, type = 'component'): ResourceName =>
	({ namespace: 'rdk', type, subtype, name: `my-${subtype}` }) as ResourceName

describe('findLegacyWidgetKey', () => {
	it('converts a 0.20.0 kebab id to its catalog key', () => {
		expect(findLegacyWidgetKey(resource('motor'), 'set-rpm')).toBe('setRpm')
	})

	it('maps the arm quick-move widget to the control that jogs its joints', () => {
		expect(findLegacyWidgetKey(resource('arm'), 'quick-move')).toBe('moveToJointPositions')
	})

	it('converts the DoCommand id for any resource', () => {
		expect(findLegacyWidgetKey(resource('generic'), 'do-command')).toBe('doCommand')
	})

	it('returns undefined for the composite card, which has no successor', () => {
		expect(findLegacyWidgetKey(resource('camera'), '__resource_card__')).toBeUndefined()
	})
})
