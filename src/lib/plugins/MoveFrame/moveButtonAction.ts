import type { PreviewStatus } from './usePreviewMove.svelte'

/**
 * What the one Move button does on click. `run-drawn-plan` runs the drawn plan through `execute`.
 * `plan-and-move` calls the motion service's `Move`, which plans server-side and moves.
 */
type MoveButtonAction = 'run-drawn-plan' | 'plan-and-move' | 'disabled'

export interface MoveButtonState {
	status: PreviewStatus
	isStaged: boolean
	/** A move is running, from this panel or another one. */
	isMoving: boolean
	/** A motion client and service are both available. */
	canCommand: boolean
}

interface MoveButtonChoice {
	action: MoveButtonAction
	/** The line under the button: which action a click takes, or why it is disabled. */
	line: string
}

/**
 * Picks the Move button's action from the plan's state. Precedence, first match wins: a running
 * move, no motion client, no staged target, and `already-at-goal` disable it. `ready` runs the drawn
 * plan. `idle`, `planning`, and `error` plan and move on the machine.
 */
export const moveButtonAction = ({
	status,
	isStaged,
	isMoving,
	canCommand,
}: MoveButtonState): MoveButtonChoice => {
	if (isMoving) return { action: 'disabled', line: 'A move is running.' }
	if (!canCommand) return { action: 'disabled', line: 'No motion service is connected.' }
	if (!isStaged) {
		return { action: 'disabled', line: 'Drag the gizmo or edit the pose to stage a target.' }
	}
	if (status === 'already-at-goal') return { action: 'disabled', line: 'Already at the target.' }
	if (status === 'ready') return { action: 'run-drawn-plan', line: 'Runs the drawn path.' }
	return {
		action: 'plan-and-move',
		line: 'Plans on the machine and moves. The path is not shown first.',
	}
}
