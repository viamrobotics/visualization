import type { IKSolution } from './parse-ik-solutions'

/**
 * What happened to one IK solution, in the words the panel shows. A collision and a constraint
 * violation are told apart by RDK's error text, since the solution carries no flag for it.
 */
export type IKOutcome =
	'successful' | 'mid-path-collision' | 'end-collision' | 'constraint-violation' | 'no-solution'

/** Headline and group order: what worked, then failures from the most to the least actionable. */
export const IK_OUTCOME_ORDER: readonly IKOutcome[] = [
	'successful',
	'mid-path-collision',
	'end-collision',
	'constraint-violation',
	'no-solution',
]

/** Outcomes the headline counts even at zero. The others appear only when they happened. */
const ALWAYS_COUNTED: ReadonlySet<IKOutcome> = new Set([
	'successful',
	'mid-path-collision',
	'end-collision',
])

/** What each outcome means, one plain sentence per group for its info tooltip. */
export const IK_OUTCOME_HINT: Record<IKOutcome, string> = {
	successful: 'The arm can reach this pose without hitting anything.',
	'mid-path-collision': 'The end pose is fine, but the direct path to it collides with something.',
	'end-collision': 'The end pose itself collides with something.',
	'constraint-violation':
		'The end pose or the direct path breaks a constraint, such as orientation, without colliding.',
	'no-solution': 'These attempts ended without an arm pose that reaches the target.',
}

/** `group` heads a list, `single` names one solution, and `one`/`many` read after a count. */
export const IK_OUTCOME_LABEL: Record<
	IKOutcome,
	{ group: string; single: string; one: string; many: string }
> = {
	successful: { group: 'Successful', single: 'Successful', one: 'successful', many: 'successful' },
	'mid-path-collision': {
		group: 'Direct path blocked',
		single: 'Direct path blocked',
		one: 'direct path blocked',
		many: 'direct paths blocked',
	},
	'end-collision': {
		group: 'End collisions',
		single: 'End collision',
		one: 'end collision',
		many: 'end collisions',
	},
	'constraint-violation': {
		group: 'Constraint violations',
		single: 'Constraint violation',
		one: 'constraint violation',
		many: 'constraint violations',
	},
	'no-solution': {
		group: "Couldn't reach target",
		single: "Couldn't reach target",
		one: "attempt couldn't reach the target",
		many: "attempts couldn't reach the target",
	},
}

/**
 * RDK's collision constraints report the first colliding pair as
 * `violation between <a> and <b> geometries` (`motionplan/constraint_checker.go`). The message
 * may arrive wrapped in a constraint description, so the pattern is not anchored.
 */
const COLLISION_PATTERN = /violation between (.+?) and (.+?) geometries/

export interface CollisionPair {
	first: string
	second: string
}

export type IKOutcomeCounts = Record<IKOutcome, number>

export function findCollisionPair(message: string | undefined): CollisionPair | undefined {
	const match = message ? COLLISION_PATTERN.exec(message) : null
	if (!match?.[1] || !match[2]) return undefined
	return { first: match[1], second: match[2] }
}

export function formatCollisionPair(pair: CollisionPair): string {
	return `${pair.first} ↔ ${pair.second}`
}

/**
 * The message that explains a failed solution: the end pose's own error when the pose is
 * rejected, otherwise the path check's first error.
 */
export function findFailureMessage(solution: IKSolution): string | undefined {
	return solution.configurationValid ? solution.firstError : solution.error
}

export function classifyIKOutcome(solution: IKSolution): IKOutcome {
	if (solution.configuration === null) return 'no-solution'

	const isCollision = findCollisionPair(findFailureMessage(solution)) !== undefined
	if (!solution.configurationValid) return isCollision ? 'end-collision' : 'constraint-violation'
	if (!solution.checkpathValid) return isCollision ? 'mid-path-collision' : 'constraint-violation'
	return 'successful'
}

export function buildEmptyOutcomeCounts(): IKOutcomeCounts {
	return {
		successful: 0,
		'mid-path-collision': 0,
		'end-collision': 0,
		'constraint-violation': 0,
		'no-solution': 0,
	}
}

/**
 * For example `18 solutions · 6 successful · 9 direct paths blocked · 3 end collisions`. An attempt
 * that couldn't reach the target is not a solution, so it is left out of the total and counted on its own.
 *
 * @param counts Distinct solutions per outcome, after merging the ones seeds converged on together.
 * @param foundTotal Every solution the solver returned before merging. When merging removed some,
 *   the headline leads with `7 distinct of 18 solutions`.
 */
export function formatOutcomeHeadline(counts: IKOutcomeCounts, foundTotal: number): string {
	let total = 0
	for (const outcome of IK_OUTCOME_ORDER) {
		if (outcome !== 'no-solution') total += counts[outcome]
	}
	const parts = [
		total === foundTotal
			? `${total} ${total === 1 ? 'solution' : 'solutions'}`
			: `${total} distinct of ${foundTotal} solutions`,
	]

	for (const outcome of IK_OUTCOME_ORDER) {
		const count = counts[outcome]
		if (count === 0 && !ALWAYS_COUNTED.has(outcome)) continue
		const label = IK_OUTCOME_LABEL[outcome]
		parts.push(`${count} ${count === 1 ? label.one : label.many}`)
	}

	return parts.join(' · ')
}

/**
 * One sentence on what went wrong, naming the colliding pair when there is one. `undefined` for a
 * successful solution, which its outcome's name already describes.
 */
export function formatOutcomeSentence(
	solution: IKSolution,
	outcome: IKOutcome
): string | undefined {
	const pair = findCollisionPair(findFailureMessage(solution))
	const collision = pair ? `: ${formatCollisionPair(pair)}` : ''

	switch (outcome) {
		case 'successful': {
			return undefined
		}
		case 'mid-path-collision': {
			return `The direct path collides${collision}.`
		}
		case 'end-collision': {
			return `The end pose itself collides${collision}.`
		}
		case 'constraint-violation': {
			return solution.configurationValid
				? 'The direct path breaks a constraint.'
				: 'The end pose breaks a constraint.'
		}
		case 'no-solution': {
			return 'This attempt ended without an arm pose that reaches the target.'
		}
		default: {
			const unhandled: never = outcome
			return unhandled
		}
	}
}
