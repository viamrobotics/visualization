import type { robotApi } from '@viamrobotics/sdk'

import { Matrix4 } from 'three'

import type { FrameDescriptor } from '#lib/motion/frameDescriptors.js'
import type { TrajectoryStep } from '#lib/motion/jointPose.js'

import { partKinematicsJson } from '#lib/kinematicModelJson.js'
import { internalFrameName } from '#lib/kinematicsFrames.js'
import { buildFrameDescriptors } from '#lib/motion/frameDescriptors.js'
import { frameSystemToPlanFrames } from '#lib/motion/frameSystemToPlanFrames.js'
import { descriptorLocalPose } from '#lib/motion/jointPose.js'

const WORLD = 'world'

/** A machine's frame system as descriptors, ready to pose any frame against any other. */
export interface LiveFrameModel {
	descriptors: readonly FrameDescriptor[]
	byName: ReadonlyMap<string, FrameDescriptor>
	/**
	 * Parts that carry kinematics the descriptors could not model, such as a DH arm. Their bare
	 * name sits at identity, where RDK puts it at the model's forward kinematics.
	 */
	unmodeledParts: ReadonlySet<string>
}

/**
 * How one frame is posed relative to another. `childPath` and `parentPath` run from their common
 * ancestor down, and `components` names every component with a joint on either path.
 */
export type FramePairPosing =
	| { kind: 'unexplained' }
	| {
			kind: 'explained'
			components: ReadonlySet<string>
			childPath: readonly FrameDescriptor[]
			parentPath: readonly FrameDescriptor[]
	  }

/** A frame pair whose path the frame system explains, so the client can pose it. */
export type ExplainedPosing = Extract<FramePairPosing, { kind: 'explained' }>

const UNEXPLAINED: FramePairPosing = { kind: 'unexplained' }

const hasModelDescriptors = (descriptors: FrameDescriptor[], part: string): boolean => {
	const prefix = internalFrameName(part, '')
	return descriptors.some((descriptor) => descriptor.name.startsWith(prefix))
}

const partHasKinematics = (part: robotApi.FrameSystemConfig): boolean => {
	try {
		return partKinematicsJson(part) !== undefined
	} catch {
		// `frameSystemToPlanFrames` drops a part whose kinematics cannot be read, so its frames
		// have no descriptors and are unexplained already.
		return false
	}
}

export const buildLiveFrameModel = (parts: robotApi.FrameSystemConfig[]): LiveFrameModel => {
	const descriptors = buildFrameDescriptors(frameSystemToPlanFrames(parts))
	const unmodeledParts = new Set<string>()

	for (const part of parts) {
		const name = part.frame?.referenceFrame
		if (name && partHasKinematics(part) && !hasModelDescriptors(descriptors, name)) {
			unmodeledParts.add(name)
		}
	}

	return {
		descriptors,
		byName: new Map(descriptors.map((descriptor) => [descriptor.name, descriptor])),
		unmodeledParts,
	}
}

/** The frame and each ancestor up to the world, exclusive, or `undefined` if any is missing. */
const ancestry = (model: LiveFrameModel, name: string): string[] | undefined => {
	const chain: string[] = []
	for (let current = name; current !== WORLD;) {
		const descriptor = model.byName.get(current)
		// A parent cycle would never reach the world. No chain is longer than the frame count.
		if (!descriptor || chain.length > model.byName.size) return undefined
		chain.push(current)
		current = descriptor.parent
	}
	return chain
}

/**
 * Explains `name`'s pose in `parent` from the frame system alone, or reports that it can't.
 * A frame is unexplained when either frame, or a frame between them, has no descriptor, or
 * when the path crosses a part the descriptors could not model.
 */
export const framePairPosing = (
	model: LiveFrameModel,
	name: string,
	parent: string
): FramePairPosing => {
	const childChain = ancestry(model, name)
	const parentChain = parent === WORLD ? [] : ancestry(model, parent)
	if (!childChain || !parentChain) return UNEXPLAINED

	const parentAncestors = new Set(parentChain)
	const commonIndex = childChain.findIndex((frame) => parentAncestors.has(frame))
	const childBelow = commonIndex === -1 ? childChain : childChain.slice(0, commonIndex)
	const parentBelow =
		commonIndex === -1
			? parentChain
			: parentChain.slice(0, parentChain.indexOf(childChain[commonIndex]))

	const toDescriptors = (chain: string[]) =>
		chain.toReversed().map((frame) => model.byName.get(frame)!)
	const childPath = toDescriptors(childBelow)
	const parentPath = toDescriptors(parentBelow)
	const path = [...childPath, ...parentPath]

	if (path.some((descriptor) => model.unmodeledParts.has(descriptor.name))) return UNEXPLAINED

	const components = new Set(
		path.flatMap((descriptor) => (descriptor.kind === 'joint' ? [descriptor.componentName] : []))
	)

	return { kind: 'explained', components, childPath, parentPath }
}

const chainMatrix = (path: readonly FrameDescriptor[], inputs: TrajectoryStep): Matrix4 => {
	const matrix = new Matrix4()
	for (const descriptor of path) {
		matrix.multiply(descriptorLocalPose(descriptor, inputs).toMatrix4())
	}
	return matrix
}

/**
 * The child's pose in its parent at `inputs`: `inverse(parent) × child`, both composed down from
 * their common ancestor. A column missing from `inputs` reads as zero.
 */
export const relativeFrameMatrix = (
	posing: Extract<FramePairPosing, { kind: 'explained' }>,
	inputs: TrajectoryStep
): Matrix4 =>
	chainMatrix(posing.parentPath, inputs).invert().multiply(chainMatrix(posing.childPath, inputs))
