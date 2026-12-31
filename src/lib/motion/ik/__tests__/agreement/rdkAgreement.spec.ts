import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import type { FrameDescriptor, JointFrameDescriptor } from '#lib/motion/frameDescriptors.js'

import { buildFrameDescriptors } from '#lib/motion/frameDescriptors.js'

import type { RdkIkCase, RdkIkFixture, RdkIkModelFile } from './rdkIkFixture'

import gripperModel from '../../../../plugins/MotionPlanReplayer/__tests__/__fixtures__/rdk-mimic-gripper-model.json'
import serialModel from '../../../../plugins/MotionPlanReplayer/__tests__/__fixtures__/rdk-mimic-serial-model.json'
import {
	type RdkModel,
	rdkModelPlan,
} from '../../../../plugins/MotionPlanReplayer/__tests__/__fixtures__/rdk-model-plan'
import ur5eModel from '../../../../plugins/MotionPlanReplayer/__tests__/__fixtures__/rdk-ur5e-model.json'
import xarm6Model from '../../../../plugins/MotionPlanReplayer/__tests__/__fixtures__/rdk-xarm6-model.json'
import { type ClosedChainIk, frameMatricesAt } from '../../ikChain'
import { IK_ROTATION_TOLERANCE_DEG, IK_TRANSLATION_TOLERANCE_MM } from '../../ikTolerances'
import { buildIkChain, type IkResult, solveIk } from '../../solveIk'
import fixtureJson from './__fixtures__/rdk-ik-cases.json'
import {
	RDK_IK_KNOWN_DIFFERENCES,
	type RdkIkDifferenceCategory,
	type RdkIkKnownDifference,
} from './rdkIkKnownDifferences'

/** Radians. Under 1 mrad (0.06 deg) every agreeing joint is the same solution to RDK's own convergence, and above 0.02 two solutions blur. */
const REVOLUTE_JOINT_TOLERANCE_RAD = 1e-3
/** Millimeters. A tenth of the 1 mm translation tolerance, so a prismatic joint agrees well inside what counts as reaching. */
const PRISMATIC_JOINT_TOLERANCE_MM = 0.1
const RECORDED_DISTANCE_RELATIVE_TOLERANCE = 0.01
const DISTANCE_SIGNIFICANT_DIGITS = 4
const MM_PER_M = 1000
const UNIT_SCALE = new Vector3(1, 1, 1)
const NAMED_CASE_ID = 'test_mimic_serial/fk-random/12/zero'
const NAMED_CASE_GOAL_JOINTS_RAD = [-0.4, -2.6]

const fixture: RdkIkFixture = fixtureJson as RdkIkFixture

const MODELS: Record<RdkIkModelFile, RdkModel> = {
	'rdk-mimic-serial-model.json': serialModel,
	'rdk-mimic-gripper-model.json': gripperModel,
	'rdk-xarm6-model.json': xarm6Model,
	'rdk-ur5e-model.json': ur5eModel,
}

interface ModelFixture {
	chain: ClosedChainIk
	jointMotions: JointFrameDescriptor['motion'][]
}

const modelFixtureOf = (modelFile: RdkIkModelFile, componentName: string): ModelFixture => {
	const descriptors: FrameDescriptor[] = buildFrameDescriptors(rdkModelPlan(MODELS[modelFile]))
	const chain = buildIkChain(descriptors, componentName)
	if (!chain) throw new Error(`no chain for ${componentName}`)

	const jointMotions: JointFrameDescriptor['motion'][] = []
	for (const descriptor of descriptors) {
		if (
			descriptor.kind !== 'joint' ||
			descriptor.componentName !== componentName ||
			descriptor.mimic
		)
			continue
		jointMotions[descriptor.jointIndex] = descriptor.motion
	}
	return { chain: chain as ClosedChainIk, jointMotions }
}

const modelFixtures = new Map<RdkIkModelFile, ModelFixture>()
const modelFixtureFor = (testCase: RdkIkCase): ModelFixture => {
	const cached = modelFixtures.get(testCase.model)
	if (cached) return cached
	const built = modelFixtureOf(testCase.model, testCase.componentName)
	modelFixtures.set(testCase.model, built)
	return built
}

const goalOf = ({ goal }: RdkIkCase): Matrix4 =>
	new Matrix4().compose(
		new Vector3(goal.positionMm.x, goal.positionMm.y, goal.positionMm.z).divideScalar(MM_PER_M),
		new Quaternion(goal.quaternion.x, goal.quaternion.y, goal.quaternion.z, goal.quaternion.w),
		UNIT_SCALE
	)

const terminalMatrixAt = (chain: ClosedChainIk, joints: readonly number[]): Matrix4 => {
	const terminal = frameMatricesAt(chain, joints).get(chain.terminalFrame)
	if (!terminal) throw new Error(`no terminal frame ${chain.terminalFrame}`)
	return terminal
}

const residualOf = (
	chain: ClosedChainIk,
	joints: readonly number[],
	goal: Matrix4
): { translationMm: number; rotationDeg: number } => {
	const achieved = terminalMatrixAt(chain, joints)
	const translationMm =
		new Vector3()
			.setFromMatrixPosition(achieved)
			.distanceTo(new Vector3().setFromMatrixPosition(goal)) * MM_PER_M
	const rotationDeg = MathUtils.radToDeg(
		new Quaternion()
			.setFromRotationMatrix(achieved)
			.angleTo(new Quaternion().setFromRotationMatrix(goal))
	)
	return { translationMm, rotationDeg }
}

const roundToSignificantDigits = (value: number): number =>
	Number(value.toPrecision(DISTANCE_SIGNIFICANT_DIGITS))

interface Measurement {
	testCase: RdkIkCase
	ours: IkResult
	distance: number | null
	isWithinJointTolerance: boolean
	category: RdkIkDifferenceCategory | null
}

interface JointGap {
	maxGap: number
	isWithinJointTolerance: boolean
}

const jointGapOf = (
	oursJoints: readonly number[],
	rdkJoints: readonly number[],
	jointMotions: readonly JointFrameDescriptor['motion'][]
): JointGap => {
	let maxGap = 0
	let isWithinJointTolerance = true
	for (const [index, joint] of oursJoints.entries()) {
		const gap = Math.abs(joint - rdkJoints[index]!)
		maxGap = Math.max(maxGap, gap)
		const tolerance =
			jointMotions[index] === 'translational'
				? PRISMATIC_JOINT_TOLERANCE_MM
				: REVOLUTE_JOINT_TOLERANCE_RAD
		if (gap > tolerance) isWithinJointTolerance = false
	}
	return { maxGap, isWithinJointTolerance }
}

const categoryOf = (
	ours: IkResult,
	isWithinJointTolerance: boolean
): RdkIkDifferenceCategory | null => {
	if (!ours.reached) return 'ours-missed'
	if (!isWithinJointTolerance) return 'other-solution'
	return null
}

const measure = (testCase: RdkIkCase): Measurement => {
	const { chain, jointMotions } = modelFixtureFor(testCase)
	const ours = solveIk(chain, goalOf(testCase), testCase.seed)
	if (testCase.rdk.status === 'failed') {
		return {
			testCase,
			ours,
			distance: null,
			isWithinJointTolerance: false,
			category: 'rdk-failed',
		}
	}

	const { maxGap, isWithinJointTolerance } = jointGapOf(
		ours.joints,
		testCase.rdk.joints,
		jointMotions
	)
	return {
		testCase,
		ours,
		distance: maxGap,
		isWithinJointTolerance,
		category: categoryOf(ours, isWithinJointTolerance),
	}
}

const measurements: Measurement[] = fixture.cases.map((testCase) => measure(testCase))

const knownById = new Map<string, RdkIkKnownDifference>(
	RDK_IK_KNOWN_DIFFERENCES.map((entry) => [entry.id, entry])
)

interface MeasuredEntry extends Omit<RdkIkKnownDifference, 'category'> {
	category: RdkIkDifferenceCategory | null
}

const entryOf = ({ testCase, distance, ours, category }: Measurement): MeasuredEntry => ({
	id: testCase.id,
	category,
	distance: distance === null ? null : roundToSignificantDigits(distance),
	reached: ours.reached,
})

const isDistanceRecorded = (recorded: number | null, measured: number | null): boolean => {
	if (recorded === null || measured === null) return recorded === measured
	return Math.abs(measured - recorded) <= RECORDED_DISTANCE_RELATIVE_TOLERANCE * recorded
}

describe('solveIk agrees with one deterministic RDK SolveOnce per case, not with plan', () => {
	it('puts the terminal frame at the goal when our FK runs on RDK joints, for every solved case', () => {
		const slips = fixture.cases.flatMap((testCase) => {
			if (testCase.rdk.status !== 'solved') return []
			const { chain } = modelFixtureFor(testCase)
			const residual = residualOf(chain, testCase.rdk.joints, goalOf(testCase))
			const isAtGoal =
				residual.translationMm <= IK_TRANSLATION_TOLERANCE_MM &&
				residual.rotationDeg <= IK_ROTATION_TOLERANCE_DEG
			return isAtGoal ? [] : { id: testCase.id, ...residual }
		})

		expect(slips).toEqual([])
	})

	it('agrees with RDK on every case missing from the known differences', () => {
		const unlisted = measurements
			.filter(({ category, testCase }) => category !== null && !knownById.has(testCase.id))
			.map((measurement) => entryOf(measurement))

		expect(unlisted, JSON.stringify(unlisted, null, 1)).toEqual([])
	})

	it('measures every listed case in its listed category within 1% of its recorded distance', () => {
		const drifted = measurements.flatMap((measurement) => {
			const recorded = knownById.get(measurement.testCase.id)
			if (!recorded) return []
			const entry = entryOf(measurement)
			const isStale =
				measurement.category !== recorded.category ||
				entry.reached !== recorded.reached ||
				!isDistanceRecorded(recorded.distance, measurement.distance)
			return isStale ? { recorded, measured: entry } : []
		})

		expect(drifted).toEqual([])
	})

	it('lists only ids that exist in the fixture', () => {
		const fixtureIds = new Set(fixture.cases.map((testCase) => testCase.id))
		const unknownIds = RDK_IK_KNOWN_DIFFERENCES.filter((entry) => !fixtureIds.has(entry.id)).map(
			(entry) => entry.id
		)

		expect(unknownIds).toEqual([])
	})

	it('RDK solves the serial case Phase 1 missed from zeros, so that miss is not the geometry', () => {
		const testCase = fixture.cases.find(({ id }) => id === NAMED_CASE_ID)
		if (!testCase) throw new Error(`no case ${NAMED_CASE_ID}`)
		if (testCase.rdk.status !== 'solved') throw new Error(`RDK did not solve ${NAMED_CASE_ID}`)

		const gaps = testCase.rdk.joints.map((joint, index) =>
			Math.abs(joint - NAMED_CASE_GOAL_JOINTS_RAD[index]!)
		)

		expect(Math.max(...gaps)).toBeLessThanOrEqual(REVOLUTE_JOINT_TOLERANCE_RAD)
	})

	it('has no more than one list entry per case', () => {
		expect(knownById.size).toBe(RDK_IK_KNOWN_DIFFERENCES.length)
	})
})
