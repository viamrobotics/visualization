import type { TrajectoryStep } from '#lib/motion/jointPose.js'

import { createTrajectoryPlayer } from '#lib/motion/trajectoryPlayer.svelte.js'

import type { PreviewDetail, TrajectoryDrawing } from '../../useTrajectoryDrawing.svelte'

/**
 * Stands in for `useTrajectoryDrawing` without a koota world or kinematics: every plan draws, one
 * played frame per waypoint, and the player is the real one so a scrubber can step it.
 */
export const useFakeTrajectoryDrawing = (): TrajectoryDrawing => {
	// Raw: replaced wholesale, never mutated.
	let trajectory = $state.raw<TrajectoryStep[]>([])
	let detail = $state<PreviewDetail>('waypoints')

	const player = createTrajectoryPlayer({
		totalSteps: () => trajectory.length,
		onStep: () => true,
	})

	return {
		get trajectory() {
			return trajectory
		},
		get waypointIndices() {
			return trajectory.map((_step, index) => index)
		},
		get detail() {
			return detail
		},
		set detail(next: PreviewDetail) {
			detail = next
		},
		player,
		draw: (planned) => {
			trajectory = planned
			player.reset()
			return undefined
		},
		clear: () => {
			trajectory = []
			player.reset()
		},
	}
}
