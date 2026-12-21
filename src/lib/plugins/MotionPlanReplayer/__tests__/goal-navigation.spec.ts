import { describe, expect, it } from 'vitest'

import { buildGoalNavigation } from '../goal-navigation'

const GOAL_STEPS = [10, 25, 40]

describe('buildGoalNavigation', () => {
	it.each([
		{ currentStep: 0, goalIndex: 0, label: '→ Goal 1/3' },
		{ currentStep: 10, goalIndex: 0, label: 'Goal 1/3' },
		{ currentStep: 11, goalIndex: 1, label: '→ Goal 2/3' },
		{ currentStep: 40, goalIndex: 2, label: 'Goal 3/3' },
	])(
		'names goal $goalIndex at step $currentStep as "$label"',
		({ currentStep, goalIndex, label }) => {
			expect(buildGoalNavigation(GOAL_STEPS, currentStep)).toMatchObject({ goalIndex, label })
		}
	)

	it.each([
		{ currentStep: 0, previousStep: undefined, nextStep: 10 },
		{ currentStep: 5, previousStep: 0, nextStep: 10 },
		{ currentStep: 25, previousStep: 10, nextStep: 40 },
		{ currentStep: 30, previousStep: 25, nextStep: 40 },
		{ currentStep: 40, previousStep: 25, nextStep: undefined },
	])(
		'steps back to $previousStep and forward to $nextStep from step $currentStep',
		({ currentStep, previousStep, nextStep }) => {
			expect(buildGoalNavigation(GOAL_STEPS, currentStep)).toMatchObject({ previousStep, nextStep })
		}
	)

	it('heads for a goal that could not be located and has nowhere to step forward to', () => {
		expect(buildGoalNavigation([10, undefined, undefined], 20)).toEqual({
			goalIndex: 1,
			label: '→ Goal 2/3',
			previousStep: 10,
			nextStep: undefined,
			nextDisabledReason: 'Goal 2 was not found along the trajectory',
		})
	})

	it('says there is no goal after the last one', () => {
		expect(buildGoalNavigation(GOAL_STEPS, 40).nextDisabledReason).toBe('This is the last goal')
	})
})
