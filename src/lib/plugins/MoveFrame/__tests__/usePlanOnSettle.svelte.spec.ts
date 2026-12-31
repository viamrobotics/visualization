import type { JsonValue } from '@bufbuild/protobuf'

import { flushSync } from 'svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { PreviewMove } from '../usePreviewMove.svelte'

import { PLAN_EDIT_DEBOUNCE_MS, usePlanOnSettle } from '../usePlanOnSettle.svelte'
import {
	createPreviewMoveHarness,
	type PreviewMoveHarness,
} from './__fixtures__/previewMoveHarness.svelte'

vi.mock('#lib/hooks/use3DModels.svelte.js', () => ({
	use3DModels: () => ({
		current: {},
		arms: [],
		grippers: [],
		generics: [],
		shouldRender: false,
		modelCenters: new Map(),
		parseComponent: vi.fn(),
	}),
	matchModel: () => undefined,
	resolveCenter: () => undefined,
}))

const PLAN_REPLY: JsonValue = {
	plan: [{ 'left-arm': [0, 0, 0, 0, 0, 0] }, { 'left-arm': [1, 0, 0, 0, 0, 0] }],
}

const spyPreview = () => ({
	requestPreview: vi.fn(() => Promise.resolve()),
	clear: vi.fn(),
})

interface Inputs {
	canPlan?: boolean
	replanOn?: number
}

let stopRoot: (() => void) | undefined
let harness: PreviewMoveHarness | undefined

const setup = (preview: Pick<PreviewMove, 'requestPreview' | 'clear'>, initial: Inputs = {}) => {
	const inputs = $state({ canPlan: true, replanOn: 0, ...initial })
	let plan!: ReturnType<typeof usePlanOnSettle>
	stopRoot = $effect.root(() => {
		plan = usePlanOnSettle({
			preview,
			canPlan: () => inputs.canPlan,
			replanOn: () => inputs.replanOn,
		})
	})
	flushSync()
	return { plan, inputs }
}

beforeEach(() => {
	vi.useFakeTimers()
})

afterEach(() => {
	stopRoot?.()
	stopRoot = undefined
	harness?.destroy()
	harness = undefined
	vi.useRealTimers()
})

const DRAG_FRAME_COUNT = 20
const EDIT_COUNT = 5
const EDIT_INTERVAL_MS = 100

describe('a gizmo drag', () => {
	it('plans once on release and never during the drag', () => {
		const preview = spyPreview()
		const { plan } = setup(preview)

		for (let frame = 0; frame < DRAG_FRAME_COUNT; frame += 1) plan.drag()
		vi.advanceTimersByTime(PLAN_EDIT_DEBOUNCE_MS * 2)

		expect(plan.isDragging).toBe(true)
		expect(preview.requestPreview).not.toHaveBeenCalled()

		plan.release()

		expect(plan.isDragging).toBe(false)
		expect(preview.requestPreview).toHaveBeenCalledTimes(1)
	})

	it('plans nothing on a release with no drag before it', () => {
		const preview = spyPreview()
		const { plan } = setup(preview)

		plan.release()
		plan.drag()
		plan.release()
		plan.release()

		expect(preview.requestPreview).toHaveBeenCalledTimes(1)
	})

	it('plans nothing on release when the target is not plannable', () => {
		const preview = spyPreview()
		const { plan } = setup(preview, { canPlan: false })

		plan.drag()
		plan.release()

		expect(plan.isDragging).toBe(false)
		expect(preview.requestPreview).not.toHaveBeenCalled()
	})

	it('cancels a pending edit', () => {
		const preview = spyPreview()
		const { plan } = setup(preview)

		plan.edit()
		vi.advanceTimersByTime(PLAN_EDIT_DEBOUNCE_MS - 1)
		plan.drag()
		vi.advanceTimersByTime(PLAN_EDIT_DEBOUNCE_MS * 2)

		expect(preview.requestPreview).not.toHaveBeenCalled()
	})
})

describe('pose field edits', () => {
	it('plans once, a debounce after the last of five edits', () => {
		const preview = spyPreview()
		const { plan } = setup(preview)

		for (let edit = 0; edit < EDIT_COUNT; edit += 1) {
			plan.edit()
			vi.advanceTimersByTime(EDIT_INTERVAL_MS)
		}

		expect(preview.clear).toHaveBeenCalledTimes(EDIT_COUNT)
		expect(preview.requestPreview).not.toHaveBeenCalled()

		vi.advanceTimersByTime(PLAN_EDIT_DEBOUNCE_MS - EDIT_INTERVAL_MS - 1)
		expect(preview.requestPreview).not.toHaveBeenCalled()

		vi.advanceTimersByTime(1)
		expect(preview.requestPreview).toHaveBeenCalledTimes(1)
	})

	it('does not plan when the target stopped being plannable during the wait', () => {
		const preview = spyPreview()
		const { plan, inputs } = setup(preview)

		plan.edit()
		inputs.canPlan = false
		vi.advanceTimersByTime(PLAN_EDIT_DEBOUNCE_MS)

		expect(preview.requestPreview).not.toHaveBeenCalled()
	})

	it('makes no request when unmounted with an edit pending', () => {
		const preview = spyPreview()
		const { plan } = setup(preview)

		plan.edit()
		stopRoot?.()
		stopRoot = undefined
		vi.advanceTimersByTime(PLAN_EDIT_DEBOUNCE_MS * 2)

		expect(preview.requestPreview).not.toHaveBeenCalled()
	})
})

describe('a change to the other plan inputs', () => {
	it('does nothing when the hook is created', () => {
		const preview = spyPreview()
		setup(preview)

		expect(preview.requestPreview).not.toHaveBeenCalled()
		expect(preview.clear).not.toHaveBeenCalled()
	})

	it('replans when plannable', () => {
		const preview = spyPreview()
		const { inputs } = setup(preview)

		inputs.replanOn = 1
		flushSync()

		expect(preview.requestPreview).toHaveBeenCalledTimes(1)
		expect(preview.clear).not.toHaveBeenCalled()
	})

	it('clears when not plannable', () => {
		const preview = spyPreview()
		const { inputs } = setup(preview, { canPlan: false })

		inputs.replanOn = 1
		flushSync()

		expect(preview.requestPreview).not.toHaveBeenCalled()
		expect(preview.clear).toHaveBeenCalledTimes(1)
	})

	it('does nothing during a drag, and release plans', () => {
		const preview = spyPreview()
		const { plan, inputs } = setup(preview)

		plan.drag()
		preview.clear.mockClear()
		inputs.replanOn = 1
		flushSync()

		expect(preview.requestPreview).not.toHaveBeenCalled()
		expect(preview.clear).not.toHaveBeenCalled()

		plan.release()
		expect(preview.requestPreview).toHaveBeenCalledTimes(1)
	})

	it('drops a pending edit so only one request follows', () => {
		const preview = spyPreview()
		const { plan, inputs } = setup(preview)

		plan.edit()
		inputs.replanOn = 1
		flushSync()
		vi.advanceTimersByTime(PLAN_EDIT_DEBOUNCE_MS * 2)

		expect(preview.requestPreview).toHaveBeenCalledTimes(1)
	})
})

describe('replan and cancel', () => {
	it('replan plans now and drops a pending edit', () => {
		const preview = spyPreview()
		const { plan } = setup(preview)

		plan.edit()
		plan.replan()
		vi.advanceTimersByTime(PLAN_EDIT_DEBOUNCE_MS * 2)

		expect(preview.requestPreview).toHaveBeenCalledTimes(1)
	})

	it('cancel clears the plan and drops a pending edit', () => {
		const preview = spyPreview()
		const { plan } = setup(preview)

		plan.edit()
		preview.clear.mockClear()
		plan.cancel()
		vi.advanceTimersByTime(PLAN_EDIT_DEBOUNCE_MS * 2)

		expect(preview.clear).toHaveBeenCalledTimes(1)
		expect(preview.requestPreview).not.toHaveBeenCalled()
	})
})

describe('with the real preview', () => {
	it('never lands a plan that a new drag frame cancelled', async () => {
		harness = createPreviewMoveHarness([])
		const { plan } = setup(harness.preview)

		plan.drag()
		plan.release()
		expect(harness.pending).toHaveLength(1)
		expect(harness.preview.status).toBe('planning')

		plan.drag()
		expect(harness.pending[0]!.signal?.aborted).toBe(true)

		harness.pending[0]!.resolve(PLAN_REPLY)
		await vi.advanceTimersByTimeAsync(0)

		expect(harness.preview.status).toBe('idle')
		expect(harness.preview.message).toBeUndefined()
		expect(harness.preview.trajectory).toEqual([])
	})
})
