/** The scrubber marker for a goal: a dark neutral, since a goal is a place in the plan, not a verdict. */
export const GOAL_MARKER_CLASS = 'bg-gray-9'

/** Where the replay playhead stands among a plan's goals, and where the goal stepper's arrows go. */
export interface GoalNavigation {
	/** The goal the playhead is on, or the one it is moving toward. */
	goalIndex: number
	/** `Goal 2/3` on a goal, `→ Goal 2/3` on the way to it. */
	label: string
	/** The nearest goal before the playhead, or the plan's start when there is none. */
	previousStep: number | undefined
	nextStep: number | undefined
	/** Why there is no next goal to step to. Empty when there is one. */
	nextDisabledReason: string
}

/**
 * The goal stepper's state at `currentStep`.
 *
 * @param goalSteps The waypoint each goal is reached at, `undefined` for one that could not be
 *   located. See `computeGoalSteps`.
 */
export function buildGoalNavigation(
	goalSteps: readonly (number | undefined)[],
	currentStep: number
): GoalNavigation {
	const goalIndex = findCurrentGoalIndex(goalSteps, currentStep)
	const goalNumber = `Goal ${goalIndex + 1}/${goalSteps.length}`

	let previousStep: number | undefined = currentStep > 0 ? 0 : undefined
	let nextStep: number | undefined
	for (const step of goalSteps) {
		if (step === undefined) continue
		if (step < currentStep) previousStep = step
		if (step > currentStep && nextStep === undefined) nextStep = step
	}

	return {
		goalIndex,
		label: goalSteps[goalIndex] === currentStep ? goalNumber : `→ ${goalNumber}`,
		previousStep,
		nextStep,
		nextDisabledReason: nextStep === undefined ? formatNoNextGoal(goalSteps) : '',
	}
}

/**
 * The goal IK inspection opens on for the plan replaying at `currentStep`: the one the playhead is
 * on or moving toward. The first goal for a plan with fewer than two goals.
 */
export function resolveInspectedGoalIndex(
	goalSteps: readonly (number | undefined)[],
	currentStep: number
): number {
	return goalSteps.length > 1 ? buildGoalNavigation(goalSteps, currentStep).goalIndex : 0
}

/** `computeGoalSteps` leaves every goal after a missed one unlocated, so the first gap is the cause. */
function formatNoNextGoal(goalSteps: readonly (number | undefined)[]) {
	const missing = goalSteps.indexOf(undefined)
	return missing === -1
		? 'This is the last goal'
		: `Goal ${missing + 1} was not found along the trajectory`
}

function findCurrentGoalIndex(goalSteps: readonly (number | undefined)[], currentStep: number) {
	const index = goalSteps.findIndex((step) => step === undefined || step >= currentStep)
	return index === -1 ? goalSteps.length - 1 : index
}
