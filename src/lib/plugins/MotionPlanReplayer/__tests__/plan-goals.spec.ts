import { describe, expect, it } from 'vitest'

import { computeGoalSteps } from '../goal-steps'
import { readPlanGoals } from '../plan-goals'
import saladPlan from './__fixtures__/salad-plan.json?raw'
import saladThreeGoalsPlan from './__fixtures__/salad-three-goals-plan.json?raw'

describe('readPlanGoals', () => {
	it('reads the goals, trajectory and path of a captured plan', () => {
		const plan = readPlanGoals(saladPlan)

		expect(plan.goals.map((goal) => Object.keys(goal.poses ?? {}))).toEqual([['right-arm']])
		expect(plan.trajectory).toHaveLength(52)
		expect(plan.path).toHaveLength(52)
		expect(plan.isPositionOnly).toBe(false)
	})

	it('locates a captured plan’s goal at its last waypoint', () => {
		expect(computeGoalSteps(readPlanGoals(saladPlan))).toEqual([51])
	})

	it('locates each goal of a plan RDK planned through three goals', () => {
		expect(computeGoalSteps(readPlanGoals(saladThreeGoalsPlan))).toEqual([17, 34, 51])
	})

	it('reports no goals for content that is not a plan', () => {
		expect(readPlanGoals('not json')).toEqual({
			goals: [],
			trajectory: [],
			path: [],
			isPositionOnly: false,
		})
	})
})
