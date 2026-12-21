import { useThrelte } from '@threlte/core/webgpu'
import { onDestroy, untrack } from 'svelte'

import type { Transform } from '#lib/buf/common/v1/common_pb.js'
import type { Snapshot } from '#lib/buf/draw/v1/snapshot_pb.js'

import { useWorld } from '#lib/ecs/index.js'
import { usePersistedStates } from '#lib/hooks/usePersistedStates.svelte.js'
import { buildFrameDescriptors } from '#lib/motion/frameDescriptors.js'
import {
	createTrajectoryPlayer,
	type TrajectoryPlayer,
} from '#lib/motion/trajectoryPlayer.svelte.js'

import { computeGoalSteps } from '../goal-steps'
import { collectMovingFrames } from '../moving-frames'
import { type ParsedPlan, parsePlan, splitJsonObjects } from '../parse-plan'
import { type PlanGoals, readPlanGoals } from '../plan-goals'
import { parsedPlanToSnapshots } from '../plan-to-snapshots'
import {
	clearCollisionHighlight,
	highlightCollision,
	type HighlightedEntity,
} from './collision-highlight'
import {
	applySnapshot,
	createDrawnSet,
	destroyDrawnSet,
	type DrawnSet,
	drawObstacles,
	drawPoseSet,
	namespaceFrameNames,
	recolorMovingFrames,
} from './draw-pose-set'
import { collectDuplicateSolutions, findLeaderId } from './duplicate-solutions'
import {
	buildGoalChoice,
	buildGoalSegment,
	collectGoalBlockers,
	type GoalChoice,
} from './goal-segments'
import { type IKCandidate, toCandidates } from './ik-candidates'
import { formatOutcomeHeadline, type IKOutcome, type IKOutcomeCounts } from './ik-outcome'
import { type InspectIKResult, type ResolveIKSolutions } from './inspect-ik-client'
import { buildInterpolatedPath, computePathSteps } from './interpolate-configuration'
import {
	collectJointMotions,
	computeJointTravel,
	computeLargestJointMove,
	type JointMotions,
	type JointTravel,
} from './joint-travel'
import {
	resolveGroupMode,
	resolveSortMode,
	type SolutionGroupMode,
	type SolutionSortMode,
} from './list-view'
import { namespaceSnapshot } from './namespace-snapshot'
import { countByOutcome, groupByOutcome, type OutcomeGroup } from './outcome-groups'
import {
	buildPathStops,
	type DrawnSetKind,
	findStopAt,
	PATH_STYLE,
	type PathStop,
	type PathStopKind,
	type PoseStyle,
	PREFIX,
	supportsInterpolation,
} from './pose-sets'
import { findRanCandidateId, isDirectRoute } from './ran-solution'
import { groupBySeed, type SeedGroup } from './seed-groups'
import {
	buildSolutionLine,
	buildToolPositions,
	buildWhatRanPositions,
	findFailureIndex,
	findToolFrame,
	type SolutionLine,
	type ToolFrame,
} from './solution-lines'
import { compareRows, computeLowestCost, type RowMeasures } from './solution-order'
import { worldStateObstacleTransforms } from './world-state-obstacles'

export type IKInspectionStatus = 'idle' | 'loading' | 'ready' | 'error'

/**
 * `parsePlan` drops everything but the frame system, and this mockup deliberately does not widen
 * it — see viam-kb `visualization/local-viz-motion-plan-parsing-improvements.md` §3. The request is
 * a single JSON object, so the two fields the panel needs are one parse away.
 */
const readRequestExtras = (
	content: string
): { startConfiguration: Record<string, number[]>; worldState: unknown } => {
	try {
		const [request] = splitJsonObjects(content)
		const raw = JSON.parse(request) as {
			start_state?: { configuration?: Record<string, number[]> }
			world_state?: unknown
		}
		return {
			startConfiguration: raw.start_state?.configuration ?? {},
			worldState: raw.world_state,
		}
	} catch {
		return { startConfiguration: {}, worldState: undefined }
	}
}

export interface IKInspectionContext {
	/** Whether the replayer panel is currently handed over to IK inspection. */
	readonly isActive: boolean
	readonly status: IKInspectionStatus
	readonly error: string | null
	readonly planName: string | null
	/** The goal stepper's state. `undefined` for a plan with fewer than two goals. */
	readonly goalChoice: GoalChoice | undefined
	readonly candidates: IKCandidate[]
	readonly counts: IKOutcomeCounts
	/** `18 solutions · 6 successful · 9 direct paths blocked · 3 end collisions`. */
	readonly headline: string
	/** Outcome groups, each cause's solutions ordered by joint travel. */
	readonly groups: OutcomeGroup[]
	/** By candidate id. Empty when the request has no start configuration to measure from. */
	readonly jointTravel: ReadonlyMap<string, JointTravel>
	/** Each listed solution's id mapped to every solution it stands for, itself first. */
	readonly duplicateSets: ReadonlyMap<string, IKCandidate[]>
	/** Empty when the request has no start configuration or no goal frame to trace. */
	readonly solutionLines: SolutionLine[]
	/** The end effector's path along the plan that ran. Undefined for a plan that failed. */
	readonly whatRanPositions: Float32Array | undefined
	/** The solution the plan moved to, or `null` when none of them matches where it ended. */
	/** The solution the plan moved to, as the current view lists it. */
	readonly ranCandidateId: string | null
	readonly sortMode: SolutionSortMode
	readonly groupMode: SolutionGroupMode
	/** The rows the current view lists: one per distinct pose by outcome, every solution by seed. */
	readonly listedCandidates: IKCandidate[]
	readonly seedGroups: SeedGroup[]
	/** Each listed row's travel and cost, for ordering and labeling it. */
	readonly rowMeasures: RowMeasures
	/** Whether the plan moved straight to its solution, so its route and that solution's line coincide. */
	readonly isRouteDirect: boolean
	/** Where the end effector is on the selected line at the scrubber's frame, in world meters. */
	readonly scrubberPoint: [x: number, y: number, z: number] | undefined
	readonly hoveredId: string | null
	/** Outcome groups the user collapsed. Their lines leave the scene, except a selected one. */
	readonly collapsedOutcomes: ReadonlySet<IKOutcome>
	readonly selectedCandidate: IKCandidate | undefined
	/** The selected solution's named stops along its direct path, empty when it has no path. */
	readonly pathStops: PathStop[]
	/** The stop the scrubber sits on, if any. */
	readonly activeStop: PathStop | undefined
	/** Walks the interpolated path. `totalSteps` is 0 when the candidate has no interpolatable path. */
	readonly pathPlayer: TrajectoryPlayer
	readonly failureStepIndex: number | null
	/**
	 * Opens inspection on the goal at `goalIndex`, or on the first goal when that one cannot be
	 * inspected.
	 */
	inspect: (planName: string, planContent: string, goalIndex: number) => Promise<void>
	/** Inspects another of the plan's goals. Results are kept per goal until the next `inspect`. */
	selectGoal: (goalIndex: number) => void
	exit: () => void
	/** Selects `id`, or clears the selection when `id` is already the selected solution. */
	toggleSelected: (id: string) => void
	hover: (id: string | null) => void
	setOutcomeOpen: (outcome: IKOutcome, isOpen: boolean) => void
	setSortMode: (mode: SolutionSortMode) => void
	setGroupMode: (mode: SolutionGroupMode) => void
	/** Pauses and moves the scrubber to a stop. */
	seekStop: (kind: PathStopKind) => void
	clear: () => void
}

// One inspection panel per app, so the context is published to a module-level variable like the
// replayer's own hook rather than through Svelte context.
let context: IKInspectionContext | undefined

export const provideIKInspection = (
	resolveIKSolutions: ResolveIKSolutions
): IKInspectionContext => {
	const world = useWorld()
	const { invalidate } = useThrelte()
	const persisted = usePersistedStates()
	const storedSortMode = persisted<unknown>('ik-inspection-sort', 'travel')
	const storedGroupMode = persisted<unknown>('ik-inspection-group', 'outcome')

	// Proto objects and ECS handles live outside $state — a Svelte 5 deep proxy over a Snapshot or
	// a 130-element candidate list is pure overhead, and koota entities must not be proxied.
	let parsedRequest: ParsedPlan | undefined
	let planContent = ''
	let planGoals: PlanGoals | undefined
	let goalSteps: (number | undefined)[] = []
	const goalResults = new Map<number, InspectIKResult>()
	/** Where the inspected goal's segment starts: the plan's start, or where the previous goal was reached. */
	let startConfiguration: Record<string, number[]> = {}
	/** The waypoints the plan took to the inspected goal. Empty for a plan that failed to plan. */
	let segmentTrajectory: Record<string, number[]>[] = []
	let obstacleTransforms: Transform[] = []
	const drawnSets = new Map<DrawnSetKind, DrawnSet>()
	let drawnObstacles: DrawnSet | undefined
	let pathSnapshots: Snapshot[] = []
	/**
	 * The selected candidate's frames that move between its start and end, unprefixed. The direct
	 * path is a straight joint-space line, so these are exactly the frames that move along it.
	 */
	let candidateMovingFrames: Set<string> | undefined
	/** The frames that move along the plan's own trajectory, unprefixed. Colors the start pose. */
	let planMovingFrames: Set<string> | undefined
	/** `candidateMovingFrames` under the path set's prefix. */
	let pathMovingFrames: Set<string> | undefined
	/** The colour last applied to the path arm's moving frames, so a step only recolours on a change. */
	let pathArmRgb: PoseStyle['rgb'] | undefined
	/** The joint values behind each `pathSnapshots` step, for placing the scrubber dot. */
	let pathConfigurations: Record<string, number[]>[] = []
	let tool: ToolFrame | undefined
	/** Which joint columns rotate and which slide, for sizing each path's frames. */
	let jointMotions: JointMotions = new Map()
	/** Playback has already stopped at the failure this run, so the next Play continues past it. */
	let hasPausedAtFailure = false
	/** The colliding pair's geometries while the scrubber sits on the failure frame. */
	let highlighted: HighlightedEntity[] = []

	let isActive = $state(false)
	let status = $state<IKInspectionStatus>('idle')
	let error = $state<string | null>(null)
	let planName = $state<string | null>(null)
	let goalIndex = $state(0)
	/** Per goal, why it cannot be inspected, or `undefined` when it can. */
	let goalBlockers = $state.raw<(string | undefined)[]>([])
	let selectedId = $state<string | null>(null)
	let hoveredId = $state<string | null>(null)
	let collapsedOutcomes = $state.raw<ReadonlySet<IKOutcome>>(new Set())
	let pathStops = $state.raw<PathStop[]>([])
	let pathLength = $state(0)
	let failureStepIndex = $state<number | null>(null)
	let candidates = $state.raw<IKCandidate[]>([])
	let jointTravel = $state.raw<ReadonlyMap<string, JointTravel>>(new Map())
	let duplicateSets = $state.raw<ReadonlyMap<string, IKCandidate[]>>(new Map())
	let solutionLines = $state.raw<SolutionLine[]>([])
	let whatRanPositions = $state.raw<Float32Array | undefined>()
	/** The closest solution to where the plan ended, before merging duplicates. */
	let ranSolutionId = $state<string | null>(null)
	let isRouteDirect = $state(false)
	let scrubberPoint = $state.raw<[number, number, number] | undefined>()

	/** One solution per pose that seeds converged on, the rest folded into its duplicate set. */
	const distinctCandidates = $derived(
		candidates.filter((candidate) => duplicateSets.has(candidate.id))
	)
	const counts = $derived(countByOutcome(distinctCandidates))
	const headline = $derived(
		formatOutcomeHeadline(
			counts,
			candidates.filter((candidate) => candidate.outcome !== 'no-solution').length
		)
	)
	const goalChoice = $derived(
		goalBlockers.length > 1 ? buildGoalChoice(goalBlockers, goalIndex) : undefined
	)
	const sortMode = $derived(resolveSortMode(storedSortMode.current))
	const groupMode = $derived(resolveGroupMode(storedGroupMode.current))
	const ranCandidateId = $derived(
		groupMode === 'outcome' && ranSolutionId !== null
			? (findLeaderId(duplicateSets, ranSolutionId) ?? null)
			: ranSolutionId
	)
	const listedCandidates = $derived(groupMode === 'outcome' ? distinctCandidates : candidates)
	const rowMeasures: RowMeasures = $derived({
		travel: jointTravel,
		cost: new Map(
			listedCandidates.map((candidate) => [
				candidate.id,
				computeLowestCost(
					groupMode === 'outcome' ? (duplicateSets.get(candidate.id) ?? [candidate]) : [candidate]
				),
			])
		),
	})
	const sortedCandidates = $derived(
		listedCandidates.toSorted((a, b) => compareRows(a, b, sortMode, rowMeasures, ranCandidateId))
	)
	const groups = $derived(groupByOutcome(sortedCandidates))
	const seedGroups = $derived(groupBySeed(sortedCandidates))
	const selectedCandidate = $derived(candidates.find((candidate) => candidate.id === selectedId))

	const pathPlayer = createTrajectoryPlayer({
		totalSteps: () => pathLength,
		onStep: (step) => {
			const drawn = drawnSets.get('path')
			const snapshot = pathSnapshots[step]
			if (!drawn || !snapshot) return false

			applySnapshot(world, drawn, snapshot, PATH_STYLE, pathMovingFrames)
			// The highlight restores the colours it replaced, so it lifts before the arm recolours, or
			// leaving a stop would paint the previous stop's colour back over the pair.
			releaseCollisionHighlight()
			recolorPathArm(drawn, step)
			highlightCollisionAt(step)
			updateScrubberPoint(step)
			invalidate()
			pauseAtFailure(step)
		},
	})

	const activeStop = $derived(findStopAt(pathStops, pathPlayer.currentStep))

	/** Colours the arm's moving frames for the stop at `step`, or the path's blue between stops. */
	const recolorPathArm = (drawn: DrawnSet, step: number) => {
		// Read untracked: this runs inside the player's playback effect, which must not follow the stops.
		const rgb = (
			findStopAt(
				untrack(() => pathStops),
				step
			)?.style ?? PATH_STYLE
		).rgb
		if (rgb === pathArmRgb) return
		recolorMovingFrames(world, drawn, pathMovingFrames, rgb)
		pathArmRgb = rgb
	}

	const updateScrubberPoint = (step: number) => {
		const configuration = pathConfigurations[step]
		if (!tool || !configuration) {
			scrubberPoint = undefined
			return
		}
		const [x = 0, y = 0, z = 0] = buildToolPositions(tool, [configuration])
		scrubberPoint = [x, y, z]
	}

	const releaseCollisionHighlight = () => {
		clearCollisionHighlight(highlighted)
		highlighted = []
	}

	/** Recolors the two colliding geometries on the failure frame only. */
	const highlightCollisionAt = (step: number) => {
		const pair = candidates.find((candidate) => candidate.id === selectedId)?.collisionPair
		if (!pair || step !== failureStepIndex) return
		highlighted = highlightCollision(world, pair, PREFIX.path)
	}

	/** Stops playback once on the failure step. A step before it arms the stop again. */
	const pauseAtFailure = (step: number) => {
		if (failureStepIndex === null) return
		if (step < failureStepIndex) {
			hasPausedAtFailure = false
			return
		}
		if (step !== failureStepIndex || !pathPlayer.isPlaying || hasPausedAtFailure) return
		hasPausedAtFailure = true
		pathPlayer.pause()
	}

	const clearPath = () => {
		clearCollisionHighlight(highlighted)
		highlighted = []
		const drawn = drawnSets.get('path')
		if (drawn) destroyDrawnSet(drawn)
		drawnSets.delete('path')
		pathSnapshots = []
		pathLength = 0
		pathPlayer.reset()
		failureStepIndex = null
		pathConfigurations = []
		pathMovingFrames = undefined
		pathArmRgb = undefined
		pathStops = []
		scrubberPoint = undefined
		hasPausedAtFailure = false
	}

	const clearPoseSets = () => {
		clearPath()
		candidateMovingFrames = undefined
		for (const drawn of drawnSets.values()) destroyDrawnSet(drawn)
		drawnSets.clear()
	}

	/** Builds the scrubbable straight-line path for a candidate, starting at its first frame. */
	const rebuildPath = (candidate: IKCandidate | undefined) => {
		clearPath()

		const end = candidate?.solution.configuration
		if (
			!candidate ||
			!end ||
			!parsedRequest ||
			!supportsInterpolation(candidate, startConfiguration)
		)
			return

		const path = buildInterpolatedPath(
			startConfiguration,
			end,
			computePathSteps(computeLargestJointMove(startConfiguration, end, jointMotions)),
			candidate.solution.lastGoodInputs
		)

		pathConfigurations = path.map((step) => step.configuration)
		pathSnapshots = parsedPlanToSnapshots({
			...parsedRequest,
			trajectory: pathConfigurations,
		}).map((snapshot) => namespaceSnapshot(snapshot, PREFIX.path))

		pathLength = pathSnapshots.length
		pathMovingFrames = namespaceFrameNames(PREFIX.path, candidateMovingFrames)
		failureStepIndex = findFailureIndex(
			candidate,
			path.findIndex((step) => step.isLastGood),
			path.length - 1
		)
		pathStops = buildPathStops(candidate, failureStepIndex, pathLength - 1)

		const drawn = createDrawnSet(world, PREFIX.path)
		drawnSets.set('path', drawn)
		pathPlayer.seek(0)
	}

	const teardownScene = () => {
		clearPoseSets()
		if (drawnObstacles) destroyDrawnSet(drawnObstacles)
		drawnObstacles = undefined
		invalidate()
	}

	const ensureObstacles = () => {
		if (drawnObstacles || obstacleTransforms.length === 0) return
		drawnObstacles = drawObstacles(world, obstacleTransforms)
	}

	const collectCandidateMovingFrames = (candidate: IKCandidate): Set<string> | undefined => {
		const end = candidate.solution.configuration
		if (!parsedRequest || !end || Object.keys(startConfiguration).length === 0) return undefined
		return collectMovingFrames(
			parsedPlanToSnapshots({ ...parsedRequest, trajectory: [startConfiguration, end] })
		)
	}

	/** With nothing selected, the arm waits at the plan's start pose, where every solution line begins. */
	const drawStartPose = () => {
		if (!parsedRequest || Object.keys(startConfiguration).length === 0) return

		const [snapshot] = parsedPlanToSnapshots({ ...parsedRequest, trajectory: [startConfiguration] })
		if (!snapshot) return

		const poseSet = { prefix: PREFIX.start, configuration: startConfiguration, style: PATH_STYLE }
		drawnSets.set('start', drawPoseSet(world, poseSet, snapshot, planMovingFrames))
	}

	/** Draws the selected solution's arm on its direct path, or the arm at the start without one. */
	const drawSelection = () => {
		clearPoseSets()

		const candidate = candidates.find((entry) => entry.id === selectedId)
		if (!candidate || !parsedRequest || !supportsInterpolation(candidate, startConfiguration)) {
			drawStartPose()
			invalidate()
			return
		}

		candidateMovingFrames = collectCandidateMovingFrames(candidate)
		rebuildPath(candidate)
		invalidate()
	}

	/**
	 * Selects the solution that ran, or the top row when none matched, so the scene shows a solution as
	 * soon as inspection loads. Attempts that couldn't reach the target have no row, so their group is
	 * skipped.
	 */
	const selectInitialSolution = () => {
		if (ranCandidateId !== null) {
			selectedId = ranCandidateId
			drawSelection()
			return
		}

		for (const group of groups) {
			if (group.outcome === 'no-solution') continue
			const [first] = group.causes[0]?.candidates ?? []
			if (!first) continue
			selectedId = first.id
			drawSelection()
			return
		}
	}

	/** Lines, travel and the plan's own path: everything measured from the segment's start. */
	const buildMeasurements = () => {
		if (!parsedRequest) return

		const descriptors = buildFrameDescriptors(parsedRequest)
		const motions = collectJointMotions(descriptors)
		jointMotions = motions
		const hasStart = Object.keys(startConfiguration).length > 0
		tool = findToolFrame(parsedRequest.goals[goalIndex], descriptors)
		duplicateSets = collectDuplicateSolutions(candidates)

		const travel = new Map<string, JointTravel>()
		const lines: SolutionLine[] = []
		for (const candidate of candidates) {
			const end = candidate.solution.configuration
			if (!hasStart || !end) continue

			travel.set(candidate.id, computeJointTravel(startConfiguration, end, motions))
			const line = tool && buildSolutionLine(candidate, startConfiguration, tool)
			if (line) lines.push(line)
		}

		jointTravel = travel
		solutionLines = lines
		const trajectory = segmentTrajectory
		whatRanPositions = tool ? buildWhatRanPositions(trajectory, tool) : undefined
		planMovingFrames =
			trajectory.length > 0
				? collectMovingFrames(parsedPlanToSnapshots({ ...parsedRequest, trajectory }))
				: undefined
		const ranId = findRanCandidateId(candidates, trajectory)
		ranSolutionId = ranId
		isRouteDirect = isDirectRoute(trajectory)
	}

	/** Drops everything drawn and measured for the inspected goal, keeping the plan and its goals. */
	const clearGoal = () => {
		teardownScene()
		parsedRequest = undefined
		startConfiguration = {}
		segmentTrajectory = []
		obstacleTransforms = []
		candidates = []
		jointTravel = new Map()
		duplicateSets = new Map()
		solutionLines = []
		whatRanPositions = undefined
		planMovingFrames = undefined
		ranSolutionId = null
		isRouteDirect = false
		tool = undefined
		jointMotions = new Map()
		selectedId = null
		hoveredId = null
		collapsedOutcomes = new Set()
		error = null
		status = 'idle'
	}

	const clear = () => {
		clearGoal()
		planContent = ''
		planGoals = undefined
		goalSteps = []
		goalResults.clear()
		goalBlockers = []
		goalIndex = 0
	}

	const exit = () => {
		clear()
		planName = null
		isActive = false
	}

	const inspect = async (name: string, content: string, initialGoalIndex: number) => {
		clear()
		planName = name
		isActive = true
		planContent = content
		planGoals = readPlanGoals(content)
		goalSteps = computeGoalSteps(planGoals)
		goalBlockers = collectGoalBlockers(planGoals, goalSteps)

		await loadGoal(goalBlockers[initialGoalIndex] === undefined ? initialGoalIndex : 0)
	}

	const loadGoal = async (index: number) => {
		clearGoal()
		goalIndex = index
		status = 'loading'

		// Exiting, inspecting another plan, or switching goals mid-request makes this result stale.
		const name = planName
		const isStale = () => !isActive || planName !== name || goalIndex !== index

		try {
			const planStart = readRequestExtras(planContent).startConfiguration
			const segment = planGoals
				? buildGoalSegment(planGoals, goalSteps, index, planStart)
				: { startConfiguration: planStart, trajectory: [] }
			const result =
				goalResults.get(index) ??
				(await resolveIKSolutions(planContent, {
					goalIndex: index,
					startConfiguration: segment.startConfiguration,
				}))
			if (isStale()) return
			goalResults.set(index, result)

			parsedRequest = parsePlan(result.requestContent)
			const extras = readRequestExtras(result.requestContent)
			startConfiguration = segment.startConfiguration
			segmentTrajectory = segment.trajectory
			obstacleTransforms = worldStateObstacleTransforms(extras.worldState, parsedRequest.parents)
			candidates = toCandidates(result.seedGroups)
			buildMeasurements()

			ensureObstacles()
			status = 'ready'
			selectInitialSolution()
			if (selectedId === null) drawSelection()
			invalidate()
		} catch (error_) {
			if (isStale()) return
			console.warn('[InspectIK] inspection failed:', error_)
			error = error_ instanceof Error ? error_.message : 'IK inspection failed.'
			status = 'error'
		}
	}

	context = {
		get isActive() {
			return isActive
		},
		get status() {
			return status
		},
		get error() {
			return error
		},
		get planName() {
			return planName
		},
		get goalChoice() {
			return goalChoice
		},
		get candidates() {
			return candidates
		},
		get counts() {
			return counts
		},
		get headline() {
			return headline
		},
		get groups() {
			return groups
		},
		get jointTravel() {
			return jointTravel
		},
		get duplicateSets() {
			return duplicateSets
		},
		get solutionLines() {
			return solutionLines
		},
		get whatRanPositions() {
			return whatRanPositions
		},
		get ranCandidateId() {
			return ranCandidateId
		},
		get sortMode() {
			return sortMode
		},
		get groupMode() {
			return groupMode
		},
		get listedCandidates() {
			return listedCandidates
		},
		get seedGroups() {
			return seedGroups
		},
		get rowMeasures() {
			return rowMeasures
		},
		get isRouteDirect() {
			return isRouteDirect
		},
		get scrubberPoint() {
			return scrubberPoint
		},
		get hoveredId() {
			return hoveredId
		},
		get collapsedOutcomes() {
			return collapsedOutcomes
		},
		get selectedCandidate() {
			return selectedCandidate
		},
		get pathStops() {
			return pathStops
		},
		get activeStop() {
			return activeStop
		},
		pathPlayer,
		get failureStepIndex() {
			return failureStepIndex
		},
		inspect,
		selectGoal: (index) => {
			if (index === goalIndex || goalBlockers[index] !== undefined) return
			void loadGoal(index)
		},
		exit,
		toggleSelected: (id) => {
			selectedId = selectedId === id ? null : id
			drawSelection()
		},
		setSortMode: (mode) => {
			storedSortMode.current = mode
		},
		setGroupMode: (mode) => {
			storedGroupMode.current = mode
			// Merging hides every duplicate but its leader, so a selected duplicate moves to the row that lists it.
			const leaderId = selectedId === null ? undefined : findLeaderId(duplicateSets, selectedId)
			if (mode !== 'outcome' || leaderId === undefined || leaderId === selectedId) {
				return
			}

			selectedId = leaderId
			drawSelection()
		},
		setOutcomeOpen: (outcome, isOpen) => {
			const next = new Set(collapsedOutcomes)
			if (isOpen) next.delete(outcome)
			else next.add(outcome)
			collapsedOutcomes = next
			invalidate()
		},
		hover: (id) => {
			hoveredId = id
			invalidate()
		},
		seekStop: (kind) => {
			const stop = pathStops.find((candidateStop) => candidateStop.kind === kind)
			if (!stop) return
			pathPlayer.pause()
			pathPlayer.seek(stop.step)
		},
		clear,
	}

	// Only clear if we still own the singleton
	const instance = context
	onDestroy(() => {
		clear()
		if (context === instance) context = undefined
	})

	return context
}

export const useIKInspection = (): IKInspectionContext => {
	if (context === undefined) {
		throw new Error('useIKInspection must be used with a mounted <MotionPlanReplayer>')
	}

	return context
}
