import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import type { FrameDescriptor, JointFrameDescriptor } from '#lib/motion/frameDescriptors.js'

import { Pose } from '#lib/math/index.js'
import { buildFrameDescriptors } from '#lib/motion/frameDescriptors.js'

import serialModel from '../../../plugins/MotionPlanReplayer/__tests__/__fixtures__/rdk-mimic-serial-model.json'
import { rdkModelPlan } from '../../../plugins/MotionPlanReplayer/__tests__/__fixtures__/rdk-model-plan'
import { type ClosedChainIk, createClosedChainIk, frameMatricesAt } from '../ikChain'
import { IK_ROTATION_TOLERANCE_DEG, IK_TRANSLATION_TOLERANCE_MM } from '../ikTolerances'
import { solveIk } from '../solveIk'

const SERIAL = 'test_mimic_serial'
const SIX_AXIS = 'six_axis'
const SIX_AXIS_TERMINAL = `${SIX_AXIS}:link5`
const SWING = 'swing'
const SWING_TERMINAL = `${SWING}:tip`

const UUID_BYTE_LENGTH = 16
const FALLBACK_PERTURBATION_RAD = 0.2
const SERIAL_LIMITED_DEG = 90
const UNREACHABLE_GOAL_M = 10
const UNTURNABLE_ROTATION_DEG = 30
const MM_PER_M = 1000
const UNREACHABLE_GOAL_MIN_MISS_MM = (UNREACHABLE_GOAL_M - 1) * MM_PER_M

const zeroUuid = (): Uint8Array<ArrayBuffer> => new Uint8Array(UUID_BYTE_LENGTH)

const serialDescriptors = (): FrameDescriptor[] => buildFrameDescriptors(rdkModelPlan(serialModel))

const withJointLimits = (
	descriptors: FrameDescriptor[],
	limits: { min: number; max: number }
): FrameDescriptor[] =>
	descriptors.map((descriptor) =>
		descriptor.kind === 'joint' ? { ...descriptor, limits } : descriptor
	)

const SIX_AXIS_LINKS = [
	{ axis: { X: 0, Y: 0, Z: 1 }, link: new Pose(0, 0, 160) },
	{ axis: { X: 0, Y: 1, Z: 0 }, link: new Pose(-425, 120, 0) },
	{ axis: { X: 0, Y: 1, Z: 0 }, link: new Pose(-390, 0, 0) },
	{ axis: { X: 0, Y: 1, Z: 0 }, link: new Pose(0, 130, 0) },
	{ axis: { X: 0, Y: 0, Z: -1 }, link: new Pose(0, 0, -100) },
	{ axis: { X: 0, Y: 0.6, Z: 0.8 }, link: new Pose(0, 100, 20) },
]

const sixAxisDescriptors = (): FrameDescriptor[] =>
	SIX_AXIS_LINKS.flatMap(({ axis, link }, index): FrameDescriptor[] => {
		const joint: JointFrameDescriptor = {
			kind: 'joint',
			motion: 'rotational',
			name: `${SIX_AXIS}:joint${index}`,
			parent: index === 0 ? 'world' : `${SIX_AXIS}:link${index - 1}`,
			axis,
			componentName: SIX_AXIS,
			jointIndex: index,
			limits: { min: -360, max: 360 },
			geometry: null,
			uuid: zeroUuid(),
		}
		return [
			joint,
			{
				kind: 'static',
				name: `${SIX_AXIS}:link${index}`,
				parent: joint.name,
				localPose: link,
				geometry: null,
				uuid: zeroUuid(),
				...(`${SIX_AXIS}:link${index}` === SIX_AXIS_TERMINAL && { terminalOf: SIX_AXIS }),
			},
		]
	})

const swingDescriptors = (): FrameDescriptor[] => [
	{
		kind: 'joint',
		motion: 'rotational',
		name: `${SWING}:joint`,
		parent: 'world',
		axis: { X: 0, Y: 0, Z: 1 },
		componentName: SWING,
		jointIndex: 0,
		geometry: null,
		uuid: zeroUuid(),
	},
	{
		kind: 'static',
		name: SWING_TERMINAL,
		parent: `${SWING}:joint`,
		localPose: new Pose(200, 0, 0),
		geometry: null,
		uuid: zeroUuid(),
		terminalOf: SWING,
	},
]

const chainOf = (descriptors: FrameDescriptor[], componentName: string): ClosedChainIk => {
	const chain = createClosedChainIk(descriptors, componentName)
	if (!chain) throw new Error(`no chain for ${componentName}`)
	return chain
}

const terminalAt = (chain: ClosedChainIk, joints: readonly number[]): Matrix4 => {
	const terminal = frameMatricesAt(chain, joints).get(chain.terminalFrame)
	if (!terminal) throw new Error(`no terminal frame ${chain.terminalFrame}`)
	return terminal
}

const poseGap = (achieved: Matrix4, goal: Matrix4) => ({
	translationMm:
		new Vector3()
			.setFromMatrixPosition(achieved)
			.distanceTo(new Vector3().setFromMatrixPosition(goal)) * MM_PER_M,
	rotationDeg: MathUtils.radToDeg(
		new Quaternion()
			.setFromRotationMatrix(achieved)
			.angleTo(new Quaternion().setFromRotationMatrix(goal))
	),
})

const zerosLike = (joints: readonly number[]): number[] => joints.map(() => 0)

const perturbed = (joints: readonly number[]): number[] =>
	joints.map((value) => value + FALLBACK_PERTURBATION_RAD)

const missedCases = (
	chain: ClosedChainIk,
	cases: readonly (readonly number[])[],
	fallbackSeedOf?: (target: readonly number[]) => number[]
): string[] =>
	cases.flatMap((target) => {
		const { reached, residual } = solveIk(
			chain,
			terminalAt(chain, target),
			zerosLike(target),
			fallbackSeedOf?.(target)
		)
		const isWithin =
			reached &&
			residual.translationMm <= IK_TRANSLATION_TOLERANCE_MM &&
			residual.rotationDeg <= IK_ROTATION_TOLERANCE_DEG
		return isWithin ? [] : [`[${target}] missed by ${JSON.stringify(residual)}`]
	})

const SERIAL_CASES = [
	[0.3, 0.5],
	[-0.7, 1.1],
	[1.4, -0.9],
	[-2.1, 0.4],
	[2.6, -2.2],
	[0.05, -0.05],
	[-1, -1.5],
	[-2.8, 2.9],
	[0.8, 0],
	[1.2, 1.7],
]
const SERIAL_LIMIT_WALL_CASES = [
	[1.9, 2.4],
	[-0.4, -2.6],
]

const SIX_AXIS_CASES = [
	[0.3, -0.5, 0.8, -0.4, 0.6, 0.2],
	[-1.2, -1, 1.5, -0.6, -1.1, 0.9],
	[2, -0.4, -1.2, 1.3, 0.7, -1.4],
	[-0.6, -2, 2.2, 0.4, 1.6, 2.5],
	[1.1, 0.6, -0.9, -1.8, -0.5, -2.2],
	[-0.2, 0.9, 1.9, -2.5, 0.3, 3],
	[2.8, -2.5, 0.6, -0.3, -2.7, -1],
]
const SIX_AXIS_LOCAL_MINIMUM_CASES = [
	[0, -1.57, 1.57, 0, 1, 0],
	[-2.4, -0.8, 0.3, 2, -1.9, 1.2],
	[0.7, -1.3, -1.6, 0.9, 2.3, -0.7],
]

describe('solveIk on goals posed by forward kinematics', () => {
	it('reaches every serial mimic arm pose from a zero seed', () => {
		expect(missedCases(chainOf(serialDescriptors(), SERIAL), SERIAL_CASES)).toEqual([])
	})

	it('reaches serial poses the zero seed settles short of, from the target perturbed by 0.2 rad as fallbackSeed', () => {
		expect(
			missedCases(chainOf(serialDescriptors(), SERIAL), SERIAL_LIMIT_WALL_CASES, perturbed)
		).toEqual([])
	})

	it('reaches every six-axis arm pose from a zero seed', () => {
		expect(missedCases(chainOf(sixAxisDescriptors(), SIX_AXIS), SIX_AXIS_CASES)).toEqual([])
	})

	it('reaches six-axis poses the zero seed settles short of, from the target perturbed by 0.2 rad as fallbackSeed', () => {
		expect(
			missedCases(chainOf(sixAxisDescriptors(), SIX_AXIS), SIX_AXIS_LOCAL_MINIMUM_CASES, perturbed)
		).toEqual([])
	})
})

describe('solveIk joint limits and mimics', () => {
	it('returns every joint within its limits for a goal that needs a joint past them', () => {
		const goal = terminalAt(chainOf(serialDescriptors(), SERIAL), [2.5, 0.3])
		const limited = chainOf(
			withJointLimits(serialDescriptors(), { min: -SERIAL_LIMITED_DEG, max: SERIAL_LIMITED_DEG }),
			SERIAL
		)

		const { joints } = solveIk(limited, goal, [0, 0])

		expect(
			joints.filter((value) => Math.abs(value) > MathUtils.degToRad(SERIAL_LIMITED_DEG))
		).toEqual([])
	})

	it('reaches a goal with the mimic joint following its source at the returned joints', () => {
		const chain = chainOf(serialDescriptors(), SERIAL)
		const goal = terminalAt(chain, [0.7, -1.2])

		const { joints } = solveIk(chain, goal, [0, 0])

		const gap = poseGap(terminalAt(chain, joints), goal)
		expect(gap.translationMm, JSON.stringify(gap)).toBeLessThan(IK_TRANSLATION_TOLERANCE_MM)
		expect(gap.rotationDeg, JSON.stringify(gap)).toBeLessThan(IK_ROTATION_TOLERANCE_DEG)
	})
})

describe('solveIk on goals it cannot reach', () => {
	it('returns reached false with a residual over 9000 mm for a goal 10 m away, without throwing', () => {
		const goal = new Matrix4().makeTranslation(UNREACHABLE_GOAL_M, 0, 0)

		const { reached, residual } = solveIk(chainOf(serialDescriptors(), SERIAL), goal, [0, 0])

		expect(reached, JSON.stringify(residual)).toBe(false)
		expect(residual.translationMm).toBeGreaterThan(UNREACHABLE_GOAL_MIN_MISS_MM)
	})

	it('reports the distance to a goal 500 mm out from a 200 mm arm as 300 mm', () => {
		const angle = 0.6
		const goal = new Matrix4()
			.makeRotationZ(angle)
			.setPosition(0.5 * Math.cos(angle), 0.5 * Math.sin(angle), 0)

		const { residual } = solveIk(chainOf(swingDescriptors(), SWING), goal, [0])

		expect(residual.translationMm).toBeCloseTo(300, 2)
		expect(residual.rotationDeg).toBeCloseTo(0, 2)
	})

	it('returns reached false with the rotation residual over tolerance for a goal turned about an axis the serial arm cannot turn', () => {
		const chain = chainOf(serialDescriptors(), SERIAL)
		const goal = terminalAt(chain, [0.7, -1.2]).multiply(
			new Matrix4().makeRotationX(MathUtils.degToRad(UNTURNABLE_ROTATION_DEG))
		)

		const { reached, residual } = solveIk(chain, goal, [0, 0])

		expect(reached, JSON.stringify(residual)).toBe(false)
		expect(residual.rotationDeg).toBeCloseTo(UNTURNABLE_ROTATION_DEG, 1)
	})
})

describe('solveIk fallback seed', () => {
	it('misses the serial pose [1.9, 2.4] from a zero seed alone', () => {
		const chain = chainOf(serialDescriptors(), SERIAL)

		const { reached, residual } = solveIk(chain, terminalAt(chain, [1.9, 2.4]), [0, 0])

		expect(reached, JSON.stringify(residual)).toBe(false)
	})

	it('returns the fallback result when the first seed misses and the fallback hits', () => {
		const chain = chainOf(serialDescriptors(), SERIAL)

		const { reached, residual } = solveIk(chain, terminalAt(chain, [1.9, 2.4]), [0, 0], [2.1, 2.6])

		expect(reached, JSON.stringify(residual)).toBe(true)
	})
})
