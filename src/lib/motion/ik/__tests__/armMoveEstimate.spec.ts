import { commonApi, robotApi } from '@viamrobotics/sdk'
import { MathUtils, Quaternion } from 'three'
import { describe, expect, it } from 'vitest'

import { Pose } from '#lib/math/index.js'
import { buildFrameDescriptors } from '#lib/motion/frameDescriptors.js'
import { frameSystemToPlanFrames } from '#lib/motion/frameSystemToPlanFrames.js'
import { computeFrameWorldMatrix } from '#lib/motion/frameWorldMatrix.js'

import { frameSystemGoldenCases } from '../../__tests__/__fixtures__/frameSystemGolden'
import { type ArmMoveEstimate, createArmMoveEstimator } from '../armMoveEstimate'

const BENT_XARM6_DEG = [0, -30, -60, 0, 90, 0]
const HERE = { x: 0, y: 0, z: 0, oX: 0, oY: 0, oZ: 1, theta: 0 }

const buildEstimator = (model: commonApi.KinematicModel) => {
	const estimator = createArmMoveEstimator(model)
	if (!estimator) throw new Error(`no estimator for ${model.name}`)
	return estimator
}

const loadGoldenArm = (scene: string, part: string, endFrame: string) => {
	const golden = frameSystemGoldenCases.find(({ name }) => name.startsWith(scene))
	if (!golden) throw new Error(`no golden scene "${scene}"`)

	const configs = golden.parts.map((config) => robotApi.FrameSystemConfig.fromJson(config as never))
	const model = configs.find(({ frame }) => frame?.referenceFrame === part)?.model
	if (!model) throw new Error(`"${scene}" has no model for ${part}`)

	const descriptors = buildFrameDescriptors(frameSystemToPlanFrames(configs))
	const byName = new Map(descriptors.map((descriptor) => [descriptor.name, descriptor]))

	return {
		model,
		endPoseAt: (jointPositions: readonly number[]) => {
			const inputs = jointPositions.map((position) => MathUtils.degToRad(position))
			return new Pose().setFromMatrix4(
				computeFrameWorldMatrix(byName, endFrame, { [part]: inputs })
			)
		},
		rdkPoses: golden.probes.map(({ inputs, frames }) => {
			const { point, quaternion } = frames[endFrame]!
			return {
				jointPositions: inputs[part]!.map((input) => MathUtils.radToDeg(input)),
				endPose: new Pose(point.x, point.y, point.z).setFromQuaternion(
					new Quaternion(quaternion.x, quaternion.y, quaternion.z, quaternion.w)
				),
			}
		}),
	}
}

const xarm6 = loadGoldenArm('an xArm6 on a table', 'arm', 'arm:gripper_mount')
const ur5e = loadGoldenArm('a UR5e from a remote part', 'rover:ur', 'rover:ur:ee_link')

const ARMS = [
	{ name: 'xArm6', ...xarm6 },
	{ name: 'UR5e', ...ur5e },
]

const expectJointChanges = (estimate: ArmMoveEstimate | undefined) => {
	if (!estimate?.isReachable) throw new Error('the target was not reached')
	return estimate.jointChanges
}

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
		const { estimate } = buildEstimator(xarm6.model)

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

	it.each(ARMS)(
		'finds joint angles for every move between poses RDK gives the $name',
		({ model, endPoseAt, rdkPoses }) => {
			const { estimate } = buildEstimator(model)
			const moves = rdkPoses.flatMap((from) =>
				rdkPoses.filter((to) => to !== from).map((to) => ({ from, to }))
			)

			const missesMm = moves.map(({ from, to }) => {
				const jointChanges = expectJointChanges(
					estimate({
						jointPositions: from.jointPositions,
						currentPose: from.endPose,
						targetPose: to.endPose,
					})
				)
				const end = endPoseAt(
					jointChanges.map(({ change }, joint) => from.jointPositions[joint]! + change)
				)
				return Math.hypot(end.x - to.endPose.x, end.y - to.endPose.y, end.z - to.endPose.z)
			})

			expect(missesMm).toHaveLength(30)
			expect(Math.max(...missesMm)).toBeLessThan(1)
		}
	)

	it('finds the small move when the wrist starts straight', () => {
		const { estimate } = buildEstimator(xarm6.model)

		const jointChanges = expectJointChanges(
			estimate({
				jointPositions: [0, 0, 0, 0, 0, 0],
				currentPose: xarm6.endPoseAt([0, 0, 0, 0, 0, 0]),
				targetPose: xarm6.endPoseAt([-8, -4, -10, 20, -27, -18]),
			})
		)

		expect(jointChanges.map(({ change }) => Math.round(change))).toEqual([
			-8, -4, -10, 20, -27, -18,
		])
	})

	it('turns no joint more than half a turn when its limits allow the shorter way', () => {
		const { estimate } = buildEstimator(ur5e.model)
		const jointPositions = [170, -170, 0, 170, -170, 170]

		const longTurns = ur5e.rdkPoses.filter(({ endPose }) => {
			const jointChanges = expectJointChanges(
				estimate({
					jointPositions,
					currentPose: ur5e.endPoseAt(jointPositions),
					targetPose: endPose,
				})
			)
			return jointChanges.some(({ change }) => Math.abs(change) > 180)
		})

		expect(longTurns).toEqual([])
	})

	it('stays within the overrun when a joint reads past its limit', () => {
		const { estimate } = buildEstimator(xarm6.model)
		const elbowLimit = xarm6.model.joints[2]?.limits?.max ?? Number.NaN
		const jointPositions = [0, -30, elbowLimit + 2, 0, 90, 0]

		const jointChanges = expectJointChanges(
			estimate({ jointPositions, currentPose: HERE, targetPose: HERE })
		)

		expect(Math.max(...jointChanges.map(({ change }) => Math.abs(change)))).toBeCloseTo(2, 1)
	})

	it.each(ARMS)('says a target 3 m away is out of reach of the $name', ({ model }) => {
		const { estimate } = buildEstimator(model)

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
		const { estimate } = buildEstimator(xarm6.model)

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
