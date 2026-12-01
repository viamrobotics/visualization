import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'

import { axisField, enterNumber } from '#lib/__tests__/__fixtures__/numberFields.js'

import GeometryFields from '../GeometryFields.svelte'
import { MIXED, type Shared } from '../sharedValue'

const renderBox = (
	dimensions: Record<'x' | 'y' | 'z', Shared<number>> = { x: 10, y: 20, z: 30 }
) => {
	const ontypechange = vi.fn()
	const ondimensionchange = vi.fn()
	render(GeometryFields, {
		props: {
			type: 'box',
			dimensions,
			includeNone: true,
			canCreateCylinder: false,
			ontypechange,
			ondimensionchange,
		},
	})
	return { ontypechange, ondimensionchange }
}

describe('GeometryFields', () => {
	it('renders the box dimensions for a box', () => {
		renderBox()

		expect(screen.getByRole('group', { name: 'box dimensions (mm)' })).toBeInTheDocument()
	})

	it('renders no dimension fields for none', () => {
		render(GeometryFields, {
			props: {
				type: 'none',
				dimensions: {},
				includeNone: true,
				canCreateCylinder: false,
				ontypechange: vi.fn(),
				ondimensionchange: vi.fn(),
			},
		})

		expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument()
		expect(screen.getByRole('tab', { name: 'None' })).toHaveAttribute('aria-selected', 'true')
	})

	it('reports the picked type', async () => {
		const { ontypechange } = renderBox()

		await userEvent.click(screen.getByRole('tab', { name: 'Sphere' }))

		expect(ontypechange).toHaveBeenCalledWith('sphere')
	})

	it('reports only the dimension the user changed', async () => {
		const { ondimensionchange } = renderBox()

		await userEvent.type(screen.getByRole('spinbutton', { name: 'X' }), '5')

		expect(ondimensionchange).toHaveBeenLastCalledWith({ x: 105 })
	})

	it('reports no size of 0 or less, since typing is not clamped to the minimum', async () => {
		const { ondimensionchange } = renderBox()

		await enterNumber(axisField('box dimensions (mm)', 'X'), '-5')

		expect(ondimensionchange).not.toHaveBeenCalled()
	})

	it('shows a mixed dimension empty', () => {
		renderBox({ x: MIXED, y: 20, z: 30 })

		expect(screen.getByRole('spinbutton', { name: 'X' })).toHaveValue(null)
	})

	it('does not report a change when the props change', async () => {
		const ontypechange = vi.fn()
		const ondimensionchange = vi.fn()
		const { rerender } = render(GeometryFields, {
			props: {
				type: 'box',
				dimensions: { x: 1, y: 2, z: 3 },
				includeNone: true,
				canCreateCylinder: false,
				ontypechange,
				ondimensionchange,
			},
		})

		await rerender({ type: 'sphere', dimensions: { r: 5 } })
		await rerender({ type: 'box', dimensions: { x: 9, y: 9, z: 9 } })

		expect(ontypechange).not.toHaveBeenCalled()
		expect(ondimensionchange).not.toHaveBeenCalled()
	})

	describe('the cylinder tab', () => {
		const renderType = (type: 'box' | 'cylinder', canCreateCylinder: boolean) =>
			render(GeometryFields, {
				props: {
					type,
					dimensions: {},
					includeNone: false,
					canCreateCylinder,
					ontypechange: vi.fn(),
					ondimensionchange: vi.fn(),
				},
			})

		it('is enabled when the server can run a cylinder', () => {
			renderType('box', true)

			expect(screen.getByRole('tab', { name: 'Cylinder' })).not.toHaveAttribute('aria-disabled')
		})

		it('is disabled when the server cannot run a cylinder', () => {
			renderType('box', false)

			expect(screen.getByRole('tab', { name: 'Cylinder' })).toHaveAttribute('aria-disabled', 'true')
		})

		it('says why it is disabled on hover', async () => {
			renderType('box', false)

			await userEvent.hover(screen.getByRole('tab', { name: 'Cylinder' }))

			expect(await screen.findByText('Cylinders need viam-server v1.18 or newer.')).toBeVisible()
		})

		it('is enabled for a geometry that is already a cylinder, whatever the server', () => {
			renderType('cylinder', false)

			expect(screen.getByRole('tab', { name: 'Cylinder' })).not.toHaveAttribute('aria-disabled')
		})

		it('stays for a geometry that is already a cylinder', () => {
			renderType('cylinder', false)

			expect(screen.getByRole('group', { name: 'cylinder dimensions (mm)' })).toBeInTheDocument()
		})

		it('reports cylinder as the new type when picked', async () => {
			const ontypechange = vi.fn()
			render(GeometryFields, {
				props: {
					type: 'box',
					dimensions: {},
					includeNone: false,
					canCreateCylinder: true,
					ontypechange,
					ondimensionchange: vi.fn(),
				},
			})

			await userEvent.click(screen.getByRole('tab', { name: 'Cylinder' }))

			expect(ontypechange).toHaveBeenCalledWith('cylinder')
		})
	})
})
