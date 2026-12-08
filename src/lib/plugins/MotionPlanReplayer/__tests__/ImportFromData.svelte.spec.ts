import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/svelte'
import { userEvent } from '@testing-library/user-event'
import { dataApi } from '@viamrobotics/sdk'
import { type World } from 'koota'
import { flushSync } from 'svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { MotionPlanReplayerContext } from '../useMotionPlanReplayer.svelte'

import ImportFromDataHarness from './__fixtures__/ImportFromDataHarness.svelte'

const capturedFile = new dataApi.BinaryData({
	metadata: new dataApi.BinaryMetadata({ binaryDataId: 'id-1', fileName: 'plan-a.json' }),
})

vi.mock('@viamrobotics/svelte-sdk', () => ({
	useViamClient: () => ({
		current: {
			dataClient: {
				binaryDataByFilter: async () => ({ data: [capturedFile], count: 1n, last: '' }),
			},
		},
	}),
}))

vi.mock('@viamrobotics/prime-ui', async (importOriginal) => ({
	...(await importOriginal<typeof import('@viamrobotics/prime-ui')>()),
	useToast: () => ({ info: vi.fn(), success: vi.fn(), warning: vi.fn(), danger: vi.fn() }),
}))

describe('ImportFromData', () => {
	let ctx: MotionPlanReplayerContext
	let world: World

	beforeEach(() => {
		render(ImportFromDataHarness, {
			props: {
				onReady: (readyCtx: MotionPlanReplayerContext, readyWorld: World) => {
					ctx = readyCtx
					world = readyWorld
				},
			},
		})
		ctx.addPlan('plan-a.json', 'content', undefined, { binaryDataId: 'id-1', select: false })
	})

	afterEach(() => world.destroy())

	const openDialog = async () => {
		await userEvent.click(screen.getByRole('button', { name: 'Import from data' }))
		return screen.findByRole('checkbox', { name: 'Select plan-a.json' })
	}

	it('locks the row of a plan that is already loaded', async () => {
		const checkbox = await openDialog()

		expect(checkbox, 'the same plan would load twice').toBeDisabled()
	})

	it('frees the row again once that plan is removed', async () => {
		const checkbox = await openDialog()

		ctx.removePlan(0)
		flushSync()

		expect(checkbox, 'a removed plan could never be imported again').toBeEnabled()
	})
})
