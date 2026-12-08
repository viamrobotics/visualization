import { describe, expect, it } from 'vitest'

import type { FrameDescriptor } from '#lib/motion/frameDescriptors.js'

import { Pose } from '#lib/math/index.js'

import { endFrameOf, jointComponentsAbove } from '../drivingComponent'

const UUID_BYTE_LENGTH = 16
const ARM = 'arm'
const GRIPPER = 'gripper-1'

const zeroUuid = (): Uint8Array<ArrayBuffer> => new Uint8Array(UUID_BYTE_LENGTH)

const staticFrame = (name: string, parent: string, terminalOf?: string): FrameDescriptor => ({
	kind: 'static',
	name,
	parent,
	localPose: new Pose(0, 0, 0),
	geometry: null,
	uuid: zeroUuid(),
	...(terminalOf === undefined ? {} : { terminalOf }),
})

const joint = (name: string, parent: string, componentName: string): FrameDescriptor => ({
	kind: 'joint',
	motion: 'rotational',
	name,
	parent,
	axis: { X: 0, Y: 0, Z: 1 },
	componentName,
	jointIndex: 0,
	geometry: null,
	uuid: zeroUuid(),
})

/** An arm, a camera on its tip, a gripper on the camera, and a table beside the arm. */
const frameSystem = (): FrameDescriptor[] => [
	staticFrame(`${ARM}_origin`, 'world'),
	joint(`${ARM}:joint`, `${ARM}_origin`, ARM),
	staticFrame(`${ARM}:tip`, `${ARM}:joint`, ARM),
	staticFrame('camera-1', `${ARM}:tip`),
	staticFrame(`${GRIPPER}_origin`, 'camera-1'),
	joint(`${GRIPPER}:finger`, `${GRIPPER}_origin`, GRIPPER),
	staticFrame(`${GRIPPER}:tcp`, `${GRIPPER}:finger`, GRIPPER),
	staticFrame('table', 'world'),
]

describe('endFrameOf', () => {
	it.each([
		{ frame: ARM, expected: `${ARM}:tip` },
		{ frame: GRIPPER, expected: `${GRIPPER}:tcp` },
		{ frame: 'camera-1', expected: 'camera-1' },
	])('resolves $frame to $expected', ({ frame, expected }) => {
		expect(endFrameOf(frameSystem(), frame)).toBe(expected)
	})

	it('resolves a frame the system does not have to undefined', () => {
		expect(endFrameOf(frameSystem(), 'missing')).toBeUndefined()
	})
})

describe('jointComponentsAbove', () => {
	it('lists the gripper, then the arm, from the gripper end through the camera', () => {
		expect(jointComponentsAbove(frameSystem(), `${GRIPPER}:tcp`)).toEqual([GRIPPER, ARM])
	})

	it('lists the arm for a camera on its tip', () => {
		expect(jointComponentsAbove(frameSystem(), 'camera-1')).toEqual([ARM])
	})

	it('lists nothing for a frame no joint moves', () => {
		expect(jointComponentsAbove(frameSystem(), 'table')).toEqual([])
	})

	it('stops on a parent cycle instead of looping', () => {
		const cyclic = [staticFrame('a', 'b'), staticFrame('b', 'a')]

		expect(jointComponentsAbove(cyclic, 'a')).toEqual([])
	})
})
