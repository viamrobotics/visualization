import { commonApi } from '@viamrobotics/sdk'
import { MathUtils, Quaternion } from 'three'
import { describe, expect, it } from 'vitest'

import { Pose } from '#lib/math/index.js'
import { buildFrameDescriptors } from '#lib/motion/frameDescriptors.js'
import { computeFrameWorldMatrix } from '#lib/motion/frameWorldMatrix.js'

import { rdkModelPlan } from '../../../plugins/MotionPlanReplayer/__tests__/__fixtures__/rdk-model-plan'
import ur5eModel from '../../../plugins/MotionPlanReplayer/__tests__/__fixtures__/rdk-ur5e-model.json'
import xarm6Model from '../../../plugins/MotionPlanReplayer/__tests__/__fixtures__/rdk-xarm6-model.json'
import { type ArmMoveEstimate, createArmMoveEstimator } from '../armMoveEstimate'
import fixtureJson from './agreement/__fixtures__/rdk-ik-cases.json'

interface Vector {
	x: number
	y: number
	z: number
}

interface ArmLinkJson {
	id: string
	parent: string
	translation: Vector
	orientation?: { type: string; value: Vector & { th: number } }
}

interface ArmJointJson {
	id: string
	parent: string
	axis: Vector
	min: number
	max: number
}

interface ArmModelJson {
	name: string
	links: ArmLinkJson[]
	joints: ArmJointJson[]
}

const BENT_XARM6_DEG = [0, -30, -60, 0, 90, 0]
const HERE = { x: 0, y: 0, z: 0, oX: 0, oY: 0, oZ: 1, theta: 0 }

const ARM_MODELS = [
	{ arm: 'xArm6', model: xarm6Model },
	{ arm: 'UR5e', model: ur5eModel },
]

const buildLinkPose = ({ translation, orientation }: ArmLinkJson): commonApi.LinkPose => {
	if (!orientation) return new commonApi.LinkPose({ translation })
	if (orientation.type !== 'ov_degrees') throw new Error(`no case for "${orientation.type}"`)

	const { x, y, z, th } = orientation.value
	return new commonApi.LinkPose({
		translation,
		orientation: { case: 'orientationVector', value: { oX: x, oY: y, oZ: z, theta: th } },
	})
}

const buildTypedKinematicModel = ({
	name,
	links,
	joints,
}: ArmModelJson): commonApi.KinematicModel =>
	new commonApi.KinematicModel({
		name,
		links: links.map((link) => ({ id: link.id, parent: link.parent, pose: buildLinkPose(link) })),
		joints: joints.map(({ id, parent, axis, min, max }) => ({
			id,
			parent,
			axis,
			type: commonApi.JointType.REVOLUTE,
			limits: { min, max },
		})),
	})

const buildEstimator = (model: commonApi.KinematicModel) => {
	const estimator = createArmMoveEstimator(model)
	if (!estimator) throw new Error(`no estimator for ${model.name}`)
	return estimator
}

const expectJointChanges = (estimate: ArmMoveEstimate | undefined) => {
	if (!estimate?.isReachable) throw new Error('the target was not reached')
	return estimate.jointChanges
}

const buildEndPoseReader = (model: (typeof ARM_MODELS)[number]['model']) => {
	const descriptors = buildFrameDescriptors(rdkModelPlan(model))
	const byName = new Map(descriptors.map((descriptor) => [descriptor.name, descriptor]))
	const endFrame = descriptors.find(({ terminalOf }) => terminalOf === model.name)
	if (!endFrame) throw new Error(`no end frame for ${model.name}`)

	return (jointPositions: readonly number[]) => {
		const inputs = jointPositions.map((position) => MathUtils.degToRad(position))
		return new Pose().setFromMatrix4(
			computeFrameWorldMatrix(byName, endFrame.name, { [model.name]: inputs })
		)
	}
}

const collectRdkGoals = (arm: string) =>
	fixtureJson.cases
		.filter(
			({ componentName, seedKind, category }) =>
				componentName === arm && seedKind === 'zero' && category !== 'large-reorientation'
		)
		.map(({ id, goal: { positionMm, quaternion } }) => ({
			id,
			pose: new Pose(positionMm.x, positionMm.y, positionMm.z).setFromQuaternion(
				new Quaternion(quaternion.x, quaternion.y, quaternion.z, quaternion.w)
			),
		}))

const buildRailModel = (axis: { x: number; y: number; z: number }) =>
	new commonApi.KinematicModel({
		name: 'rail',
		links: [{ id: 'carriage', parent: 'slide' }],
		joints: [
			{
				id: 'slide',
				parent: 'world',
				axis,
				type: commonApi.JointType.PRISMATIC,
				limits: { min: 0, max: 200 },
			},
		],
	})

describe('createArmMoveEstimator', () => {
	it('turns only the last joint, in degrees, when the target turns the end of the arm in place', () => {
		const { estimate } = buildEstimator(buildTypedKinematicModel(xarm6Model))

		const jointChanges = expectJointChanges(
			estimate({
				jointPositions: BENT_XARM6_DEG,
				currentPose: HERE,
				targetPose: { ...HERE, theta: 90 },
			})
		)

		expect(jointChanges.map(({ change }) => Math.round(change) + 0)).toEqual([0, 0, 0, 0, 0, 90])
	})

	it('slides a prismatic joint by the distance to the target, in mm', () => {
		const { estimate } = buildEstimator(buildRailModel({ x: 1, y: 0, z: 0 }))

		const [slide] = expectJointChanges(
			estimate({ jointPositions: [20], currentPose: HERE, targetPose: { ...HERE, x: 50 } })
		)

		expect(slide?.motion).toBe('translational')
		expect(slide?.change).toBeCloseTo(50, 1)
	})

	it.each([
		{ frame: 'offset from the arm', currentPose: { ...HERE, x: 900, y: -40 }, axis: 'x' },
		{ frame: 'turned a quarter turn from the arm', currentPose: { ...HERE, theta: 90 }, axis: 'y' },
	])('reads both poses in a frame $frame', ({ currentPose, axis }) => {
		const { estimate } = buildEstimator(buildRailModel({ x: 1, y: 0, z: 0 }))
		const targetPose = new Pose().copy(currentPose)
		targetPose.merge(axis === 'x' ? { x: targetPose.x + 50 } : { y: targetPose.y + 50 })

		const [slide] = expectJointChanges(estimate({ jointPositions: [20], currentPose, targetPose }))

		expect(slide?.change).toBeCloseTo(50, 1)
	})

	it.each(ARM_MODELS)(
		'finds joint angles for every pose RDK drew from in-limit $arm joints',
		({ arm, model }) => {
			const { estimate } = buildEstimator(buildTypedKinematicModel(model))
			const endPoseAt = buildEndPoseReader(model)
			const jointPositions = model.joints.map(() => 0)
			const goals = collectRdkGoals(arm)

			const misses: string[] = []
			for (const { id, pose } of goals) {
				const result = estimate({
					jointPositions,
					currentPose: endPoseAt(jointPositions),
					targetPose: pose,
				})
				if (!result?.isReachable) {
					misses.push(`${id}: not reached`)
					continue
				}

				const end = endPoseAt(result.jointChanges.map(({ change }) => change))
				const missMm = Math.hypot(end.x - pose.x, end.y - pose.y, end.z - pose.z)
				if (missMm > 1) misses.push(`${id}: ${missMm} mm away`)
			}

			expect(goals).toHaveLength(15)
			expect(misses).toEqual([])
		}
	)

	it('finds the small move when the wrist starts straight', () => {
		const { estimate } = buildEstimator(buildTypedKinematicModel(xarm6Model))
		const endPoseAt = buildEndPoseReader(xarm6Model)

		const jointChanges = expectJointChanges(
			estimate({
				jointPositions: [0, 0, 0, 0, 0, 0],
				currentPose: endPoseAt([0, 0, 0, 0, 0, 0]),
				targetPose: endPoseAt([-8, -4, -10, 20, -27, -18]),
			})
		)

		expect(jointChanges.map(({ change }) => Math.round(change))).toEqual([
			-8, -4, -10, 20, -27, -18,
		])
	})

	it('turns no joint more than half a turn when its limits allow the shorter way', () => {
		const { estimate } = buildEstimator(buildTypedKinematicModel(ur5eModel))
		const endPoseAt = buildEndPoseReader(ur5eModel)
		const jointPositions = [170, -170, 0, 170, -170, 170]

		const longTurns = collectRdkGoals('UR5e').filter(({ pose }) => {
			const jointChanges = expectJointChanges(
				estimate({ jointPositions, currentPose: endPoseAt(jointPositions), targetPose: pose })
			)
			return jointChanges.some(({ change }) => Math.abs(change) > 180)
		})

		expect(longTurns).toEqual([])
	})

	it('stays within the overrun when a joint reads past its limit', () => {
		const { estimate } = buildEstimator(buildTypedKinematicModel(xarm6Model))
		const elbowLimit = xarm6Model.joints[2]?.max ?? Number.NaN
		const jointPositions = [0, -30, elbowLimit + 2, 0, 90, 0]

		const jointChanges = expectJointChanges(
			estimate({ jointPositions, currentPose: HERE, targetPose: HERE })
		)

		expect(Math.max(...jointChanges.map(({ change }) => Math.abs(change)))).toBeCloseTo(2, 1)
	})

	it.each(ARM_MODELS)('says a target 3 m away is out of reach of the $arm', ({ model }) => {
		const { estimate } = buildEstimator(buildTypedKinematicModel(model))

		const result = estimate({
			jointPositions: model.joints.map(() => 0),
			currentPose: HERE,
			targetPose: { ...HERE, x: 3000 },
		})

		expect(result).toEqual({ isReachable: false })
	})

	it.each([
		{ problem: 'a joint is missing', move: { jointPositions: [0, 0, 0, 0, 0] } },
		{ problem: 'a joint is not a number', move: { jointPositions: [0, 0, 0, 0, 0, Number.NaN] } },
		{ problem: 'the target is half typed', move: { targetPose: { ...HERE, x: Number.NaN } } },
	])('gives no estimate when $problem', ({ move }) => {
		const { estimate } = buildEstimator(buildTypedKinematicModel(xarm6Model))

		const result = estimate({
			jointPositions: BENT_XARM6_DEG,
			currentPose: HERE,
			targetPose: HERE,
			...move,
		})

		expect(result).toBeUndefined()
	})

	it.each([
		{
			problem: 'no joints',
			model: new commonApi.KinematicModel({
				name: 'post',
				links: [{ id: 'post', parent: 'world' }],
			}),
		},
		{ problem: 'a joint with no axis', model: buildRailModel({ x: 0, y: 0, z: 0 }) },
	])('builds no estimator for a model with $problem', ({ model }) => {
		expect(createArmMoveEstimator(model)).toBeUndefined()
	})
})
