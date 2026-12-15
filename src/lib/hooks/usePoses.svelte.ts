import { useRobotClient } from '@viamrobotics/svelte-sdk'
import { type Entity } from 'koota'
import { getContext, setContext, untrack } from 'svelte'
import { SvelteMap } from 'svelte/reactivity'
import { MathUtils, Matrix4 } from 'three'

import type { TrajectoryStep } from '#lib/motion/jointPose.js'

import { RefetchRates } from '#lib/components/overlay/refetchRates.js'
import { setIssues } from '#lib/ecs/index.js'
import { useEventBus } from '#lib/hooks/useEventBus.js'
import { originFrameName } from '#lib/kinematicsFrames.js'

import { componentInputsFromReading } from './livePoses/componentInputsFromReading'
import {
	buildLiveFrameModel,
	type ExplainedPosing,
	framePairPosing,
	relativeFrameMatrix,
} from './livePoses/liveFrameModel'
import { isPoseStale } from './poseStaleness/isPoseStale'
import { stalenessLines } from './poseStaleness/stalenessLines'
import { useResourceHealth } from './resources/useResourceHealth.svelte'
import { useComponentInputs } from './useComponentInputs.svelte'
import { type FramePoseRecord, provideFramePosing } from './useFramePosing'
import { useFrames } from './useFrames.svelte'
import { usePoseRefetchOptions } from './usePoseRefetchOptions.svelte'

/** How often the freshness gap is re-measured. */
const FRESHNESS_TICK_MS = 500

const key = Symbol('use-poses-context')

export interface Context {
	/**
	 * True while the scene is drawing poses older than the poll rate can
	 * explain. A frozen frame is indistinguishable from a stationary one, so
	 * nothing else gives the staleness away.
	 */
	readonly isStale: boolean

	/** Refetches the pose of every frame the current part config expects. */
	refetch: () => Promise<PromiseSettledResult<unknown>[]>
}

/**
 * Mirrors each live-machine frame's pose into its `LiveMatrix` trait, so
 * `Frame.svelte` can compose the rendered transform via
 * `composeLocalMatrix(live, baseline, edited)`.
 *
 * A frame the frame system explains is posed in the client: from the config
 * alone when no joint sits between it and its parent, which never polls, or
 * from the arm and gantry input reads of `provideComponentInputs`. Every other
 * frame polls `getPose`: one under a component whose inputs can't be read,
 * whose readings don't fit its kinematics, or whose part the descriptors
 * could not model.
 *
 * Each frame is posed by its own `<FramePose>`, rendered by `<FramePoses>`, which reads the
 * machine-wide inputs here through `useFramePosing` and reports back what the poll-wide
 * staleness and refetch need. Nothing here reads a frame's own state, only those reports.
 */
export const providePoses = (partID: () => string) => {
	const bus = useEventBus()
	const robotClient = useRobotClient(partID)
	const frames = useFrames()
	const health = useResourceHealth()
	const componentInputs = useComponentInputs()
	const refetchOptions = usePoseRefetchOptions(partID)

	const isConnected = $derived(refetchOptions.isConnected)
	const interval = $derived(refetchOptions.interval)
	const options = $derived(refetchOptions.options)

	const model = $derived(buildLiveFrameModel(frames.parts))

	/** Each readable component's inputs, and the components whose readings don't fit their kinematics. */
	const liveInputs = $derived.by(() => {
		const inputs: TrajectoryStep = {}
		const misfits: string[] = []
		for (const [name, reading] of componentInputs.readings) {
			if (!reading.values) continue
			const converted = componentInputsFromReading(
				model.descriptors,
				name,
				reading.kind,
				reading.values
			)
			if (converted) inputs[name] = converted
			else misfits.push(name)
		}
		return { inputs, misfits }
	})

	const isReadable = (component: string): boolean =>
		componentInputs.readings.has(component) && !liveInputs.misfits.includes(component)

	/** The frame's pose from the explained path, or `undefined` until every input on it has a reading. */
	const computedMatrix = (posing: ExplainedPosing): Matrix4 | undefined => {
		const inputs: TrajectoryStep = {}
		for (const component of posing.components) {
			const values = liveInputs.inputs[component]
			if (!values) return undefined
			inputs[component] = values
		}
		return relativeFrameMatrix(posing, inputs)
	}

	/** The scene draws one node per component, at its mount, so the query redirects there. */
	const toQueryName = (frameName: string | undefined): string | undefined =>
		frameName !== undefined && frames.kinematicsComponents.has(frameName)
			? originFrameName(frameName)
			: frameName

	const records = new SvelteMap<Entity, FramePoseRecord>()

	/**
	 * When a frame last joined the polled set. A frame that arrives long after
	 * polling started has no pose yet through no fault of the machine, so the
	 * freshness window restarts here instead of running from `pollingStartedAt`.
	 */
	let framesJoinedAt = $state(0)

	// Only the per-frame "Fetching..." notices collapse to one summary at a live
	// rate. Errors are always reported per frame: they are what marks the frame's
	// row in the world tree, and repeats collapse into a single counted line.
	const isLiveRate = $derived(interval === RefetchRates.FPS_30 || interval === RefetchRates.FPS_60)

	const source = MathUtils.generateUUID()

	// What was reported about one machine no longer holds once the part changes.
	$effect(() => {
		void partID()
		return () => bus.publish('diagnostic-cleared', { source })
	})

	$effect(() => {
		if (!isLiveRate) return
		bus.publish('diagnostic', {
			message: `Fetching poses every ${interval}ms...`,
			level: 'info',
			target: { folder: 'frames' },
			source,
		})
	})

	// Joined so the effect re-runs only when the set changes, not on every reading.
	const misfitKey = $derived(liveInputs.misfits.toSorted().join('\n'))

	$effect(() => {
		if (misfitKey === '') return
		for (const component of misfitKey.split('\n')) {
			bus.publish('diagnostic', {
				message: `Readings from ${component} don't fit its kinematics, so the frames it moves are posed with getPose`,
				level: 'warn',
				target: { resource: component, folder: 'frames' },
				source,
			})
		}
	})

	provideFramePosing({
		robotClient,
		get queryOptions() {
			return options
		},
		get isLiveRate() {
			return isLiveRate
		},
		diagnosticSource: source,
		resolveQueryName: toQueryName,
		resolvePosing: (queryName, queryParent) => framePairPosing(model, queryName, queryParent),
		isReadable,
		computeMatrix: computedMatrix,
		findReading: (component) => componentInputs.readings.get(component),
		// Untracked: a frame reports from its own effect, which must not come to depend on the registry.
		report: (entity, record) => {
			untrack(() => {
				if (!records.has(entity)) framesJoinedAt = Date.now()
				records.set(entity, record)
			})
		},
		forget: (entity) => {
			untrack(() => records.delete(entity))
		},
	})

	const expectedFrameNames = () => frames.current.map(({ referenceFrame }) => referenceFrame)

	let now = $state(0)
	let pollingStartedAt = $state(0)

	// A stalled scene emits no reactive updates of its own, so the gap has to be
	// re-measured against a clock. Restarts on the part it is measuring, so one
	// machine's gap is never carried into the next.
	$effect(() => {
		partID()

		if (!options.enabled) return

		pollingStartedAt = now = Date.now()

		const id = setInterval(() => {
			now = Date.now()
		}, FRESHNESS_TICK_MS)

		return () => clearInterval(id)
	})

	/** The components moving any computed frame. A static frame depends on none and never polls. */
	const usedComponents = $derived.by(() => {
		const used = new Set<string>()
		for (const { computedComponents } of records.values()) {
			for (const component of computedComponents ?? []) used.add(component)
		}
		return used
	})

	/** When each read that poses a frame last returned: `getPose` fallbacks and input reads. */
	const pollUpdatedAts = $derived([
		...[...records.values()]
			.map(({ pollUpdatedAt }) => pollUpdatedAt)
			.filter((updatedAt) => updatedAt !== undefined),
		...[...usedComponents].map(
			(component) => componentInputs.readings.get(component)?.dataUpdatedAt ?? 0
		),
	])

	const lastPoseAt = $derived(Math.max(0, ...pollUpdatedAts))

	// A paused scene is deliberately showing a snapshot, not a broken one, and a
	// scene with no polled pose, such as one of static frames, has no pose old enough to warn about. A
	// dropped connection disables the queries but leaves their last poses drawn,
	// so any pose already received is stale until the machine is back.
	const isStale = $derived(
		partID() !== '' &&
			interval !== RefetchRates.OFF &&
			pollUpdatedAts.length > 0 &&
			(isConnected
				? isPoseStale({ now, lastPoseAt, pollingStartedAt, framesJoinedAt, interval })
				: lastPoseAt > 0)
	)

	// Staleness belongs to the poll that fills the Frames folder, not to any one frame.
	$effect(() => {
		const folder = frames.folder
		setIssues(folder, 'staleness', isStale ? stalenessLines(health.unhealthy) : [])
		return () => setIssues(folder, 'staleness', [])
	})

	setContext<Context>(key, {
		get isStale() {
			return isStale
		},
		refetch: () => {
			const expected = new Set(expectedFrameNames())
			const current = [...records.values()].filter(
				({ name }) => name !== undefined && expected.has(name)
			)
			const fallbacks = current.filter(({ computedComponents }) => computedComponents === undefined)
			const components = new Set(
				current.flatMap(({ computedComponents }) => [...(computedComponents ?? [])])
			)
			return Promise.allSettled([
				...fallbacks.map(({ refetch }) => refetch()),
				...[...components].map((component) => componentInputs.readings.get(component)?.refetch()),
			])
		},
	})
}

export const usePoses = () => {
	return getContext<Context>(key)
}
