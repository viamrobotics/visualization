import type { Matrix4 } from 'three'

import { createWorld } from 'koota'
import { Quaternion, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import type { FrameDescriptor, JointFrameDescriptor } from '#lib/motion/frameDescriptors.js'
import type { TrajectoryStep } from '#lib/motion/jointPose.js'

import { hierarchy, traits } from '#lib/ecs/index.js'
import { installWorldMatrixListeners, worldMatricesSettled } from '#lib/ecs/worldMatrix.js'
import { Pose } from '#lib/math/index.js'
import { buildFrameDescriptors } from '#lib/motion/frameDescriptors.js'
import { applyInputs, type PosedJoint, spawnPosedFrame } from '#lib/posedFrames.js'

import gripperModel from '../../../plugins/MotionPlanReplayer/__tests__/__fixtures__/rdk-mimic-gripper-model.json'
import serialModel from '../../../plugins/MotionPlanReplayer/__tests__/__fixtures__/rdk-mimic-serial-model.json'
import { rdkModelPlan } from '../../../plugins/MotionPlanReplayer/__tests__/__fixtures__/rdk-model-plan'
import { createClosedChainIk, frameMatricesAt } from '../ikChain'

const TRANSLATION_TOLERANCE_M = 1e-6
const ROTATION_TOLERANCE_RAD = 1e-6

const SERIAL = 'test_mimic_serial'
const GRIPPER = 'test_mimic_gripper'
const ARM = 'arm'
const SLIDE = 'slide'

const PAST_GRIPPER_MAX_MM = 80
const GRIPPER_MAX_M = 0.05
const SLIDE_EXTENSION_MM = 500
const SLIDE_BELOW_MIN_MM = -20

const descriptorsOf = (model: Parameters<typeof rdkModelPlan>[0]): FrameDescriptor[] =>
	buildFrameDescriptors(rdkModelPlan(model))

const withTerminal = (
	descriptors: FrameDescriptor[],
	terminalName: string,
	componentName: string
): FrameDescriptor[] =>
	descriptors.map((descriptor) =>
		descriptor.name === terminalName ? { ...descriptor, terminalOf: componentName } : descriptor
	)

const serialDescriptors = () => descriptorsOf(serialModel)
const gripperDescriptors = () => descriptorsOf(gripperModel)

const UUID_BYTE_LENGTH = 16

const zeroUuid = (): Uint8Array<ArrayBuffer> => new Uint8Array(UUID_BYTE_LENGTH)

const unmarkedArmDescriptors = (): FrameDescriptor[] => {
	const joint: JointFrameDescriptor = {
		kind: 'joint',
		motion: 'rotational',
		name: `${ARM}:joint`,
		parent: `${ARM}:mount`,
		axis: { X: 0, Y: 0, Z: -1 },
		componentName: ARM,
		jointIndex: 0,
		geometry: null,
		uuid: zeroUuid(),
	}

	return [
		{
			kind: 'static',
			name: `${ARM}:base`,
			parent: 'world',
			localPose: new Pose(100, 0, 50),
			geometry: null,
			uuid: zeroUuid(),
		},
		{
			kind: 'static',
			name: `${ARM}:mount`,
			parent: `${ARM}:base`,
			localPose: new Pose(0, 30, 20, 1, 0, 0, 90),
			geometry: null,
			uuid: zeroUuid(),
		},
		joint,
		{
			kind: 'static',
			name: `${ARM}:tip`,
			parent: `${ARM}:joint`,
			localPose: new Pose(200, 0, 0),
			geometry: null,
			uuid: zeroUuid(),
		},
	]
}

const slideDescriptors = (): FrameDescriptor[] => [
	{
		kind: 'joint',
		motion: 'translational',
		name: `${SLIDE}:joint`,
		parent: 'world',
		axis: { X: 1, Y: 0, Z: 0 },
		componentName: SLIDE,
		jointIndex: 0,
		limits: { min: 0, max: Infinity },
		geometry: null,
		uuid: zeroUuid(),
	},
	{
		kind: 'static',
		name: `${SLIDE}:tip`,
		parent: `${SLIDE}:joint`,
		localPose: new Pose(0, 0, 10),
		geometry: null,
		uuid: zeroUuid(),
		terminalOf: SLIDE,
	},
]

const armDescriptors = () => withTerminal(unmarkedArmDescriptors(), `${ARM}:tip`, ARM)

const staticFrame = (name: string, parent: string): FrameDescriptor => ({
	kind: 'static',
	name,
	parent,
	localPose: new Pose(0, 0, 0),
	geometry: null,
	uuid: zeroUuid(),
})

const ecsWorldMatrices = async (
	descriptors: readonly FrameDescriptor[],
	step: TrajectoryStep
): Promise<Map<string, Matrix4>> => {
	const world = createWorld()
	const unsubscribe = installWorldMatrixListeners(world)

	try {
		const spawned = descriptors.map((descriptor) => ({
			descriptor,
			entity: spawnPosedFrame(world, descriptor, descriptor.name, descriptor.parent, {}, []),
		}))
		const entities = spawned.map(({ entity }) => entity)
		hierarchy.resolveOrphans(entities, entities)

		const joints: PosedJoint[] = spawned.flatMap(({ descriptor, entity }) =>
			descriptor.kind === 'joint' ? { descriptor, entity } : []
		)
		applyInputs(joints, step)
		await worldMatricesSettled(world)

		return new Map(
			spawned.map(({ descriptor, entity }) => [
				descriptor.name,
				entity.get(traits.WorldMatrix)!.clone(),
			])
		)
	} finally {
		unsubscribe()
		world.destroy()
	}
}

const position = (matrix: Matrix4): Vector3 => new Vector3().setFromMatrixPosition(matrix)
const rotation = (matrix: Matrix4): Quaternion =>
	new Quaternion().setFromRotationMatrix(matrix).normalize()

const angleBetween = (from: Quaternion, to: Quaternion): number => {
	const relative = from.clone().invert().multiply(to)
	return 2 * Math.atan2(Math.hypot(relative.x, relative.y, relative.z), Math.abs(relative.w))
}

const poseMismatch = (name: string, actual: Matrix4 | undefined, expected: Matrix4): string[] => {
	if (!actual) return [`${name} missing`]

	const translationError = position(actual).distanceTo(position(expected))
	const rotationError = angleBetween(rotation(actual), rotation(expected))
	return [
		...(translationError < TRANSLATION_TOLERANCE_M ? [] : [`${name} off by ${translationError} m`]),
		...(rotationError < ROTATION_TOLERANCE_RAD ? [] : [`${name} off by ${rotationError} rad`]),
	]
}

const expectAgreesWithApplyInputs = async (
	descriptors: FrameDescriptor[],
	componentName: string,
	joints: number[]
) => {
	const chain = createClosedChainIk(descriptors, componentName)
	expect(chain).toBeDefined()

	const actual = frameMatricesAt(chain!, joints)
	const expected = await ecsWorldMatrices(descriptors, { [componentName]: joints })

	expect([...actual.keys()].toSorted()).toEqual(descriptors.map(({ name }) => name).toSorted())
	expect(
		[...expected].flatMap(([name, matrix]) => poseMismatch(name, actual.get(name), matrix))
	).toEqual([])
}

describe('frameMatricesAt agrees with applyInputs', () => {
	it.each([
		{ label: 'zeros', joints: [0, 0] },
		{ label: 'mimic source moved off zero', joints: [0.7, -1.2] },
		{ label: 'both joints far from zero', joints: [-2.5, 0.4] },
	])('on the serial model at $label', async ({ joints }) => {
		await expectAgreesWithApplyInputs(serialDescriptors(), SERIAL, joints)
	})

	it.each([
		{ label: 'zero', joints: [0] },
		{ label: 'mimic source moved off zero', joints: [25] },
		{ label: 'near the limit', joints: [47.5] },
	])('on the gripper model at $label', async ({ joints }) => {
		await expectAgreesWithApplyInputs(gripperDescriptors(), GRIPPER, joints)
	})

	it('for a revolute joint about −Z at a non-zero angle', async () => {
		await expectAgreesWithApplyInputs(armDescriptors(), ARM, [0.9])
	})

	it('for a link whose parent is a link', async () => {
		const descriptors = armDescriptors()
		const chain = createClosedChainIk(descriptors, ARM)!
		const expected = await ecsWorldMatrices(descriptors, { [ARM]: [-1.3] })

		expect(
			poseMismatch(
				`${ARM}:mount`,
				frameMatricesAt(chain, [-1.3]).get(`${ARM}:mount`),
				expected.get(`${ARM}:mount`)!
			)
		).toEqual([])
	})
})

describe('frameMatricesAt in absolute terms', () => {
	it('moves a prismatic joint 25 mm as 0.025 m along its axis', () => {
		const chain = createClosedChainIk(gripperDescriptors(), GRIPPER)!
		const matrices = frameMatricesAt(chain, [25])

		const joint = position(matrices.get(`${GRIPPER}:left_joint`)!)
		const finger = position(matrices.get(`${GRIPPER}:left_finger`)!)
		expect(joint.distanceTo(new Vector3(0, 0.025, 0))).toBeLessThan(TRANSLATION_TOLERANCE_M)
		expect(finger.distanceTo(new Vector3(0, 0.025, 0.03))).toBeLessThan(TRANSLATION_TOLERANCE_M)
	})

	it('turns a −Z joint clockwise seen from +Z', () => {
		const chain = createClosedChainIk(armDescriptors(), ARM)!
		const angle = 0.9
		const matrices = frameMatricesAt(chain, [angle])

		const mount = matrices.get(`${ARM}:mount`)!
		const tipInMount = new Vector3(Math.cos(-angle), Math.sin(-angle), 0).multiplyScalar(0.2)
		const expected = tipInMount.applyMatrix4(mount)
		expect(position(matrices.get(`${ARM}:tip`)!).distanceTo(expected)).toBeLessThan(
			TRANSLATION_TOLERANCE_M
		)
	})

	it('clamps a joint to its model limits', () => {
		const chain = createClosedChainIk(gripperDescriptors(), GRIPPER)!
		const joint = position(
			frameMatricesAt(chain, [PAST_GRIPPER_MAX_MM]).get(`${GRIPPER}:left_joint`)!
		)
		expect(joint.distanceTo(new Vector3(0, GRIPPER_MAX_M, 0))).toBeLessThan(TRANSLATION_TOLERANCE_M)
	})

	it('leaves a prismatic joint with no max unbounded above', () => {
		const chain = createClosedChainIk(slideDescriptors(), SLIDE)!
		const joint = position(frameMatricesAt(chain, [SLIDE_EXTENSION_MM]).get(`${SLIDE}:joint`)!)
		expect(joint.distanceTo(new Vector3(0.5, 0, 0))).toBeLessThan(TRANSLATION_TOLERANCE_M)
	})

	it('clamps a prismatic joint with min 0 to 0 below', () => {
		const chain = createClosedChainIk(slideDescriptors(), SLIDE)!
		const joint = position(frameMatricesAt(chain, [SLIDE_BELOW_MIN_MM]).get(`${SLIDE}:joint`)!)
		expect(joint.distanceTo(new Vector3(0, 0, 0))).toBeLessThan(TRANSLATION_TOLERANCE_M)
	})
})

describe('createClosedChainIk', () => {
	it('returns undefined for a component with no joints', () => {
		const staticOnly = armDescriptors().filter(({ kind }) => kind === 'static')
		expect(createClosedChainIk(staticOnly, ARM)).toBeUndefined()
	})

	it('counts only non-mimic joints', () => {
		expect(createClosedChainIk(serialDescriptors(), SERIAL)?.jointCount).toBe(2)
		expect(createClosedChainIk(gripperDescriptors(), GRIPPER)?.jointCount).toBe(1)
	})

	it('reports the descriptor marked terminalOf as the terminal frame', () => {
		expect(createClosedChainIk(armDescriptors(), ARM)?.terminalFrame).toBe(`${ARM}:tip`)
	})

	it('returns undefined for an arm with joints and no terminalOf descriptor', () => {
		expect(createClosedChainIk(unmarkedArmDescriptors(), ARM)).toBeUndefined()
	})

	it('ends at a given frame the arm carries, such as a camera on its tip', () => {
		const descriptors = [...armDescriptors(), staticFrame('camera-1', `${ARM}:tip`)]

		expect(createClosedChainIk(descriptors, ARM, 'camera-1')?.terminalFrame).toBe('camera-1')
	})

	it('returns undefined for an end frame none of the component joints move', () => {
		const descriptors = [...armDescriptors(), staticFrame('table', 'world')]

		expect(createClosedChainIk(descriptors, ARM, 'table')).toBeUndefined()
	})

	it('reports a terminal static frame hanging off the base, not below the last joint', () => {
		const descriptors = [
			...unmarkedArmDescriptors(),
			{
				kind: 'static' as const,
				name: `${ARM}:tcp`,
				parent: `${ARM}:base`,
				localPose: new Pose(0, 0, 80),
				geometry: null,
				uuid: zeroUuid(),
				terminalOf: ARM,
			},
		]
		expect(createClosedChainIk(descriptors, ARM)?.terminalFrame).toBe(`${ARM}:tcp`)
	})

	it('includes a terminal frame the component does not own in the chain', () => {
		const descriptors = [
			...unmarkedArmDescriptors(),
			{
				kind: 'static' as const,
				name: 'world_marker',
				parent: `${ARM}:base`,
				localPose: new Pose(0, 0, 10),
				geometry: null,
				uuid: zeroUuid(),
				terminalOf: ARM,
			},
		]
		const chain = createClosedChainIk(descriptors, ARM)!
		expect(frameMatricesAt(chain, [0]).has('world_marker')).toBe(true)
	})
})
