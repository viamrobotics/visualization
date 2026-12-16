import type { ResourceName } from '@viamrobotics/sdk'
import type { ResourceWidgetDefinition } from '@viamrobotics/test-widgets'

import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { usePartID } from '#lib/hooks/usePartID.svelte.js'

import { collectResourceWidgets } from '../collectResourceWidgets'
import ResourceWidgetPanel from '../ResourceWidgetPanel.svelte'
import { useTestWidgets } from '../useTestWidgets.svelte'
import DummyWidget from './__fixtures__/DummyWidget.svelte'

vi.mock('#lib/components/overlay/FloatingPanel.svelte', async () => {
	const MockFloatingPanel = await import('./__fixtures__/MockFloatingPanel.svelte')
	return { default: MockFloatingPanel.default }
})

vi.mock('../ResourceStopBar.svelte', async () => {
	const MockResourceStopBar = await import('./__fixtures__/MockResourceStopBar.svelte')
	return { default: MockResourceStopBar.default }
})

vi.mock('@viamrobotics/test-widgets', () => ({
	HEIGHT_BAND_PX: { sm: 120, md: 240, lg: 480 },
	WIDTH_CLASS_PX: { xs: 320, '2xl': 672, '4xl': 896 },
}))

vi.mock('@threlte/core/webgpu', () => ({
	useThrelte: () => ({ dom: { clientWidth: 1000, clientHeight: 800 } }),
}))

vi.mock('#lib/hooks/usePartID.svelte.js', () => ({ usePartID: vi.fn() }))
vi.mock('../useTestWidgets.svelte', () => ({ useTestWidgets: vi.fn() }))
vi.mock('../collectResourceWidgets', () => ({ collectResourceWidgets: vi.fn() }))

describe('ResourceWidgetPanel', () => {
	const partID = 'part1'
	const resource = {
		namespace: 'rdk',
		type: 'component',
		subtype: 'arm',
		name: 'arm1',
	} as ResourceName

	const definition: ResourceWidgetDefinition = {
		component: DummyWidget,
		kind: 'api',
		size: { width: { min: 'xs', max: 'xs' }, height: 'sm' },
	}

	const mockPartID = { current: partID }
	const setOpen = vi.fn()
	const store = {
		openFor: vi.fn(() => []),
		isOpen: vi.fn(() => false),
		setOpen,
		rectFor: vi.fn(() => undefined),
		saveRect: vi.fn(),
	}

	beforeEach(() => {
		vi.clearAllMocks()
		vi.mocked(useTestWidgets).mockReturnValue(store as never)
		vi.mocked(usePartID).mockReturnValue(mockPartID as never)
		vi.mocked(collectResourceWidgets).mockReturnValue([])
	})

	const stopEntry = { id: 'stop', label: 'Stop', definition }

	it('renders the stop bar for a resource that has a Stop widget', () => {
		vi.mocked(collectResourceWidgets).mockReturnValue([stopEntry])

		render(ResourceWidgetPanel, {
			props: {
				resource,
				widgetId: 'isMoving',
				definition,
				title: 'arm1 · IsMoving',
				stackIndex: 0,
			},
		})

		expect(screen.getByText('stop-bar:arm1')).toBeInTheDocument()
	})

	it('omits the stop bar when the panel is the Stop widget itself', () => {
		vi.mocked(collectResourceWidgets).mockReturnValue([stopEntry])

		render(ResourceWidgetPanel, {
			props: { resource, widgetId: 'stop', definition, title: 'arm1 · Stop', stackIndex: 0 },
		})

		expect(screen.queryByText('stop-bar:arm1')).not.toBeInTheDocument()
	})

	it('renders the provided widget component with the resource name', () => {
		render(ResourceWidgetPanel, {
			props: {
				resource,
				widgetId: 'isMoving',
				definition,
				title: 'arm1 · IsMoving',
				stackIndex: 0,
			},
		})

		expect(screen.getByText('dummy:part1:arm1')).toBeInTheDocument()
	})

	it('closes by removing its own (resource, widget) entry from the store', async () => {
		render(ResourceWidgetPanel, {
			props: {
				resource,
				widgetId: 'isMoving',
				definition,
				title: 'arm1 · IsMoving',
				stackIndex: 0,
			},
		})

		await fireEvent.click(screen.getByRole('button', { name: /close panel/i }))

		await waitFor(() => {
			expect(setOpen).toHaveBeenCalledWith(partID, 'arm1', 'isMoving', false)
		})
	})
})
