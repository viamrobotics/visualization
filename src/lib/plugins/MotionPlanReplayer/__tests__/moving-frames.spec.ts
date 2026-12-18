import { describe, expect, it } from 'vitest'

import { Pose, PoseInFrame, Transform } from '#lib/buf/common/v1/common_pb.js'
import { Snapshot } from '#lib/buf/draw/v1/snapshot_pb.js'

import { collectMovingFrames } from '../moving-frames'

interface FrameAtStep {
	name: string
	parent: string
	x?: number
	theta?: number
}

function buildStep(frames: FrameAtStep[]): Snapshot {
	return new Snapshot({
		transforms: frames.map(
			({ name, parent, x = 0, theta = 0 }) =>
				new Transform({
					referenceFrame: name,
					poseInObserverFrame: new PoseInFrame({
						referenceFrame: parent,
						pose: new Pose({ x, theta }),
					}),
				})
		),
	})
}

const table = { name: 'table', parent: 'world', x: 500 }

describe('collectMovingFrames', () => {
	it('leaves a frame that holds its pose every step out', () => {
		const steps = [buildStep([table]), buildStep([table])]

		expect(collectMovingFrames(steps)).toEqual(new Set())
	})

	it('includes a frame whose pose changes against its parent', () => {
		const steps = [
			buildStep([table, { name: 'shoulder', parent: 'world', theta: 0 }]),
			buildStep([table, { name: 'shoulder', parent: 'world', theta: 45 }]),
		]

		expect(collectMovingFrames(steps)).toEqual(new Set(['shoulder']))
	})

	it('includes a frame carried by a moving parent though its own pose holds', () => {
		const gripper = { name: 'gripper', parent: 'wrist', x: 100 }
		const steps = [
			buildStep([{ name: 'wrist', parent: 'world', theta: 0 }, gripper]),
			buildStep([{ name: 'wrist', parent: 'world', theta: 90 }, gripper]),
		]

		expect(collectMovingFrames(steps)).toEqual(new Set(['wrist', 'gripper']))
	})

	it('includes a frame missing from a later step', () => {
		const steps = [buildStep([table]), buildStep([])]

		expect(collectMovingFrames(steps)).toEqual(new Set(['table']))
	})

	it('moves nothing in a single-step plan', () => {
		expect(collectMovingFrames([buildStep([table])])).toEqual(new Set())
	})
})
