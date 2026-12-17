import { Matrix4 } from 'three'

import type { FrameDescriptor } from './frameDescriptors'

import { descriptorLocalPose, type TrajectoryStep } from './jointPose'

const WORLD = 'world'

const localMatrix = new Matrix4()

/**
 * A frame's world pose at `stepInputs`, in meters: each descriptor's local pose composed up its
 * parent chain to `world`, the walk RDK's `FrameSystem.Transform` makes. A parent with no
 * descriptor ends the walk as if it were `world`, where RDK would error instead.
 *
 * @param out Written and returned. Pass a scratch matrix to avoid allocating per call.
 */
export const computeFrameWorldMatrix = (
	descriptorsByName: ReadonlyMap<string, FrameDescriptor>,
	frameName: string,
	stepInputs: TrajectoryStep,
	out = new Matrix4()
): Matrix4 => {
	out.identity()

	const visited = new Set<string>()
	let name = frameName
	while (name !== WORLD && !visited.has(name)) {
		const descriptor = descriptorsByName.get(name)
		if (!descriptor) break

		visited.add(name)
		descriptorLocalPose(descriptor, stepInputs).toMatrix4(localMatrix)
		out.premultiply(localMatrix)
		name = descriptor.parent
	}

	return out
}
