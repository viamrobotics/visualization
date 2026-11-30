import type { Matrix4 } from 'three'

import { untrack } from 'svelte'

import type { IkGhostHandle } from './useIkGhost.svelte'
import type { PreviewStatus } from './usePreviewMove.svelte'

/** Which ghost of the arm the scene shows: the IK estimate, the plan's trajectory, or neither. */
type ShownGhost = 'ik' | 'plan' | 'none'

/**
 * `ready` shows the plan. `already-at-goal` shows neither. `idle`, `planning`, and `error` show the
 * IK estimate while a target is staged, and neither otherwise.
 */
export const shownGhost = (status: PreviewStatus, isStaged: boolean): ShownGhost => {
	if (status === 'ready') return 'plan'
	if (status === 'already-at-goal') return 'none'
	return isStaged ? 'ik' : 'none'
}

interface GhostHandoffOptions {
	status: () => PreviewStatus
	/** The staged target in world space, or `undefined` when nothing is staged. */
	target: () => Matrix4 | undefined
	ikGhost: Pick<IkGhostHandle, 'drag' | 'release'>
}

/**
 * Hands the arm ghost between the IK estimate and the plan. Each time `shownGhost` changes value,
 * including its first, a change to `ik` re-solves the IK ghost for the current target, and a change
 * to `plan` or `none` releases it. Drag frames and target edits between changes are the caller's.
 */
export const useGhostHandoff = ({ status, target, ikGhost }: GhostHandoffOptions): void => {
	const shown = $derived(shownGhost(status(), target() !== undefined))

	$effect(() => {
		const current = shown
		// Both calls read and write reactive state, so only `shown` may be a dependency.
		untrack(() => {
			const goal = target()
			if (current === 'ik' && goal) ikGhost.drag(goal)
			else if (current !== 'ik') ikGhost.release()
		})
	})
}
