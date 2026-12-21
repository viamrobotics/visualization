import { describe, expect, it } from 'vitest'

import { Pose } from '#lib/math/index.js'

import type { FramePoses, PlanGoal, PlanGoals } from '../plan-goals'

import { computeGoalSteps } from '../goal-steps'

function buildWorldPose(x: number, theta = 0): FramePoses[string] {
	return { referenceFrame: 'world', pose: new Pose(x, 0, 0, 0, 0, 1, theta) }
}

function buildPoseGoal(x: number, theta = 0): PlanGoal {
	return { poses: { arm: buildWorldPose(x, theta) }, configuration: undefined }
}

function buildPlan(
	armXs: number[],
	goals: PlanGoal[],
	overrides: Partial<PlanGoals> = {}
): PlanGoals {
	return {
		goals,
		trajectory: armXs.map((x) => ({ arm: [x] })),
		path: armXs.map((x) => ({ arm: buildWorldPose(x) })),
		isPositionOnly: false,
		...overrides,
	}
}

describe('computeGoalSteps', () => {
	it('finds each goal at the first matching waypoint after the previous goal', () => {
		const plan = buildPlan(
			[0, 100, 50, 0, 200],
			[buildPoseGoal(100), buildPoseGoal(0), buildPoseGoal(200)]
		)

		expect(computeGoalSteps(plan)).toEqual([1, 3, 4])
	})

	it.each([
		{ name: 'within 1 mm', armX: 100.9, expected: [1] },
		{ name: 'more than 1 mm away', armX: 101.5, expected: [undefined] },
	])('reaches a goal $name of the waypoint', ({ armX, expected }) => {
		const plan = buildPlan([0, armX], [buildPoseGoal(100)])

		expect(computeGoalSteps(plan)).toEqual(expected)
	})

	it('misses a goal whose orientation is more than 1° off', () => {
		const plan = buildPlan([0, 100], [buildPoseGoal(100, 5)])

		expect(computeGoalSteps(plan)).toEqual([undefined])
	})

	it('ignores orientation for a position-only plan', () => {
		const plan = buildPlan([0, 100], [buildPoseGoal(100, 5)], { isPositionOnly: true })

		expect(computeGoalSteps(plan)).toEqual([1])
	})

	it('places a goal in another frame through that frame’s pose at the waypoint', () => {
		const goal: PlanGoal = {
			poses: { arm: { referenceFrame: 'table', pose: new Pose(20, 0, 0, 0, 0, 1, 0) } },
			configuration: undefined,
		}
		const plan = buildPlan([0, 100], [goal])
		plan.path = plan.path.map((waypoint) => ({ ...waypoint, table: buildWorldPose(80) }))

		expect(computeGoalSteps(plan)).toEqual([1])
	})

	it('matches a joint-position goal against the trajectory', () => {
		const goal: PlanGoal = { poses: undefined, configuration: { arm: [100] } }
		const plan = buildPlan([0, 100], [goal])

		expect(computeGoalSteps(plan)).toEqual([1])
	})

	it('cannot locate a goal with neither poses nor joint positions', () => {
		const plan = buildPlan([0, 100], [{ poses: undefined, configuration: undefined }])

		expect(computeGoalSteps(plan)).toEqual([undefined])
	})

	it('leaves every goal after a missed one unlocated, since its segment has no known start', () => {
		const plan = buildPlan([0, 100, 200], [buildPoseGoal(999), buildPoseGoal(200)])

		expect(computeGoalSteps(plan)).toEqual([undefined, undefined])
	})

	it('cannot locate a pose goal in a plan file without a path', () => {
		const plan = buildPlan([0, 100], [buildPoseGoal(100)], { path: [] })

		expect(computeGoalSteps(plan)).toEqual([undefined])
	})
})
