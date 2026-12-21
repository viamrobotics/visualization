/** How the solution list is ordered within each group. */
export type SolutionSortMode = 'travel' | 'cost'

/** What the solution list groups by. Grouping by seed keeps duplicate solutions apart. */
export type SolutionGroupMode = 'outcome' | 'seed'

export const SOLUTION_SORT_MODES: readonly { value: SolutionSortMode; label: string }[] = [
	{ value: 'travel', label: 'Travel' },
	{ value: 'cost', label: 'Cost' },
]

export const SOLUTION_GROUP_MODES: readonly { value: SolutionGroupMode; label: string }[] = [
	{ value: 'outcome', label: 'Outcome' },
	{ value: 'seed', label: 'Seed' },
]

/**
 * Pulls a toggle's info button against its label. prime-controls spaces the two with `gap-2` in a
 * wrapper its `class` prop can't reach, which leaves the icon as far from the label as from the buttons.
 */
export const HINTED_LABEL_CLASS = '[&>span:first-child]:gap-0'

/** What each grouping does, for the Group control's hint. */
export const GROUP_MODE_HINT =
	'Outcome groups solutions by how they fared and merges the ones several seeds found. Seed lists every solution under the seed that found it.'

/** What each sort measures, for the Sort control's hint. */
export const SORT_MODE_HINT =
	"Travel orders by total joint rotation from the start pose. Cost orders by the solver's score, lowest first."

/** A stored sort mode, or `travel` when storage holds anything else. */
export function resolveSortMode(value: unknown): SolutionSortMode {
	return value === 'cost' ? 'cost' : 'travel'
}

/** A stored group mode, or `outcome` when storage holds anything else. */
export function resolveGroupMode(value: unknown): SolutionGroupMode {
	return value === 'seed' ? 'seed' : 'outcome'
}
