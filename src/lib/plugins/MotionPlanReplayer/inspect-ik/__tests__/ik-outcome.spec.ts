import { describe, expect, it } from 'vitest'

import type { IKSolution } from '../parse-ik-solutions'

import {
	buildEmptyOutcomeCounts,
	classifyIKOutcome,
	findCollisionPair,
	formatOutcomeHeadline,
	formatOutcomeSentence,
} from '../ik-outcome'

const COLLISION = 'obstacle constraint: violation between arm:wrist and table geometries'
const ROBOT_COLLISION = 'robot constraint: violation between arm:wrist and gantry:base geometries'
const SELF_COLLISION =
	'self-collision constraint: violation between arm:wrist and arm:upper_arm geometries'

function buildSolution(overrides: Partial<IKSolution>): IKSolution {
	return {
		cost: 1,
		configuration: { arm: [0, 0] },
		configurationValid: true,
		checkpathValid: true,
		error: undefined,
		firstError: undefined,
		lastGoodInputs: undefined,
		...overrides,
	}
}

describe('findCollisionPair', () => {
	it("reads the pair out of RDK's wrapped collision message", () => {
		expect(findCollisionPair(COLLISION)).toEqual({ first: 'arm:wrist', second: 'table' })
	})

	it('finds nothing in a constraint message', () => {
		expect(findCollisionPair('orientation constraint violated')).toBeUndefined()
		expect(findCollisionPair(undefined)).toBeUndefined()
	})
})

describe('classifyIKOutcome', () => {
	it.each([
		{ name: 'every check passes', overrides: {}, outcome: 'successful' },
		{
			name: 'the path check reports a colliding pair',
			overrides: { checkpathValid: false, firstError: COLLISION },
			outcome: 'mid-path-collision',
		},
		{
			name: 'the path check fails without a pair',
			overrides: { checkpathValid: false, firstError: 'linear constraint violated' },
			outcome: 'constraint-violation',
		},
		{
			name: 'the end pose reports a colliding pair',
			overrides: { configurationValid: false, checkpathValid: false, error: COLLISION },
			outcome: 'end-collision',
		},
		{
			name: 'the end pose hits a stationary part of the machine',
			overrides: { configurationValid: false, checkpathValid: false, error: ROBOT_COLLISION },
			outcome: 'end-collision',
		},
		{
			name: 'the path check reports the arm hitting itself',
			overrides: { checkpathValid: false, firstError: SELF_COLLISION },
			outcome: 'self-collision',
		},
		{
			name: 'the end pose reports the arm hitting itself',
			overrides: { configurationValid: false, checkpathValid: false, error: SELF_COLLISION },
			outcome: 'self-collision',
		},
		{
			name: 'the end pose fails without a pair',
			overrides: { configurationValid: false, checkpathValid: false, error: 'out of bounds' },
			outcome: 'constraint-violation',
		},
		{
			name: 'the solver returned no configuration',
			overrides: { configuration: null, configurationValid: false, checkpathValid: false },
			outcome: 'no-solution',
		},
	] satisfies Array<{ name: string; overrides: Partial<IKSolution>; outcome: string }>)(
		'is $outcome when $name',
		({ overrides, outcome }) => {
			expect(classifyIKOutcome(buildSolution(overrides))).toBe(outcome)
		}
	)
})

describe('formatOutcomeHeadline', () => {
	it('counts the three main outcomes always and the rest only when they happened', () => {
		const counts = {
			...buildEmptyOutcomeCounts(),
			successful: 6,
			'mid-path-collision': 9,
			'end-collision': 3,
		}

		expect(formatOutcomeHeadline(counts, 18)).toBe(
			'18 solutions · 6 successful · 9 direct paths blocked · 3 end collisions'
		)
	})

	it('leads with the distinct count when merging removed duplicate solutions', () => {
		const counts = { ...buildEmptyOutcomeCounts(), successful: 2, 'end-collision': 5 }

		expect(formatOutcomeHeadline(counts, 18)).toBe(
			'7 distinct of 18 solutions · 2 successful · 0 direct paths blocked · 5 end collisions'
		)
	})

	it('counts self-collisions only when they happened', () => {
		const counts = { ...buildEmptyOutcomeCounts(), successful: 1, 'self-collision': 2 }

		expect(formatOutcomeHeadline(counts, 3)).toBe(
			'3 solutions · 1 successful · 0 direct paths blocked · 0 end collisions · 2 self-collisions'
		)
	})

	it('leaves attempts that could not reach the target out of the solution total', () => {
		const counts = { ...buildEmptyOutcomeCounts(), successful: 1, 'no-solution': 2 }

		expect(formatOutcomeHeadline(counts, 1)).toBe(
			"1 solution · 1 successful · 0 direct paths blocked · 0 end collisions · 2 attempts couldn't reach the target"
		)
	})
})

describe('formatOutcomeSentence', () => {
	it('adds nothing for a successful solution, whose outcome name already says it', () => {
		expect(formatOutcomeSentence(buildSolution({}), 'successful')).toBeUndefined()
	})

	it('names the colliding pair', () => {
		const solution = buildSolution({ checkpathValid: false, firstError: COLLISION })

		expect(formatOutcomeSentence(solution, 'mid-path-collision')).toBe(
			'The direct path collides: arm:wrist ↔ table.'
		)
	})

	it('says where the arm hit itself and names the pair', () => {
		const onPath = buildSolution({ checkpathValid: false, firstError: SELF_COLLISION })
		const atEnd = buildSolution({
			configurationValid: false,
			checkpathValid: false,
			error: SELF_COLLISION,
		})

		expect(formatOutcomeSentence(onPath, 'self-collision')).toBe(
			'The direct path makes the arm hit itself: arm:wrist ↔ arm:upper_arm.'
		)
		expect(formatOutcomeSentence(atEnd, 'self-collision')).toBe(
			'The end pose makes the arm hit itself: arm:wrist ↔ arm:upper_arm.'
		)
	})
})
