import { robotApi } from '@viamrobotics/sdk'
import { Matrix4, Quaternion, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import {
	frameSystemGoldenCases,
	frameSystemGoldenProbes,
	relativePosesAgainstGolden,
} from '../../../motion/__tests__/__fixtures__/frameSystemGolden'
import {
	buildLiveFrameModel,
	type FramePairPosing,
	framePairPosing,
	relativeFrameMatrix,
} from '../liveFrameModel'

const decodeParts = (parts: unknown[]) =>
	parts.map((part) => robotApi.FrameSystemConfig.fromJson(part as never))

const sceneNamed = (prefix: string) => {
	const scene = frameSystemGoldenCases.find((goldenCase) => goldenCase.name.startsWith(prefix))
	if (!scene) throw new Error(`no golden scene starting "${prefix}"`)
	return scene
}

const xArmScene = sceneNamed('an xArm6 on a table')

const MM_PER_M = 1000

interface WorldPose {
	point: { x: number; y: number; z: number }
	quaternion: { w: number; x: number; y: number; z: number }
}

const matrixOf = ({ point, quaternion }: WorldPose) =>
	new Matrix4().compose(
		new Vector3(point.x, point.y, point.z).divideScalar(MM_PER_M),
		new Quaternion(quaternion.x, quaternion.y, quaternion.z, quaternion.w),
		new Vector3(1, 1, 1)
	)

const translationMm = (matrix: Matrix4) =>
	new Vector3().setFromMatrixPosition(matrix).multiplyScalar(MM_PER_M).toArray()

const componentsOf = (posing: FramePairPosing) =>
	posing.kind === 'explained' ? [...posing.components].toSorted() : undefined

describe('relativeFrameMatrix, against FrameSystem.Transform into each ancestor', () => {
	it.each(frameSystemGoldenProbes)(
		'poses every frame of $name in its parent and part mounts where RDK does at probe $index',
		(goldenProbe) => {
			const model = buildLiveFrameModel(decodeParts(goldenProbe.parts))
			const relativeMatrix = (name: string, ancestor: string) => {
				const posing = framePairPosing(model, name, ancestor)
				if (posing.kind === 'unexplained') throw new Error(`${name} in ${ancestor} is unexplained`)
				return relativeFrameMatrix(posing, goldenProbe.probe.inputs)
			}

			const { actual, expected } = relativePosesAgainstGolden(relativeMatrix, goldenProbe)

			expect(actual).toEqual(expected)
		}
	)
})

describe('relativeFrameMatrix, for a parent that is not an ancestor of the frame', () => {
	it('matches inverse(parent) × child of the world poses RDK reports', () => {
		const probe = xArmScene.probes[2]
		const model = buildLiveFrameModel(decodeParts(xArmScene.parts))
		const posing = framePairPosing(model, 'cam', 'tool')
		if (posing.kind === 'unexplained') throw new Error('cam in tool is unexplained')
		const expected = matrixOf(probe.frames.tool).invert().multiply(matrixOf(probe.frames.cam))

		const actual = relativeFrameMatrix(posing, probe.inputs)

		const [x, y, z] = translationMm(actual)
		const [expectedX, expectedY, expectedZ] = translationMm(expected)
		expect({ x, y, z }).toEqual({
			x: expect.closeTo(expectedX, 6),
			y: expect.closeTo(expectedY, 6),
			z: expect.closeTo(expectedZ, 6),
		})
	})
})

describe('framePairPosing', () => {
	const model = buildLiveFrameModel(decodeParts(xArmScene.parts))

	it('names no component for a frame with no joint between it and its parent', () => {
		expect(componentsOf(framePairPosing(model, 'arm_origin', 'table'))).toEqual([])
		expect(componentsOf(framePairPosing(model, 'tool_origin', 'gripper_origin'))).toEqual([])
	})

	it('names the arm for a frame mounted on its end effector', () => {
		expect(componentsOf(framePairPosing(model, 'cam_origin', 'arm_origin'))).toEqual(['arm'])
	})

	it('names the arm for a link posed against the link before it', () => {
		expect(componentsOf(framePairPosing(model, 'arm:upper_arm', 'arm:base_top'))).toEqual(['arm'])
	})

	it('names no component for a link posed against the joint it hangs from', () => {
		expect(componentsOf(framePairPosing(model, 'arm:upper_arm', 'arm:shoulder'))).toEqual([])
	})

	it('cancels the arm joints above both a finger and a camera on the same arm', () => {
		const posing = framePairPosing(model, 'gripper:left_finger', 'cam_origin')
		expect(componentsOf(posing)).toEqual(['gripper'])
	})

	it('cannot explain a frame the frame system does not have', () => {
		expect(framePairPosing(model, 'missing', 'world')).toEqual({ kind: 'unexplained' })
	})

	describe('with the arm configured with DH parameters, which the descriptors cannot model', () => {
		const parts = xArmScene.parts.map((part) => {
			const json = part as { frame: { referenceFrame: string } }
			if (json.frame.referenceFrame !== 'arm') return part
			return { frame: json.frame, kinematics: { kinematic_param_type: 'DH', dhParams: [] } }
		})
		const dhModel = buildLiveFrameModel(decodeParts(parts))

		it('cannot explain a frame mounted on the arm', () => {
			expect(framePairPosing(dhModel, 'cam_origin', 'arm_origin')).toEqual({ kind: 'unexplained' })
		})

		it('still explains the arm mount, which sits above the arm', () => {
			expect(componentsOf(framePairPosing(dhModel, 'arm_origin', 'table'))).toEqual([])
		})
	})
})
