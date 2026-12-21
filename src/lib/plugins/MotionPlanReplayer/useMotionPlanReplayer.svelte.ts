import { type Entity, trait } from 'koota'
import { onDestroy } from 'svelte'

import type { Snapshot } from '#lib/buf/draw/v1/snapshot_pb.js'
import type { TrajectoryPlayer } from '#lib/motion/trajectoryPlayer.svelte.js'

import { traits, useWorld } from '#lib/ecs/index.js'
import { useRelationships } from '#lib/hooks/useRelationships.svelte.js'
import { createTrajectoryPlayer } from '#lib/motion/trajectoryPlayer.svelte.js'
import { type SnapshotEntity } from '#lib/snapshot.js'

import { drawSnapshotStep } from './draw-snapshot-step'
import { computeGoalSteps } from './goal-steps'
import { namespacedFrameName, namespaceSnapshot } from './inspect-ik/namespace-snapshot'
import { PATH_STYLE } from './inspect-ik/pose-sets'
import { collectMovingFrames } from './moving-frames'
import { parsePlan, PlanParseError } from './parse-plan'
import { readPlanGoals } from './plan-goals'
import { parsedPlanToSnapshots } from './plan-to-snapshots'
import * as planRelations from './relations'

/** Marks the `Invisible` that `setPlanHidden` added, so showing the plan never reveals what the user hid. */
const HiddenOutsideReplay = trait()

export interface PlanEntry {
	name: string
	content: string
}

// Only primitives here — proto objects (Snapshot[]) live outside $state to avoid Svelte 5 deep proxy
interface PlanState {
	/** Survives the reindexing `removePlan` does to `plans`, which a position does not. */
	id: number
	name: string
	content: string
	status: 'idle' | 'ready' | 'error' | 'no-trajectory'
	error: string | null
	stepCount: number
	/** Set on plans downloaded from Viam data, so the captured list can find them again. */
	binaryDataId?: string
	/** When the plan was added. Absent on plans seeded through the `plans` prop. */
	addedAt?: Date
}

export interface AddPlanOptions {
	/** Recorded on the plan, so the captured list finds it loaded until it is removed. */
	binaryDataId?: string
	/** Select the plan once added. Defaults to true. */
	select?: boolean
}

export interface MotionPlanReplayerContext {
	readonly plans: PlanState[]
	readonly activePlanIndex: number | null
	readonly currentStep: number
	readonly totalSteps: number
	/**
	 * The step where the active plan reaches each of its goals, `undefined` for one that could not be
	 * located. Empty for a plan with fewer than two goals, which has no segments to tell apart.
	 */
	readonly goalSteps: readonly (number | undefined)[]
	/** Playback state, shared with `TrajectoryScrubber`. */
	readonly player: TrajectoryPlayer
	addPlan: (
		name: string,
		content: string,
		precomputedSnapshots?: Snapshot[],
		options?: AddPlanOptions
	) => void
	removePlan: (index: number) => void
	selectPlan: (index: number) => void
	setStep: (step: number) => void
	clearActivePlan: () => void
	/**
	 * Clears the active plan and drops every plan downloaded from Viam data, keeping uploads. For a
	 * machine switch, when the captured plans belong to the machine that was left.
	 */
	resetForMachine: () => void
	/**
	 * Hides or shows the active plan's geometry while keeping the plan and its step, so leaving replay
	 * mode and coming back resumes where it left off. Hiding pauses playback.
	 */
	setPlanHidden: (isHidden: boolean) => void
}

// One replayer per app, so we publish the context to a module-level variable like the Logs
// plugin instead of Svelte context.
let context: MotionPlanReplayerContext | undefined

export const provideMotionPlanReplayer = (initialPlans?: PlanEntry[]) => {
	const world = useWorld()
	const relationships = useRelationships()

	// Keyed by `PlanState.id`, not by position in `plans`.
	const snapshotStore = new Map<number, Snapshot[]>()

	let nextPlanId = 0

	let plans = $state<PlanState[]>(
		(initialPlans ?? []).map((e) => ({
			id: nextPlanId++,
			name: e.name,
			content: e.content,
			status: 'idle' as const,
			error: null,
			stepCount: 0,
		}))
	)
	let activePlanIndex = $state<number | null>(null)
	let entityMap = $state.raw(new Map<string, SnapshotEntity>())
	/** Unnamed, so it stays out of the world tree. It owns the plan's frames through `PartOfPlan`. */
	let planEntity: Entity | undefined
	/** The active plan's name, which prefixes its frame names. */
	let planPrefix = ''
	/** The active plan's frames that move, by their drawn name. Everything else draws in gray. */
	let movingFrames = new Set<string>()
	let isPlanHidden = false
	let goalSteps = $state.raw<readonly (number | undefined)[]>([])

	const totalSteps = $derived(
		activePlanIndex === null ? 0 : (plans[activePlanIndex]?.stepCount ?? 0)
	)

	const player = createTrajectoryPlayer({
		totalSteps: () => totalSteps,
		onStep: (step) => {
			if (activePlanIndex === null) return false
			const active = plans[activePlanIndex]
			const snapshots = active && snapshotStore.get(active.id)
			if (!snapshots || snapshots.length === 0) return false
			return applyStep(snapshots, step)
		},
	})

	const clearActivePlan = () => {
		if (planEntity && world.has(planEntity)) planEntity.destroy()
		planEntity = undefined
		entityMap = new Map()
		movingFrames = new Set()
		goalSteps = []
		player.reset()
		activePlanIndex = null
	}

	/**
	 * Goal steps index the plan's own trajectory, so they only mark the replay when its steps are that
	 * trajectory's, one per waypoint.
	 */
	const computeReplayGoalSteps = (content: string, stepCount: number) => {
		const plan = readPlanGoals(content)
		if (plan.goals.length < 2 || plan.trajectory.length !== stepCount) return []
		return computeGoalSteps(plan)
	}

	const collectDrawnMovingFrames = (snapshots: Snapshot[]): Set<string> =>
		new Set(
			[...collectMovingFrames(snapshots)].map((name) => namespacedFrameName(planPrefix, name))
		)

	/** Reports whether the step was drawn; see `TrajectoryPlayerOptions.onStep`. */
	const applyStep = (snapshots: Snapshot[], step: number): boolean => {
		// The player clamps against `stepCount`, written from this same array, so a miss means the two
		// came apart. Reconciling `undefined` would throw out of whatever input handler got here.
		const snap = snapshots[step]
		if (!snap) return false

		// Plan frames share names with the live machine's. Unprefixed, `resolveOrphans` parents plan
		// links onto live frames, so the plan arm follows the live poses and inherits their visibility.
		const drawn = namespaceSnapshot(snap, planPrefix, 'world')
		entityMap = drawSnapshotStep(world, drawn, entityMap, {
			// Includes sub-entities, which the entity map does not hold.
			members: planEntity ? world.query(planRelations.PartOfPlan(planEntity)) : [],
			movingFrames,
			style: PATH_STYLE,
			// Plans emit transforms only, and a transform spawns exactly one childless entity, so
			// tagging the spawned set tags every entity the plan owns.
			onspawn: (spawned) => {
				relationships.apply(spawned.entity, spawned.relationships)
				const uuid = spawned.entity.get(traits.UUID)
				if (uuid) relationships.flush(uuid)
				if (planEntity) spawned.entity.add(planRelations.PartOfPlan(planEntity))
				spawned.entity.add(traits.MotionPlan)
				if (isPlanHidden) spawned.entity.add(HiddenOutsideReplay, traits.Invisible)
			},
		})
		return true
	}

	/**
	 * For callers that scrub without a scrubber. Clamps, and also pauses: scrubbing by hand while
	 * playback runs would fight it for the next frame.
	 */
	const setStep = (step: number) => player.seek(step)

	const loadPlan = (index: number): void => {
		const planState = plans[index]
		if (!planState) return

		const stored = snapshotStore.get(planState.id)
		if (stored) {
			activePlanIndex = index
			// Rewind without notifying: step 0 is rendered directly below, and letting the player call
			// back into `onStep` here would apply it twice.
			player.reset()
			if (!planEntity) {
				planEntity = world.spawn()
				planPrefix = planState.name
			}
			movingFrames = collectDrawnMovingFrames(stored)
			goalSteps = computeReplayGoalSteps(planState.content, stored.length)
			applyStep(stored, 0)
			return
		}

		try {
			const plan = parsePlan(planState.content)
			const snapshots = parsedPlanToSnapshots(plan)
			if (snapshots.length === 0) {
				plans[index] = { ...planState, status: 'no-trajectory', stepCount: 0 }
				activePlanIndex = index
				return
			}
			snapshotStore.set(planState.id, snapshots)
			plans[index] = { ...planState, status: 'ready', stepCount: snapshots.length, error: null }
			activePlanIndex = index
			player.reset()
			if (!planEntity) {
				planEntity = world.spawn()
				planPrefix = planState.name
			}
			movingFrames = collectDrawnMovingFrames(snapshots)
			goalSteps = computeReplayGoalSteps(planState.content, snapshots.length)
			applyStep(snapshots, 0)
		} catch (error) {
			const msg = error instanceof PlanParseError ? error.message : 'Failed to parse plan.'
			// The error rather than the message: a `PlanParseError` carries what actually failed as
			// `cause`, which the string drops.
			console.warn('[MotionPlanReplayer] loadPlan error:', error)
			plans[index] = { ...planState, status: 'error', error: msg }
		}
	}

	const selectPlan = (index: number): void => {
		if (activePlanIndex !== null && activePlanIndex !== index) clearActivePlan()
		loadPlan(index)
	}

	const addPlan = (
		name: string,
		content: string,
		precomputedSnapshots?: Snapshot[],
		{ binaryDataId, select = true }: AddPlanOptions = {}
	) => {
		const id = nextPlanId++
		const index = plans.length
		if (precomputedSnapshots && precomputedSnapshots.length > 0) {
			snapshotStore.set(id, precomputedSnapshots)
		}
		plans = [
			...plans,
			{
				id,
				name,
				content,
				status: precomputedSnapshots && precomputedSnapshots.length > 0 ? 'ready' : 'idle',
				error: null,
				stepCount: precomputedSnapshots?.length ?? 0,
				binaryDataId,
				addedAt: new Date(),
			},
		]
		if (select) selectPlan(index)
	}

	const setPlanHidden = (isHidden: boolean) => {
		isPlanHidden = isHidden
		if (!isHidden) {
			for (const entity of world.query(HiddenOutsideReplay)) {
				entity.remove(HiddenOutsideReplay, traits.Invisible)
			}
			return
		}

		player.pause()
		// The world can be torn down before the panel unmounts, leaving the root dead.
		if (!planEntity || !world.has(planEntity)) return
		for (const entity of world.query(planRelations.PartOfPlan(planEntity))) {
			if (!entity.has(traits.Invisible)) entity.add(HiddenOutsideReplay, traits.Invisible)
		}
	}

	const removePlan = (index: number) => {
		const removed = plans[index]
		if (!removed) return

		if (activePlanIndex === index) clearActivePlan()
		snapshotStore.delete(removed.id)
		plans = plans.filter((_, i) => i !== index)
		if (activePlanIndex !== null && activePlanIndex > index) {
			activePlanIndex -= 1
		}
	}

	const resetForMachine = () => {
		clearActivePlan()
		for (const plan of plans) {
			if (plan.binaryDataId !== undefined) snapshotStore.delete(plan.id)
		}
		plans = plans.filter((plan) => plan.binaryDataId === undefined)
	}

	context = {
		get plans() {
			return plans
		},
		get activePlanIndex() {
			return activePlanIndex
		},
		get currentStep() {
			return player.currentStep
		},
		get totalSteps() {
			return totalSteps
		},
		get goalSteps() {
			return goalSteps
		},
		get player() {
			return player
		},
		addPlan,
		removePlan,
		selectPlan,
		setStep,
		setPlanHidden,
		clearActivePlan,
		resetForMachine,
	}

	// Only clear if we still own the singleton
	const instance = context
	onDestroy(() => {
		if (context === instance) context = undefined
	})

	return context
}

export const useMotionPlanReplayer = (): MotionPlanReplayerContext => {
	if (context === undefined) {
		throw new Error('useMotionPlanReplayer must be used with a mounted <MotionPlanReplayer>')
	}

	return context
}
