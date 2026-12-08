import type { commonApi } from '@viamrobotics/sdk'

import { createRobotQuery, useRobotClient } from '@viamrobotics/svelte-sdk'
import { type Entity, Not } from 'koota'
import { getContext, setContext, untrack } from 'svelte'
import { MathUtils, Matrix4 } from 'three'

import type { TrajectoryStep } from '#lib/motion/jointPose.js'

import { RefetchRates } from '#lib/components/overlay/refetchRates.js'
import { setIssues, traits, useParentName, useQuery, useTrait } from '#lib/ecs/index.js'
import { useEventBus } from '#lib/hooks/useEventBus.js'
import { originFrameName } from '#lib/kinematicsFrames.js'
import { Pose } from '#lib/math/index.js'

import { componentInputsFromReading } from './livePoses/componentInputsFromReading'
import {
	buildLiveFrameModel,
	type FramePairPosing,
	framePairPosing,
	relativeFrameMatrix,
} from './livePoses/liveFrameModel'
import { isPoseStale } from './poseStaleness/isPoseStale'
import { stalenessLines } from './poseStaleness/stalenessLines'
import { useResourceHealth } from './resources/useResourceHealth.svelte'
import { useComponentInputs } from './useComponentInputs.svelte'
import { useFrames } from './useFrames.svelte'
import { usePoseRefetchOptions } from './usePoseRefetchOptions.svelte'

/** How often the freshness gap is re-measured. */
const FRESHNESS_TICK_MS = 500

const tempPose = new Pose()

type ExplainedPosing = Extract<FramePairPosing, { kind: 'explained' }>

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
 * A frame carrying `ConfigOnlyFrame` is left out: the machine's frame system
 * has no such frame, so polling it only produces an error every tick and a
 * freshness gap that reads as the whole scene having gone stale.
 *
 * Replaces the former per-entity `<Pose>` wrapper component with a single
 * reactor mounted alongside the other `provide*` hooks. Each frame's query is
 * built in its own `$effect.root` and tracked in a stable map, so adding or
 * removing one frame never tears down the other frames' queries.
 */
export const providePoses = (partID: () => string) => {
	const bus = useEventBus()
	const robotClient = useRobotClient(partID)
	const frames = useFrames()
	const health = useResourceHealth()
	const componentInputs = useComponentInputs()
	const refetchOptions = usePoseRefetchOptions(partID)

	const frameEntities = useQuery(traits.FramesAPI, Not(traits.ConfigOnlyFrame))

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

	/**
	 * Builds one frame's pose source plus the reactive name/parent it reads.
	 * Every hook here (`useTrait`, `useParentName`, `createRobotQuery`) allocates
	 * `$state` and registers `$effect`s / Koota subscriptions, so each entry is
	 * created inside its own `$effect.root` (below) — never inside a `$derived`
	 * over the frame list, which would tear down and re-fetch *every* frame's
	 * query whenever a single frame is added or removed.
	 *
	 * Within a stable entry, name / parent / kinematics reactivity flows through
	 * the derived posing and the query's args closure, so a reparent or a
	 * newly-arrived model re-poses without rebuilding anything.
	 */
	const buildEntry = (entity: Entity) => {
		const name = useTrait(() => entity, traits.Name)
		const parentName = useParentName(() => entity)

		/**
		 * The name to ask for this frame's pose by, or `''` once the entity is gone.
		 *
		 * A destroyed entity has no `Name`, and this entry outlives it by a flush,
		 * so the empty case is how the query learns its frame no longer exists.
		 * `entity.isAlive()` would read better here but is not reactive, so it would
		 * never recompute. rdk rejects a nameless pose request outright.
		 */
		const queryName = $derived(toQueryName(name.current) ?? '')
		// Parent too: measured from a parent arm's tip, children would mount at
		// the wrong end of the arm.
		const queryParent = $derived(toQueryName(parentName.current) ?? 'world')

		const posing = $derived(framePairPosing(model, queryName, queryParent))

		/** The explained path, when every component moving it has readable inputs. */
		const computed = $derived(
			posing.kind === 'explained' &&
				[...posing.components].every((component) => isReadable(component))
				? posing
				: undefined
		)

		const query = createRobotQuery(
			robotClient,
			'getPose',
			() => [queryName, queryParent, []] as [string, string, commonApi.Transform[]],
			() => ({
				...options,
				enabled: options.enabled && queryName !== '' && computed === undefined,
			})
		)

		const readings = $derived(
			computed
				? [...computed.components].flatMap((component) => {
						const reading = componentInputs.readings.get(component)
						return reading ? [reading] : []
					})
				: []
		)

		const liveMatrix = $derived.by((): Matrix4 | undefined => {
			if (computed) return computedMatrix(computed)
			const pose = query.data?.pose
			return pose ? tempPose.copy(pose).toMatrix4() : undefined
		})

		return {
			entity,
			name,
			query,
			get computed() {
				return computed
			},
			get liveMatrix() {
				return liveMatrix
			},
			get error() {
				return computed ? (readings.find((reading) => reading.error)?.error ?? null) : query.error
			},
			get isFetching() {
				return computed ? readings.some((reading) => reading.isFetching) : query.isFetching
			},
		}
	}

	type PoseEntry = ReturnType<typeof buildEntry>

	// The entry keeps its getters live, so `dispose` sits beside it. Spreading it would snapshot them.
	const entryByEntity = new Map<Entity, { entry: PoseEntry; dispose: () => void }>()
	let entries = $state.raw<PoseEntry[]>([])

	/**
	 * When a frame last joined the polled set. A frame that arrives long after
	 * polling started has no pose yet through no fault of the machine, so the
	 * freshness window restarts here instead of running from `pollingStartedAt`.
	 */
	let framesJoinedAt = $state(0)

	/**
	 * Reconcile the query map against the live frame set: a newly-added frame
	 * gets a fresh `$effect.root`, a departed one is disposed, and a tick that
	 * doesn't change membership is a no-op. `entries` is only reassigned when
	 * the set actually changes, so stable frames keep their query instances.
	 */
	$effect(() => {
		const present = new Set(frameEntities.current)
		let changed = false
		let joined = false

		for (const entity of frameEntities.current) {
			if (entryByEntity.has(entity)) continue

			let built!: ReturnType<typeof buildEntry>
			const dispose = $effect.root(() => {
				built = buildEntry(entity)
			})
			entryByEntity.set(entity, { entry: built, dispose })
			changed = true
			joined = true
		}

		for (const [entity, { dispose }] of entryByEntity) {
			if (present.has(entity)) continue
			dispose()
			entryByEntity.delete(entity)
			changed = true
		}

		if (joined) {
			framesJoinedAt = Date.now()
		}

		if (changed) {
			entries = [...entryByEntity.values()].map(({ entry }) => entry)
		}
	})

	// Dispose every entry's root when the provider unmounts. Reads nothing
	// reactive, so it runs once and only its teardown fires — the reconcile
	// effect above must not dispose on its per-run cleanup.
	$effect(() => () => {
		for (const { dispose } of entryByEntity.values()) dispose()
		entryByEntity.clear()
	})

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
		if (isLiveRate) {
			bus.publish('diagnostic', {
				message: `Fetching poses every ${interval}ms...`,
				level: 'info',
				target: { folder: 'frames' },
				source,
			})
		}

		for (const entry of entries) {
			const { name } = entry
			untrack(() => {
				$effect(() => {
					const { error } = entry
					if (error) {
						bus.publish('diagnostic', {
							message: `Error fetching pose for ${name.current}: ${error.message}`,
							level: 'error',
							target: { resource: name.current, folder: 'frames' },
							source,
						})
					} else if (entry.isFetching && !isLiveRate) {
						bus.publish('diagnostic', {
							message: `Fetching pose for ${name.current}...`,
							level: 'info',
							target: { resource: name.current, folder: 'frames' },
							source,
						})
					}
				})
			})
		}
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

	/**
	 * Mirror each resolved pose into `LiveMatrix`. One nested effect per frame
	 * so a single pose update only rewrites that frame's matrix — and only its
	 * subtree re-composes in `provideWorldMatrix` — rather than every frame's.
	 * The write signals `entity.changed(LiveMatrix)`, which drives the
	 * microtask-deferred WorldMatrix walk, so a plain `$effect` suffices (same
	 * as the `Matrix` write in `provideGeometries`).
	 */
	$effect(() => {
		for (const entry of entries) {
			const { entity } = entry
			untrack(() => {
				$effect(() => {
					const matrix = entry.liveMatrix
					if (!matrix || !entity.isAlive()) return

					const live = entity.get(traits.LiveMatrix)
					if (live) {
						// Every computed frame re-derives on any component's reading. Only a moved frame is written.
						if (live.equals(matrix)) return
						live.copy(matrix)
						entity.changed(traits.LiveMatrix)
					} else {
						entity.add(traits.LiveMatrix(matrix.clone()))
					}
				})
			})
		}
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
	const usedComponents = $derived(
		new Set(entries.flatMap((entry) => (entry.computed ? [...entry.computed.components] : [])))
	)

	/** When each read that poses a frame last returned: `getPose` fallbacks and input reads. */
	const pollUpdatedAts = $derived([
		...entries.flatMap(({ computed, query }) => (computed ? [] : [query.dataUpdatedAt])),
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
			const currentEntries = entries.filter(
				({ name }) => name.current !== undefined && expected.has(name.current)
			)
			const fallbacks = currentEntries.filter(({ computed }) => computed === undefined)
			const components = new Set(
				currentEntries.flatMap(({ computed }) => (computed ? [...computed.components] : []))
			)
			return Promise.allSettled([
				...fallbacks.map(({ query }) => query.refetch()),
				...[...components].map((component) => componentInputs.readings.get(component)?.refetch()),
			])
		},
	})
}

export const usePoses = () => {
	return getContext<Context>(key)
}
