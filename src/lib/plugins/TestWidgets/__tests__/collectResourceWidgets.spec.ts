import type { ResourceName } from '@viamrobotics/sdk'
import type { ResourceWidgetDefinition } from '@viamrobotics/test-widgets'

import { showResourceWidget, supportsDoCommand } from '@viamrobotics/test-widgets'
import { commonWidgets, widgetsForResource } from '@viamrobotics/test-widgets/widgets'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { collectResourceWidgets, DO_COMMAND_WIDGET_ID } from '../collectResourceWidgets'

vi.mock('@viamrobotics/test-widgets/widgets', () => ({
	widgetsForResource: vi.fn(),
	commonWidgets: {
		widgets: {
			doCommand: {
				component: () => undefined,
				kind: 'api',
				size: { width: { min: 'xs', max: '4xl' }, height: 'lg' },
			},
		},
	},
}))

vi.mock('@viamrobotics/test-widgets', () => ({
	showResourceWidget: vi.fn(),
	supportsDoCommand: vi.fn(),
	formatResourceAPI: ({ namespace, type, subtype }: ResourceName) =>
		`${namespace}:${type}:${subtype}`,
	ResourceTriplets: { Motion: 'rdk:service:motion' },
}))

const definition = {
	component: () => undefined,
	kind: 'api',
	size: { width: { min: 'xs', max: 'xs' }, height: 'sm' },
} as unknown as ResourceWidgetDefinition

const doCommandToggle = {
	id: DO_COMMAND_WIDGET_ID,
	label: 'DoCommand',
	definition: commonWidgets.widgets.doCommand,
}

const resource = (subtype: string, type = 'component', namespace = 'rdk'): ResourceName =>
	({ namespace, type, subtype, name: `my-${subtype}` }) as ResourceName

beforeEach(() => {
	vi.mocked(widgetsForResource).mockReturnValue(undefined)
	vi.mocked(showResourceWidget).mockReturnValue(true)
	vi.mocked(supportsDoCommand).mockReturnValue(false)
})

describe('collectResourceWidgets', () => {
	it('returns the catalog widgets in declared order, labeled by key in PascalCase', () => {
		vi.mocked(widgetsForResource).mockReturnValue({
			widgets: { getJointPositions: definition, stop: definition },
		})

		expect(collectResourceWidgets(resource('arm'))).toEqual([
			{ id: 'getJointPositions', label: 'GetJointPositions', definition },
			{ id: 'stop', label: 'Stop', definition },
		])
	})

	it('returns nothing for a resource with no catalog entry', () => {
		expect(collectResourceWidgets(resource('generic'))).toEqual([])
	})

	it('returns nothing for a resource whose catalog entry is empty', () => {
		vi.mocked(widgetsForResource).mockReturnValue({ widgets: {} })

		expect(collectResourceWidgets(resource('navigation', 'service'))).toEqual([])
	})

	it('surfaces the motion service Move control even when the registry hides it', () => {
		vi.mocked(widgetsForResource).mockReturnValue({ widgets: { move: definition } })
		vi.mocked(showResourceWidget).mockReturnValue(false)

		expect(collectResourceWidgets(resource('motion', 'service'))).toEqual([
			{ id: 'move', label: 'Move', definition },
		])
	})
})

describe('collectResourceWidgets — DoCommand', () => {
	beforeEach(() => {
		vi.mocked(supportsDoCommand).mockReturnValue(true)
	})

	it('appends a DoCommand toggle after the catalog widgets', () => {
		vi.mocked(widgetsForResource).mockReturnValue({ widgets: { getJointPositions: definition } })

		const result = collectResourceWidgets(resource('arm'))

		expect(result.map((toggle) => toggle.id)).toEqual(['getJointPositions', DO_COMMAND_WIDGET_ID])
		expect(result.at(-1)).toEqual(doCommandToggle)
	})

	it('offers only DoCommand for a capable resource with no catalog entry (generic)', () => {
		expect(collectResourceWidgets(resource('generic'))).toEqual([doCommandToggle])
	})

	it('offers DoCommand for the motion service alongside its Move control', () => {
		vi.mocked(widgetsForResource).mockReturnValue({ widgets: { move: definition } })
		vi.mocked(showResourceWidget).mockReturnValue(false)

		const result = collectResourceWidgets(resource('motion', 'service'))

		expect(result.map((toggle) => toggle.id)).toEqual(['move', DO_COMMAND_WIDGET_ID])
	})

	it('omits DoCommand for an unsupported resource', () => {
		vi.mocked(widgetsForResource).mockReturnValue({ widgets: { metadata: definition } })
		vi.mocked(supportsDoCommand).mockReturnValue(false)

		const result = collectResourceWidgets(resource('mlmodel', 'service'))

		expect(result.map((toggle) => toggle.id)).toEqual(['metadata'])
	})

	it('omits DoCommand for a hidden resource even when it is capable', () => {
		vi.mocked(showResourceWidget).mockReturnValue(false)

		expect(collectResourceWidgets(resource('sensor', 'component', 'rdk-internal'))).toEqual([])
	})
})
