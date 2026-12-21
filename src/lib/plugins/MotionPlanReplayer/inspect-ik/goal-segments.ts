import type { PlanGoals } from '../plan-goals'

/** The stretch of a plan that IK inspection solves one goal over. */
export interface GoalSegment {
	/**
	 * Joint positions the segment starts from: the plan's start for the first goal, where the plan
	 * reached the previous goal for a later one.
	 */
	startConfiguration: Record<string, number[]>
	/** The waypoints the plan took to this goal, from the segment's start. Empty when unknown. */
	trajectory: Record<string, number[]>[]
}

/** The goal stepper's state in IK inspection, which moves between goals rather than steps. */
export interface GoalChoice {
	/** `Goal 2/3`. */
	label: string
	previousIndex: number | undefined
	nextIndex: number | undefined
	/** Why there is no next goal to inspect. Empty when there is one. */
	nextDisabledReason: string
}

/**
 * For each goal, why IK inspection cannot solve it, or `undefined` when it can. A goal needs poses
 * to solve for, and a start: the waypoint where the plan reached the goal before it.
 */
export function collectGoalBlockers(
	plan: PlanGoals,
	goalSteps: readonly (number | undefined)[]
): (string | undefined)[] {
	return plan.goals.map((goal, index) => {
		if (!goal.poses || Object.keys(goal.poses).length === 0) {
			return `Goal ${index + 1} has no pose to solve for`
		}
		if (index > 0 && goalSteps[index - 1] === undefined) {
			return `Goal ${index + 1} has no known start: goal ${index} was not found along the trajectory`
		}
		return undefined
	})
}

/**
 * The segment for the goal at `goalIndex`. The last goal's segment runs to the end of the trajectory
 * even when its goal could not be located there, so a single-goal plan always keeps its whole route.
 *
 * @param planStart The request's `start_state` configuration.
 */
export function buildGoalSegment(
	plan: PlanGoals,
	goalSteps: readonly (number | undefined)[],
	goalIndex: number,
	planStart: Record<string, number[]>
): GoalSegment {
	const startStep = goalIndex === 0 ? 0 : goalSteps[goalIndex - 1]
	const isLastGoal = goalIndex >= plan.goals.length - 1
	const endStep = goalSteps[goalIndex] ?? (isLastGoal ? plan.trajectory.length - 1 : undefined)
	const startWaypoint = startStep === undefined || goalIndex === 0 ? {} : plan.trajectory[startStep]

	return {
		startConfiguration: { ...planStart, ...startWaypoint },
		trajectory:
			startStep === undefined || endStep === undefined
				? []
				: plan.trajectory.slice(startStep, endStep + 1),
	}
}

/** The stepper's arrows skip goals that cannot be inspected. */
export function buildGoalChoice(
	blockers: readonly (string | undefined)[],
	goalIndex: number
): GoalChoice {
	const previousIndex = blockers.findLastIndex(
		(blocker, index) => index < goalIndex && blocker === undefined
	)
	const nextIndex = blockers.findIndex(
		(blocker, index) => index > goalIndex && blocker === undefined
	)

	return {
		label: `Goal ${goalIndex + 1}/${blockers.length}`,
		previousIndex: previousIndex === -1 ? undefined : previousIndex,
		nextIndex: nextIndex === -1 ? undefined : nextIndex,
		nextDisabledReason:
			nextIndex === -1 ? (blockers[goalIndex + 1] ?? 'This is the last goal') : '',
	}
}
