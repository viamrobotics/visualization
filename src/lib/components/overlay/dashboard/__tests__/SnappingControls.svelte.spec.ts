import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom/vitest'

import { useSettings } from '#lib/hooks/useSettings.svelte.js'

import SnappingControls from '../SnappingControls.svelte'

vi.mock('#lib/hooks/useSettings.svelte.js', () => ({ useSettings: vi.fn() }))

const SNAP_TRANSLATE_M = 0.05
const SNAP_ROTATE_DEG = 15

const settingsWith = (snapping: boolean) => ({
	current: {
		snapping,
		snapIncrement: true,
		snapTranslate: SNAP_TRANSLATE_M,
		snapRotate: SNAP_ROTATE_DEG,
	},
})

describe('<SnappingControls>', () => {
	let settings: ReturnType<typeof settingsWith>

	beforeEach(() => {
		settings = settingsWith(true)
		vi.mocked(useSettings).mockReturnValue(settings as unknown as ReturnType<typeof useSettings>)
	})

	it('shows snapping as pressed while it is applied', () => {
		render(SnappingControls)

		expect(screen.getByRole('button', { name: 'Snapping' })).toHaveAttribute('aria-pressed', 'true')
	})

	it('shows snapping as not pressed while it is off', () => {
		settings.current.snapping = false

		render(SnappingControls)

		expect(screen.getByRole('button', { name: 'Snapping' })).toHaveAttribute(
			'aria-pressed',
			'false'
		)
	})

	it('turns snapping off from the toggle', async () => {
		render(SnappingControls)

		await userEvent.click(screen.getByRole('button', { name: 'Snapping' }))

		expect(settings.current.snapping).toBe(false)
	})
})
