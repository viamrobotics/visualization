import type { JsonValue } from '@bufbuild/protobuf'
import type { MotionClient, ResourceName } from '@viamrobotics/sdk'
import type { Entity } from 'koota'

import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen } from '@testing-library/svelte'
import { WorldState } from '@viamrobotics/sdk'
import { createResourceClient, useResourceStatuses } from '@viamrobotics/svelte-sdk'
import { tick } from 'svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { axisField, enterNumber } from '#lib/__tests__/__fixtures__/numberFields.js'
import { usePartID } from '#lib/hooks/usePartID.svelte.js'
import {
	createPersistedStatesContext,
	createStoredState,
	PERSISTED_STATES_CONTEXT_KEY,
} from '#lib/hooks/usePersistedStates.svelte.js'
import { Pose } from '#lib/math/index.js'

import MoveControls from '../MoveControls.svelte'
import { moveExecutionOwner } from '../moveExecutionOwner.svelte'
import { PLAN_EDIT_DEBOUNCE_MS } from '../usePlanOnSettle.svelte'
import { testFrames } from './__fixtures__/testFrames.svelte'

vi.mock('#lib/components/overlay/details/DetailsPanel.svelte', async () => {
	const MockDetailsPanel = await import('./__fixtures__/MockDetailsPanel.svelte')
	return { default: MockDetailsPanel.default }
})
vi.mock('../MoveGizmo.svelte', async () => {
	const MockScene = await import('./__fixtures__/MockSceneComponent.svelte')
	return { default: MockScene.default }
})
vi.mock('../MoveTargetGhost.svelte', async () => {
	const MockScene = await import('./__fixtures__/MockSceneComponent.svelte')
	return { default: MockScene.default }
})
vi.mock('../useMoveGhosts.svelte', () => ({ useMoveGhosts: () => undefined }))

// The real drawing needs a koota world and kinematics. Every plan draws here, one frame per waypoint.
vi.mock('../useTrajectoryDrawing.svelte', async (importOriginal) => {
	const { useFakeTrajectoryDrawing } = await import('./__fixtures__/fakeTrajectoryDrawing.svelte')
	return {
		...(await importOriginal<typeof import('../useTrajectoryDrawing.svelte')>()),
		useTrajectoryDrawing: useFakeTrajectoryDrawing,
	}
})

const ik = vi.hoisted(() => ({
	residual: undefined as { translationMm: number; rotationDeg: number } | undefined,
	drag: undefined as unknown as (goal: unknown) => void,
	release: undefined as unknown as () => void,
}))
vi.mock('../useIkGhost.svelte', () => ({
	useIkGhost: () => ({
		get residual() {
			return ik.residual
		},
		isReached: undefined,
		drag: ik.drag,
		release: ik.release,
	}),
}))

vi.mock('#lib/hooks/useFrames.svelte.js', async () => {
	const { testFrames: frames } = await import('./__fixtures__/testFrames.svelte')
	return { useFrames: () => frames.context }
})

const moved = vi.hoisted(() => ({ matrix: undefined as unknown }))
vi.mock('../useMovedFrameMatrix.svelte', () => ({
	useMovedFrameMatrix: () => ({
		get current() {
			return moved.matrix
		},
	}),
}))

vi.mock('#lib/hooks/useSettings.svelte.js', () => ({
	RefreshRates: { poses: 'poses' },
	useSettings: () => ({
		current: { interactionMode: 'navigate', refreshRates: { poses: 500 } },
	}),
}))

const toast = vi.hoisted(() => ({
	success: (() => undefined) as (message: string) => void,
	warning: (() => undefined) as (message: string) => void,
	danger: (() => undefined) as (message: string) => void,
	info: (() => undefined) as (message: string) => void,
}))
vi.mock('@viamrobotics/prime-ui', async (importOriginal) => ({
	...(await importOriginal<typeof import('@viamrobotics/prime-ui')>()),
	useToast: () => toast,
}))

vi.mock('@viamrobotics/svelte-sdk', () => ({
	useResourceStatuses: vi.fn(),
	createResourceClient: vi.fn(),
	useRobotClient: vi.fn(() => ({ current: undefined })),
	createRobotQuery: vi.fn(() => ({ data: undefined })),
}))
vi.mock('#lib/hooks/usePartID.svelte.js', () => ({ usePartID: vi.fn() }))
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
vi.mock('#lib/hooks/useArmClient.svelte.js', () => ({
	useArmClient: () => ({ names: [], currentPositions: {} }),
}))

/** One `doCommand` held open, so a test decides when and how it answers. */
interface PendingCommand {
	command: Record<string, JsonValue>
	signal: AbortSignal | undefined
	resolve: (value: JsonValue) => void
	reject: (error: unknown) => void
}

const PLAN_LINE = 'Plans on the machine and moves. The path is not shown first.'
const RUN_LINE = 'Runs the drawn path.'
const STAGE_LINE = 'Drag the gizmo or edit the pose to stage a target.'
const AT_GOAL_LINE = 'Already at the target.'
/** Long enough that a retry, had one been scheduled, would have fired. */
const WAIT_FOR_ANY_RETRY_MS = PLAN_EDIT_DEBOUNCE_MS * 10

const THREE_STEP_PLAN = { plan: [{ arm: [0, 0] }, { arm: [1, 1] }, { arm: [2, 2] }] }
const AT_GOAL_PLAN = { plan: [{ arm: [0, 0] }, { arm: [0, 0] }] }

const builtin = {
	name: { namespace: 'rdk', type: 'service', subtype: 'motion', name: 'builtin' },
} as unknown as ResourceName

/** The panel only hands the entity to the shell and the ghosts, both stubbed here. */
const entity = 1 as unknown as Entity

let pending: PendingCommand[] = []
const doCommand = vi.fn<MotionClient['doCommand']>()
const move = vi.fn<MotionClient['move']>()

const planRequests = () => doCommand.mock.calls.filter(([command]) => 'plan' in command)
const executeRequests = () => doCommand.mock.calls.filter(([command]) => 'execute' in command)

const moveButton = () => screen.getByRole('button', { name: 'Move' })

const renderPanel = (worldStateJson = '') => {
	const persistedStates = createPersistedStatesContext(undefined)
	persistedStates.states.set(
		'move-world-state:part1:arm',
		createStoredState(undefined, 'move-world-state:part1:arm', worldStateJson)
	)
	return render(MoveControls, {
		props: { entity, frameName: 'arm' },
		context: new Map([[PERSISTED_STATES_CONTEXT_KEY, persistedStates]]),
	})
}

/** Edit a pose field, then let the debounce run out so the panel plans. */
const stageTarget = async () => {
	await enterNumber(axisField('move target position (mm)', 'X'), '500')
	await vi.advanceTimersByTimeAsync(PLAN_EDIT_DEBOUNCE_MS)
	await tick()
}

/** Answer the oldest held-open command and let the panel catch up. */
const answer = async (reply: JsonValue) => {
	const next = pending.shift()
	if (!next) throw new Error('no command is waiting for an answer')
	next.resolve(reply)
	await vi.advanceTimersByTimeAsync(0)
	await tick()
}

const failNext = async (error: Error) => {
	const next = pending.shift()
	if (!next) throw new Error('no command is waiting for an answer')
	next.reject(error)
	await vi.advanceTimersByTimeAsync(0)
	await tick()
}

beforeEach(() => {
	vi.clearAllMocks()
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
	pending = []
	moved.matrix = new Pose(100, -250, 40).toMatrix4()
	ik.residual = undefined
	ik.drag = vi.fn()
	ik.release = vi.fn()
	toast.success = vi.fn()
	toast.warning = vi.fn()
	toast.danger = vi.fn()
	toast.info = vi.fn()
	testFrames.setParts([])

	doCommand.mockImplementation(
		(command, callOptions) =>
			new Promise<JsonValue>((resolve, reject) => {
				pending.push({
					command: command as Record<string, JsonValue>,
					signal: callOptions?.signal,
					resolve,
					reject,
				})
			})
	)
	move.mockResolvedValue(true)

	vi.mocked(usePartID).mockReturnValue({ current: 'part1' } as never)
	vi.mocked(useResourceStatuses).mockReturnValue({ current: [builtin] } as never)
	vi.mocked(createResourceClient).mockReturnValue({
		current: { doCommand, move } as unknown as MotionClient,
	} as never)
})

afterEach(() => {
	vi.useRealTimers()
	moveExecutionOwner.release('arm')
})

describe('the Move button', () => {
	it('is disabled with nothing staged, and says how to stage a target', async () => {
		renderPanel()

		expect(moveButton()).toHaveAttribute('aria-disabled', 'true')
		expect(moveButton()).toHaveAccessibleDescription(STAGE_LINE)

		await fireEvent.click(moveButton())

		expect(doCommand).not.toHaveBeenCalled()
		expect(move).not.toHaveBeenCalled()
	})

	it('plans once the pose edit settles, and not before', async () => {
		renderPanel()

		await enterNumber(axisField('move target position (mm)', 'X'), '500')
		await vi.advanceTimersByTimeAsync(PLAN_EDIT_DEBOUNCE_MS - 1)
		expect(planRequests()).toHaveLength(0)

		await vi.advanceTimersByTimeAsync(1)
		expect(planRequests()).toHaveLength(1)
	})

	it('plans and moves on the machine while planning, canceling the plan in flight', async () => {
		renderPanel()
		await stageTarget()
		const inFlight = pending[0]

		expect(screen.getByText('Planning a path…')).toBeInTheDocument()
		expect(moveButton()).not.toHaveAttribute('aria-disabled')
		expect(moveButton()).toHaveAccessibleDescription(PLAN_LINE)

		await fireEvent.click(moveButton())

		expect(move).toHaveBeenCalledWith(
			{ referenceFrame: 'world', pose: expect.any(Pose) },
			'arm',
			undefined,
			undefined
		)
		expect(executeRequests()).toHaveLength(0)
		expect(inFlight?.signal?.aborted).toBe(true)
	})

	it('runs the drawn plan when it is ready', async () => {
		renderPanel()
		await stageTarget()
		await answer(THREE_STEP_PLAN)

		expect(moveButton()).toHaveAccessibleDescription(RUN_LINE)

		await fireEvent.click(moveButton())

		expect(executeRequests()).toHaveLength(1)
		expect(executeRequests()[0]?.[0]).toMatchObject({ execute: THREE_STEP_PLAN.plan })
		expect(move).not.toHaveBeenCalled()
	})

	it('plans and moves on the machine after a failed plan, keeping the error on screen', async () => {
		renderPanel()
		await stageTarget()
		await failNext(new Error('no plan found within the constraints'))

		expect(screen.getByRole('alert')).toHaveTextContent('no plan found within the constraints')
		expect(moveButton()).toHaveAccessibleDescription(PLAN_LINE)

		await fireEvent.click(moveButton())

		expect(move).toHaveBeenCalledTimes(1)
		expect(executeRequests()).toHaveLength(0)
	})

	it('keeps the IK ghost up through a failed plan', async () => {
		renderPanel()
		await stageTarget()
		vi.mocked(ik.release).mockClear()

		await failNext(new Error('no plan found within the constraints'))

		expect(ik.release).not.toHaveBeenCalled()
	})

	it('never retries a failed plan on its own', async () => {
		renderPanel()
		await stageTarget()
		await failNext(new Error('no plan found within the constraints'))

		await vi.advanceTimersByTimeAsync(WAIT_FOR_ANY_RETRY_MS)

		expect(planRequests()).toHaveLength(1)
	})

	it('is disabled when the frame is already at the target', async () => {
		renderPanel()
		await stageTarget()
		await answer(AT_GOAL_PLAN)

		expect(screen.getByText('"arm" is already at the target.')).toBeInTheDocument()
		expect(moveButton()).toHaveAttribute('aria-disabled', 'true')
		expect(moveButton()).toHaveAccessibleDescription(AT_GOAL_LINE)

		await fireEvent.click(moveButton())

		expect(executeRequests()).toHaveLength(0)
		expect(move).not.toHaveBeenCalled()
	})

	it('warns with the IK residual without holding Move back', async () => {
		ik.residual = { translationMm: 42, rotationDeg: 12 }
		renderPanel()
		await stageTarget()

		expect(
			screen.getByText('Likely out of reach · 42 mm, 12°'),
			'the readout changes every drag frame, so a live region would announce once per frame'
		).not.toHaveAttribute('role')
		expect(moveButton()).not.toHaveAttribute('aria-disabled')
	})
})

describe('the move panel', () => {
	it('renders one panel, with no Move or Preview tab and no preview button', () => {
		renderPanel()

		expect(screen.queryByRole('tab', { name: 'Move' })).not.toBeInTheDocument()
		expect(screen.queryByRole('tab', { name: 'Preview' })).not.toBeInTheDocument()
		expect(screen.queryByRole('button', { name: /preview move/i })).not.toBeInTheDocument()
		expect(moveButton()).toBeInTheDocument()
	})

	it('steps the scrubber through a ready plan', async () => {
		renderPanel()
		await stageTarget()
		await answer(THREE_STEP_PLAN)

		const slider = screen.getByRole('slider', { name: 'arm preview step' })
		expect(slider).toHaveValue('0')

		await fireEvent.click(screen.getByRole('button', { name: 'Next arm preview step' }))

		expect(slider).toHaveValue('1')
	})

	it('replans a ready plan when a config revision swaps the frame system', async () => {
		renderPanel()
		await stageTarget()
		await answer(THREE_STEP_PLAN)
		expect(moveButton()).toHaveAccessibleDescription(RUN_LINE)

		testFrames.setParts([])
		await tick()

		expect(planRequests()).toHaveLength(2)
		expect(screen.queryByRole('slider')).not.toBeInTheDocument()
		expect(moveButton()).toHaveAccessibleDescription(PLAN_LINE)
	})

	it('drops the drawn plan and starts a new one when execute fails', async () => {
		renderPanel()
		await stageTarget()
		await answer(THREE_STEP_PLAN)

		await fireEvent.click(moveButton())
		expect(executeRequests()).toHaveLength(1)
		await failNext(new Error('arm stopped mid-trajectory'))

		expect(toast.danger).toHaveBeenCalledWith('arm stopped mid-trajectory')
		expect(screen.queryByRole('slider')).not.toBeInTheDocument()
		expect(planRequests()).toHaveLength(2)
		expect(screen.getByText('Planning a path…')).toBeInTheDocument()
		expect(moveButton()).toHaveAccessibleDescription(PLAN_LINE)
	})

	it('fails planning and the Move fallback with the same parse message on malformed world state', async () => {
		const malformed = '{ "obstacles": '
		let parseMessage = ''
		try {
			WorldState.fromJsonString(malformed)
		} catch (error) {
			parseMessage = (error as Error).message
		}
		expect(parseMessage).not.toBe('')

		renderPanel(malformed)
		await stageTarget()

		expect(planRequests()).toHaveLength(0)
		expect(screen.getByRole('alert')).toHaveTextContent(parseMessage)
		expect(moveButton()).toHaveAccessibleDescription(PLAN_LINE)

		await fireEvent.click(moveButton())
		await vi.advanceTimersByTimeAsync(0)
		await tick()

		expect(move).not.toHaveBeenCalled()
		expect(toast.danger).toHaveBeenCalledWith(parseMessage)
		expect(screen.getByRole('alert')).toHaveTextContent(parseMessage)
	})
})
