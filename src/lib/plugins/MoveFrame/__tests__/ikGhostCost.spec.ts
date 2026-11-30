import RAPIER from '@dimforge/rapier3d-compat'
import { createWorld, type World } from 'koota'
import { Matrix4, Vector3 } from 'three'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import type { FrameDescriptor } from '#lib/motion/frameDescriptors.js'

import { resolveOrphans } from '#lib/ecs/hierarchy.js'
import { traits } from '#lib/ecs/index.js'
import { installWorldMatrixListeners, worldMatricesSettled } from '#lib/ecs/worldMatrix.js'
import { buildFrameDescriptors, parseGeometry } from '#lib/motion/frameDescriptors.js'
import { frameMatricesAt } from '#lib/motion/ik/ikChain.js'
import { buildIkChain, type IkChain, solveIk } from '#lib/motion/ik/solveIk.js'

import ur5eModel from '../../../../../tools/rdk-golden/motion/data/ur5e.json'
import { rdkModelPlan } from '../../MotionPlanReplayer/__tests__/__fixtures__/rdk-model-plan'
import { collectMembers } from '../collisions/collisionMembers'
import { createCollisionWorld } from '../collisions/collisionWorld'
import { assignArmBits } from '../collisions/interactionGroups'
import { createIkGhost, type IkGhostSource, updateIkGhost } from '../ikGhost'

const ARM = ur5eModel.name
const HOME_JOINTS_RAD = [0, -1.2, 1.6, -1.9, -1.57, 0]
const FAR_JOINTS_RAD = [1.8, -0.6, 0.9, -0.8, -1.2, 1.5]
const IN_LIMIT_FRAMES = 300
const PAST_EDGE_FRAMES = 150
const PAST_EDGE_EXTRA_REACH_M = 1.5
const WARMUP_SOLVES = 20
const BATCH_SOLVES = 100
const P95 = 0.95
const MEDIAN = 0.5
const TIMER_SAMPLE_COUNT = 100_000
const ENVIRONMENT_HEIGHT_STEPS = 5
const ENVIRONMENT_HEIGHT_MIN_FRACTION = 0.5
const ENVIRONMENT_BOX_COUNT = 50
const ENVIRONMENT_BOX_MM = 100
const ENVIRONMENT_RING_RADIUS_M = 0.6
const ENVIRONMENT_RING_HEIGHT_M = 0.8
const COLLISION_FRAMES = 150
const COLLISION_WARMUP_FRAMES = 10
const COLLISION_PASSES_PER_BATCH = 50
const SLOW_TEST_TIMEOUT_MS = 180_000

const upperVector = (vector: { x: number; y: number; z: number }) => ({
	X: vector.x,
	Y: vector.y,
	Z: vector.z,
})

const withUpperTranslation = (geometry: (typeof ur5eModel.links)[number]['geometry']) => {
	if (!geometry || !('translation' in geometry) || !geometry.translation) return geometry
	return { ...geometry, translation: upperVector(geometry.translation) }
}

const linkGeometryByFrame = new Map(
	ur5eModel.links.map((link) => [
		`${ARM}:${link.id}`,
		parseGeometry(withUpperTranslation(link.geometry), `${ARM}:${link.id}`, {
			translation: upperVector(link.translation),
		}),
	])
)

const withLinkGeometry = (frames: FrameDescriptor[]): FrameDescriptor[] =>
	frames.map((frame) =>
		frame.kind === 'static' && linkGeometryByFrame.get(frame.name)
			? { ...frame, geometry: linkGeometryByFrame.get(frame.name)! }
			: frame
	)

const descriptors: FrameDescriptor[] = withLinkGeometry(
	buildFrameDescriptors(rdkModelPlan(ur5eModel))
)
const chain: IkChain = (() => {
	const built = buildIkChain(descriptors, ARM)
	if (!built) throw new Error(`no chain for ${ARM}`)
	return built
})()

const terminalAt = (joints: readonly number[]): Matrix4 => {
	const closed = chain as Parameters<typeof frameMatricesAt>[0]
	const terminal = frameMatricesAt(closed, joints).get(closed.terminalFrame)
	if (!terminal) throw new Error('no terminal frame')
	return terminal
}

const lerpJoints = (from: readonly number[], to: readonly number[], t: number): number[] =>
	from.map((value, index) => value + (to[index]! - value) * t)

const inLimitGoals = (): Matrix4[] =>
	Array.from({ length: IN_LIMIT_FRAMES }, (_, frame) =>
		terminalAt(lerpJoints(HOME_JOINTS_RAD, FAR_JOINTS_RAD, (frame + 1) / IN_LIMIT_FRAMES))
	)

const pastEdgeGoals = (): Matrix4[] => {
	const far = terminalAt(FAR_JOINTS_RAD)
	const origin = new Vector3().setFromMatrixPosition(far)
	const outward = new Vector3(origin.x, origin.y, 0).normalize()
	return Array.from({ length: PAST_EDGE_FRAMES }, (_, frame) => {
		const reach = (PAST_EDGE_EXTRA_REACH_M * (frame + 1)) / PAST_EDGE_FRAMES
		return far.clone().setPosition(origin.clone().addScaledVector(outward, reach))
	})
}

const percentile = (values: readonly number[], fraction: number): number => {
	const sorted = values.toSorted((a, b) => a - b)
	return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))]!
}

const median = (values: readonly number[]): number => percentile(values, MEDIAN)

const timeMs = (action: () => void): number => {
	const start = performance.now()
	action()
	return performance.now() - start
}

const smallestNonzeroDelta = (): number => {
	let smallest = Infinity
	for (let index = 0; index < TIMER_SAMPLE_COUNT; index += 1) {
		const first = performance.now()
		let second = performance.now()
		while (second === first) second = performance.now()
		smallest = Math.min(smallest, second - first)
	}
	return smallest
}

const batchMeanMs = (goals: readonly Matrix4[]): number => {
	const means: number[] = []
	for (let start = 0; start + BATCH_SOLVES <= goals.length; start += BATCH_SOLVES) {
		const batch = goals.slice(start, start + BATCH_SOLVES)
		means.push(
			timeMs(() => {
				for (const goal of batch) solveIk(chain, goal, HOME_JOINTS_RAD)
			}) / BATCH_SOLVES
		)
	}
	return median(means)
}

const fallbackRate = (goals: readonly Matrix4[]): number =>
	goals.filter((goal) => !solveIk(chain, goal, HOME_JOINTS_RAD).reached).length / goals.length

const logAndAssertMeasurement = (label: string, value: number, unit: string): void => {
	console.log(`[ik-cost] ${label}: ${value.toFixed(4)} ${unit}`)
	expect(Number.isFinite(value), label).toBe(true)
	expect(value, label).toBeGreaterThan(0)
}

const source: IkGhostSource = { descriptors, arm: ARM, currentJoints: HOME_JOINTS_RAD }

describe.runIf(import.meta.env.VITE_MEASURE_IK === '1')('IK ghost cost on the UR5e', () => {
	it(
		'measures the cold solve median and p95 over both drag legs',
		() => {
			const goals = [...inLimitGoals(), ...pastEdgeGoals()]
			for (let index = 0; index < WARMUP_SOLVES; index += 1) {
				solveIk(chain, goals[index % goals.length]!, HOME_JOINTS_RAD)
			}

			const times = goals.map((goal) => timeMs(() => solveIk(chain, goal, HOME_JOINTS_RAD)))

			logAndAssertMeasurement('cold solve median', median(times), 'ms')
			logAndAssertMeasurement('cold solve p95', percentile(times, P95), 'ms')
			logAndAssertMeasurement('timer resolution', smallestNonzeroDelta(), 'ms')
			console.log(`[ik-cost] frames: in-limit ${IN_LIMIT_FRAMES}, past-edge ${PAST_EDGE_FRAMES}`)
			logAndAssertMeasurement(
				'cold solve p95 in-limit leg',
				percentile(times.slice(0, IN_LIMIT_FRAMES), P95),
				'ms'
			)
			logAndAssertMeasurement(
				'cold solve p95 past-edge leg',
				percentile(times.slice(IN_LIMIT_FRAMES), P95),
				'ms'
			)
		},
		SLOW_TEST_TIMEOUT_MS
	)

	it(
		'measures per-solve mean from batches of 100 per leg',
		() => {
			const inLimit = inLimitGoals()
			const pastEdge = pastEdgeGoals()

			logAndAssertMeasurement('batched per-solve mean in-limit leg', batchMeanMs(inLimit), 'ms')
			logAndAssertMeasurement('batched per-solve mean past-edge leg', batchMeanMs(pastEdge), 'ms')
		},
		SLOW_TEST_TIMEOUT_MS
	)

	it(
		'measures the fallback rate per leg',
		() => {
			const inLimitRate = fallbackRate(inLimitGoals())
			const pastEdgeRate = fallbackRate(pastEdgeGoals())

			console.log(`[ik-cost] fallback rate in-limit leg: ${inLimitRate.toFixed(4)} fraction`)
			console.log(`[ik-cost] fallback rate past-edge leg: ${pastEdgeRate.toFixed(4)} fraction`)
			expect(inLimitRate, 'in-limit rate').toBeGreaterThanOrEqual(0)
			expect(pastEdgeRate, 'past-edge rate').toBeGreaterThanOrEqual(0)
		},
		SLOW_TEST_TIMEOUT_MS
	)
})

describe.runIf(import.meta.env.VITE_MEASURE_IK === '1')('IK ghost collision pass cost', () => {
	let world: World
	let stopListening: () => void

	beforeAll(async () => {
		await RAPIER.init()
	})

	beforeEach(() => {
		world = createWorld()
		stopListening = installWorldMatrixListeners(world)
	})

	afterEach(() => {
		stopListening()
		world.destroy()
	})

	const spawnEnvironment = (): void => {
		for (let index = 0; index < ENVIRONMENT_BOX_COUNT; index += 1) {
			const angle = (index / ENVIRONMENT_BOX_COUNT) * Math.PI * 2
			world.spawn(
				traits.Box({ x: ENVIRONMENT_BOX_MM, y: ENVIRONMENT_BOX_MM, z: ENVIRONMENT_BOX_MM }),
				traits.WorldMatrix(
					new Matrix4().makeTranslation(
						Math.cos(angle) * ENVIRONMENT_RING_RADIUS_M,
						Math.sin(angle) * ENVIRONMENT_RING_RADIUS_M,
						ENVIRONMENT_RING_HEIGHT_M *
							(ENVIRONMENT_HEIGHT_MIN_FRACTION +
								(index % ENVIRONMENT_HEIGHT_STEPS) / ENVIRONMENT_HEIGHT_STEPS)
					)
				)
			)
		}
	}

	it(
		'measures collectMembers, sync and detect per drag frame',
		async () => {
			spawnEnvironment()
			const ghost = createIkGhost()
			const collisionWorld = createCollisionWorld(RAPIER, new RAPIER.World({ x: 0, y: 0, z: 0 }))
			const armBits = assignArmBits([ARM])
			const goals = inLimitGoals().slice(0, COLLISION_FRAMES + COLLISION_WARMUP_FRAMES)
			updateIkGhost(world, ghost, source, goals[0]!)
			resolveOrphans(world.query(traits.Name), world.query(traits.Orphan))

			const singlePassTimes: number[] = []
			const batchedPassMeans: number[] = []
			let memberCount = 0
			for (const [frame, goal] of goals.entries()) {
				updateIkGhost(world, ghost, source, goal)
				await worldMatricesSettled(world)
				const pass = (): void => {
					const members = collectMembers(world, armBits)
					memberCount = members.length
					collisionWorld.sync(members)
					collisionWorld.detect()
				}
				const single = timeMs(pass)
				const batched =
					timeMs(() => {
						for (let repeat = 0; repeat < COLLISION_PASSES_PER_BATCH; repeat += 1) pass()
					}) / COLLISION_PASSES_PER_BATCH
				if (frame < COLLISION_WARMUP_FRAMES) continue
				singlePassTimes.push(single)
				batchedPassMeans.push(batched)
			}

			console.log(`[ik-cost] collision single-pass median: ${median(singlePassTimes)} ms`)
			console.log(`[ik-cost] collision single-pass p95: ${percentile(singlePassTimes, P95)} ms`)
			logAndAssertMeasurement(
				'collision pass median (batched mean per frame)',
				median(batchedPassMeans),
				'ms'
			)
			logAndAssertMeasurement(
				'collision pass p95 (batched mean per frame)',
				percentile(batchedPassMeans, P95),
				'ms'
			)
			logAndAssertMeasurement('collision member count', memberCount, 'members')
		},
		SLOW_TEST_TIMEOUT_MS
	)
})
