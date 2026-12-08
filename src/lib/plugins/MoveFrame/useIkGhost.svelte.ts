import type { Matrix4 } from 'three'

import type { FramesContext } from '#lib/hooks/useFrames.svelte.js'
import type { FrameDescriptor } from '#lib/motion/frameDescriptors.js'
import type { IkResidual } from '#lib/motion/ik/solveIk.js'

import { useWorld } from '#lib/ecs/index.js'
import { armInputsFromJointPositions } from '#lib/motion/armInputsFromJointPositions.js'
import { buildFrameDescriptors } from '#lib/motion/frameDescriptors.js'
import { frameSystemToPlanFrames } from '#lib/motion/frameSystemToPlanFrames.js'
import { endFrameOf, jointComponentsAbove } from '#lib/motion/ik/drivingComponent.js'

import { clearIkGhost, createIkGhost, updateIkGhost } from './ikGhost'

interface IkGhostOptions {
	frames: FramesContext
	/** The frame the gizmo moves: an arm, or a frame an arm carries, such as a camera on its tip. */
	frameName: () => string
	/**
	 * The named arm's `GetJointPositions` values: degrees for rotational joints, mm for
	 * translational. Called with the arm that drives `frameName`, which may not be `frameName`.
	 */
	currentPositions: (arm: string) => readonly number[] | undefined
}

export interface IkGhostHandle {
	/** How far the ghost's end effector sits from the last goal. Reset to `undefined` on release. */
	readonly residual: IkResidual | undefined
	readonly isReached: boolean | undefined
	/** Solve for `goal` (world, meters) and pose the ghost. Call on every drag frame. */
	drag: (goal: Matrix4) => void
	/** Drop the ghost and the last solution. */
	release: () => void
}

/**
 * Drives the IK ghost of the arm that moves `frameName` from a gizmo drag. The solve puts
 * `frameName` at the goal, runs on the main thread, and is seeded from the arm's current joints each
 * frame. A frame no arm moves gets no ghost. The ghost is destroyed with the owning component.
 */
export const useIkGhost = ({
	frames,
	frameName,
	currentPositions,
}: IkGhostOptions): IkGhostHandle => {
	const world = useWorld()
	const ghost = createIkGhost()

	let residual = $state.raw<IkResidual>()
	let isReached = $state<boolean>()

	// Rebuilt only when the frame system is replaced, never per drag frame.
	let builtFrom: FramesContext['parts'] | undefined
	let descriptors: FrameDescriptor[] = []

	const release = () => {
		clearIkGhost(ghost)
		residual = undefined
		isReached = undefined
	}

	const descriptorsFor = (parts: FramesContext['parts']): FrameDescriptor[] => {
		if (builtFrom === parts) return descriptors

		// The twins were spawned from the old frame system and cannot be reposed into the new one.
		clearIkGhost(ghost)
		descriptors = buildFrameDescriptors(frameSystemToPlanFrames(parts))
		builtFrom = parts
		return descriptors
	}

	const drag = (goal: Matrix4) => {
		const frameDescriptors = descriptorsFor(frames.parts)
		const endFrame = endFrameOf(frameDescriptors, frameName())
		if (endFrame === undefined) return release()

		// The nearest component above the moved frame that reports joint positions is the arm to
		// solve. A gripper's own joints sit closer, but no arm client reads them, so they stay fixed.
		const armName = jointComponentsAbove(frameDescriptors, endFrame).find(
			(component) => currentPositions(component) !== undefined
		)
		const positions = armName === undefined ? undefined : currentPositions(armName)
		if (armName === undefined || positions === undefined) return release()

		const currentJoints = armInputsFromJointPositions(frameDescriptors, armName, positions)
		if (currentJoints === undefined) return release()

		const source = { descriptors: frameDescriptors, arm: armName, endFrame, currentJoints }
		const result = updateIkGhost(world, ghost, source, goal)
		if (result === undefined) return release()

		residual = result.residual
		isReached = result.reached
	}

	$effect(() => () => clearIkGhost(ghost))

	return {
		get residual() {
			return residual
		},
		get isReached() {
			return isReached
		},
		drag,
		release,
	}
}
