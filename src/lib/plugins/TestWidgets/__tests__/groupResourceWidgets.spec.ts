import type { ResourceWidgetDefinition } from '@viamrobotics/test-widgets'

import { describe, expect, it } from 'vitest'

import type { ResourceWidgetEntry } from '../collectResourceWidgets'

import { groupResourceWidgets } from '../groupResourceWidgets'

const entry = (id: string, kind: ResourceWidgetDefinition['kind']): ResourceWidgetEntry => ({
	id,
	label: id,
	definition: { kind } as ResourceWidgetDefinition,
})

describe('groupResourceWidgets', () => {
	it('separates Stop, controls, and one-method widgets, keeping declared order', () => {
		const jog = entry('jog', 'control')
		const isMoving = entry('isMoving', 'api')
		const joints = entry('joints', 'control')
		const stop = entry('stop', 'api')
		const doCommand = entry('doCommand', 'api')

		expect(groupResourceWidgets([jog, isMoving, joints, stop, doCommand])).toEqual({
			stop,
			controls: [jog, joints],
			apis: [isMoving, doCommand],
		})
	})

	it('leaves stop undefined for a resource that does not move', () => {
		const getReadings = entry('getReadings', 'api')

		expect(groupResourceWidgets([getReadings])).toEqual({
			stop: undefined,
			controls: [],
			apis: [getReadings],
		})
	})
})
