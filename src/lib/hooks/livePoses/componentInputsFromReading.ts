import type { FrameDescriptor, JointFrameDescriptor } from '#lib/motion/frameDescriptors.js'

import { armInputsFromJointPositions } from '#lib/motion/armInputsFromJointPositions.js'

/** A component whose inputs the visualizer can read: an arm's joints, or a gantry's axes. */
export type InputComponentKind = 'arm' | 'gantry'

const ownJoints = (descriptors: readonly FrameDescriptor[], component: string) =>
	descriptors.filter(
		(descriptor): descriptor is JointFrameDescriptor =>
			descriptor.kind === 'joint' && descriptor.componentName === component && !descriptor.mimic
	)

/**
 * The RDK inputs, radians and millimeters, for a component's reading: `getJointPositions` for an
 * arm, `getPosition` for a gantry, whose axes are its joints in order.
 *
 * @returns `undefined` when the reading does not fit the component's kinematics: a value count
 * other than its joint count, or a gantry axis that is not a prismatic joint.
 */
export const componentInputsFromReading = (
	descriptors: readonly FrameDescriptor[],
	component: string,
	kind: InputComponentKind,
	values: readonly number[]
): number[] | undefined => {
	const joints = ownJoints(descriptors, component)
	if (joints.length !== values.length) return undefined

	if (kind === 'arm') return armInputsFromJointPositions(descriptors, component, values)

	return joints.every((joint) => joint.motion === 'translational') ? [...values] : undefined
}
