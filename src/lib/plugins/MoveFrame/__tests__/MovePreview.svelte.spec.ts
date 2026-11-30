import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type { TrajectoryPlayer } from '#lib/motion/trajectoryPlayer.svelte.js'

import type { PreviewMove, PreviewStatus } from '../usePreviewMove.svelte'

import MovePreview from '../MovePreview.svelte'

const player = (overrides: Partial<TrajectoryPlayer> = {}): TrajectoryPlayer => ({
	currentStep: 0,
	totalSteps: 0,
	lastStep: 0,
	isPlaying: false,
	atEnd: true,
	play: vi.fn(),
	pause: vi.fn(),
	toggle: vi.fn(),
	seek: vi.fn(),
	stepBy: vi.fn(),
	reset: vi.fn(),
	...overrides,
})

const preview = (overrides: Partial<PreviewMove> = {}): PreviewMove => ({
	status: 'idle',
	message: undefined,
	trajectory: [],
	plannedSteps: 0,
	waypointIndices: [],
	detail: 'waypoints',
	player: player(),
	requestPreview: vi.fn(),
	clear: vi.fn(),
	...overrides,
})

describe('MovePreview', () => {
	it('shows nothing before a plan is asked for, with no button to ask for one', () => {
		render(MovePreview, { props: { preview: preview(), frameName: 'arm' } })

		expect(screen.queryByRole('button')).not.toBeInTheDocument()
		expect(screen.queryByRole('alert')).not.toBeInTheDocument()
		expect(screen.queryByRole('status')).not.toBeInTheDocument()
		expect(screen.queryByRole('slider')).not.toBeInTheDocument()
	})

	it('says it is planning through role=status', () => {
		render(MovePreview, { props: { preview: preview({ status: 'planning' }), frameName: 'arm' } })

		expect(screen.getByRole('status')).toHaveTextContent('Planning a path…')
	})

	it.each([
		['error', 'Motion service returned no trajectory for this move.', 'alert'],
		['error', 'no plan found within the constraints', 'alert'],
		['already-at-goal', '"arm" is already at the target.', 'status'],
	] satisfies [PreviewStatus, string, 'alert' | 'status'][])(
		'reports a %s message through role=%s',
		(status, message, role) => {
			render(MovePreview, { props: { preview: preview({ status, message }), frameName: 'arm' } })

			expect(screen.getByRole(role)).toHaveTextContent(message)
		}
	)

	it('says what playback is made of once a plan is ready', () => {
		render(MovePreview, {
			props: {
				preview: preview({
					status: 'ready',
					plannedSteps: 12,
					player: player({ totalSteps: 12, lastStep: 11 }),
				}),
				frameName: 'arm',
			},
		})

		expect(screen.getByText('This preview is an approximation')).toBeInTheDocument()
	})

	it('explains the waypoint frames in the tooltip by the toggle', async () => {
		const user = userEvent.setup()
		render(MovePreview, {
			props: {
				preview: preview({
					status: 'ready',
					plannedSteps: 12,
					player: player({ totalSteps: 12, lastStep: 11 }),
				}),
				frameName: 'arm',
			},
		})

		await user.hover(screen.getByRole('button', { name: 'About these frames' }))

		expect(
			await screen.findByText(/12 frames, one per configuration the planner returned/)
		).toBeInTheDocument()
	})

	it('spells out the caveat in the approximation notice tooltip', async () => {
		const user = userEvent.setup()
		render(MovePreview, {
			props: { preview: preview({ status: 'ready', plannedSteps: 12 }), frameName: 'arm' },
		})

		await user.hover(screen.getByRole('button', { name: 'About this approximation' }))

		expect(
			await screen.findByText(/how it moves between them is the component's decision/i)
		).toBeInTheDocument()
	})

	it('counts interpolated frames against the waypoints they span', async () => {
		const user = userEvent.setup()
		render(MovePreview, {
			props: {
				preview: preview({
					status: 'ready',
					detail: 'interpolated',
					plannedSteps: 4,
					player: player({ totalSteps: 96, lastStep: 95 }),
				}),
				frameName: 'arm',
			},
		})

		await user.hover(screen.getByRole('button', { name: 'About these frames' }))

		expect(await screen.findByText(/96 frames across 4 planned waypoints/)).toBeInTheDocument()
	})

	it('switches what a frame represents when the toggle is used', async () => {
		const setDetail = vi.fn()
		const state = preview({
			status: 'ready',
			plannedSteps: 4,
			player: player({ totalSteps: 4, lastStep: 3 }),
		})
		Object.defineProperty(state, 'detail', {
			get: () => 'waypoints',
			set: setDetail,
		})
		render(MovePreview, { props: { preview: state, frameName: 'arm' } })

		await userEvent.click(screen.getByRole('radio', { name: 'Interpolated' }))

		expect(setDetail).toHaveBeenCalledWith('interpolated')
	})

	it('shows which framing is in effect', () => {
		render(MovePreview, {
			props: {
				preview: preview({ status: 'ready', detail: 'interpolated', plannedSteps: 4 }),
				frameName: 'arm',
			},
		})

		expect(screen.getByRole('radio', { name: 'Interpolated' })).toBeChecked()
		expect(screen.getByRole('radio', { name: 'Waypoints' })).not.toBeChecked()
	})

	it('offers a scrubber labelled for the frame it previews', () => {
		render(MovePreview, {
			props: {
				preview: preview({ status: 'ready', player: player({ totalSteps: 2, lastStep: 1 }) }),
				frameName: 'arm',
			},
		})

		expect(screen.getByRole('slider', { name: 'arm preview step' })).toBeInTheDocument()
	})
})
