import type { IKCandidate } from './ik-candidates'
import type { SolutionSortMode } from './list-view'

import { compareJointTravel, formatJointTravel, type JointTravel } from './joint-travel'
import { isScored } from './parse-ik-solutions'

/** Decimal places a cost is shown with, enough to tell close solver scores apart. */
const COST_DIGITS = 4

/** What a list row needs to be ordered and labeled. */
export interface RowMeasures {
	travel: ReadonlyMap<string, JointTravel>
	/** The row's cost: the lowest scored cost among the solutions it stands for. */
	cost: ReadonlyMap<string, number | undefined>
}

/** The lowest scored cost among `members`, or `undefined` when none was scored. */
export function computeLowestCost(members: IKCandidate[]): number | undefined {
	let lowest: number | undefined
	for (const member of members) {
		const { cost } = member.solution
		if (isScored(cost) && (lowest === undefined || cost < lowest)) lowest = cost
	}
	return lowest
}

/**
 * Orders two rows by `mode`, then by solution number. The solution that ran always leads, and a
 * row without the measure sorts after every row with one.
 */
export function compareRows(
	a: IKCandidate,
	b: IKCandidate,
	mode: SolutionSortMode,
	measures: RowMeasures,
	ranId: string | null
): number {
	if (a.id === ranId) return -1
	if (b.id === ranId) return 1
	return compareMeasure(a.id, b.id, mode, measures) || a.ordinal - b.ordinal
}

/** The row's value for `mode`: joint travel such as `0.8 rad`, or a cost such as `0.1234`. */
export function formatRowMeasure(
	id: string,
	mode: SolutionSortMode,
	measures: RowMeasures
): string | undefined {
	if (mode === 'cost') {
		const cost = measures.cost.get(id)
		return cost === undefined ? 'unscored' : cost.toFixed(COST_DIGITS)
	}
	const travel = measures.travel.get(id)
	return travel && formatJointTravel(travel)
}

function compareMeasure(
	aId: string,
	bId: string,
	mode: SolutionSortMode,
	measures: RowMeasures
): number {
	if (mode === 'cost') {
		const left = measures.cost.get(aId)
		const right = measures.cost.get(bId)
		if (left === undefined || right === undefined)
			return Number(left === undefined) - Number(right === undefined)
		return left - right
	}
	const left = measures.travel.get(aId)
	const right = measures.travel.get(bId)
	if (!left || !right) return Number(!left) - Number(!right)
	return compareJointTravel(left, right)
}
