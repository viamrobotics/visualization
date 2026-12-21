import { describe, expect, it } from 'vitest'

import { Pose } from '#lib/math/index.js'

import type { PlanGoal, PlanGoals } from '../../plan-goals'

import { buildGoalChoice, buildGoalSegment, collectGoalBlockers } from '../goal-segments'

const POSE_GOAL: PlanGoal = {
	poses: { arm: { referenceFrame: 'world', pose: new Pose(100) } },
	configuration: undefined,
}
const JOINT_GOAL: PlanGoal = { poses: undefined, configuration: { arm: [1] } }
const PLAN_START = { arm: [0], gripper: [5] }

function buildPlan(goals: PlanGoal[], armValues: number[]): PlanGoals {
	return {
		goals,
		trajectory: armValues.map((value) => ({ arm: [value] })),
		path: [],
		isPositionOnly: false,
	}
}

describe('collectGoalBlockers', () => {
	it('lets every pose goal with a known start be inspected', () => {
		const plan = buildPlan([POSE_GOAL, POSE_GOAL], [0, 1, 2])

		expect(collectGoalBlockers(plan, [1, 2])).toEqual([undefined, undefined])
	})

	it('blocks a goal given as joint positions', () => {
		const plan = buildPlan([POSE_GOAL, JOINT_GOAL], [0, 1, 2])

		expect(collectGoalBlockers(plan, [1, 2])).toEqual([
			undefined,
			'Goal 2 has no pose to solve for',
		])
	})

	it('blocks a goal whose previous goal was not found, since its start is unknown', () => {
		const plan = buildPlan([POSE_GOAL, POSE_GOAL], [0, 1, 2])

		expect(collectGoalBlockers(plan, [undefined, undefined])).toEqual([
			undefined,
			'Goal 2 has no known start: goal 1 was not found along the trajectory',
		])
	})
})

describe('buildGoalSegment', () => {
	const plan = buildPlan([POSE_GOAL, POSE_GOAL, POSE_GOAL], [0, 10, 20, 30, 40])

	it('starts the first goal at the plan start and ends it where the goal was reached', () => {
		expect(buildGoalSegment(plan, [1, 3, 4], 0, PLAN_START)).toEqual({
			startConfiguration: PLAN_START,
			trajectory: [{ arm: [0] }, { arm: [10] }],
		})
	})

	it('starts a later goal where the previous goal was reached, keeping frames the waypoint lacks', () => {
		expect(buildGoalSegment(plan, [1, 3, 4], 1, PLAN_START)).toEqual({
			startConfiguration: { arm: [10], gripper: [5] },
			trajectory: [{ arm: [10] }, { arm: [20] }, { arm: [30] }],
		})
	})

	it('runs the last goal to the end of the trajectory when its goal was not located', () => {
		const singleGoal = buildPlan([POSE_GOAL], [0, 10, 20])

		expect(buildGoalSegment(singleGoal, [undefined], 0, PLAN_START).trajectory).toEqual([
			{ arm: [0] },
			{ arm: [10] },
			{ arm: [20] },
		])
	})

	it('has no route for a goal before the last that was not located', () => {
		expect(buildGoalSegment(plan, [1, undefined, undefined], 1, PLAN_START).trajectory).toEqual([])
	})
})

describe('buildGoalChoice', () => {
	it('steps to the nearest inspectable goal on each side, skipping blocked ones', () => {
		expect(buildGoalChoice([undefined, 'blocked', undefined, undefined], 2)).toEqual({
			label: 'Goal 3/4',
			previousIndex: 0,
			nextIndex: 3,
			nextDisabledReason: '',
		})
	})

	it('explains a blocked next goal with its blocker', () => {
		expect(buildGoalChoice([undefined, 'Goal 2 has no pose to solve for'], 0)).toMatchObject({
			nextIndex: undefined,
			nextDisabledReason: 'Goal 2 has no pose to solve for',
		})
	})

	it('says there is no goal after the last one', () => {
		expect(buildGoalChoice([undefined, undefined], 1).nextDisabledReason).toBe(
			'This is the last goal'
		)
	})
})
