import { untrack } from 'svelte'

import type { PreviewMove } from './usePreviewMove.svelte'

/** How long the pose fields must sit still before an edit plans. */
export const PLAN_EDIT_DEBOUNCE_MS = 300

interface PlanOnSettleOptions {
	preview: Pick<PreviewMove, 'requestPreview' | 'clear'>
	/** A target is staged and nothing blocks planning it, such as a move already running. */
	canPlan: () => boolean
	/**
	 * Every input the plan is computed from except the target: world state, constraints, service,
	 * frame system. A change replans when `canPlan` holds and no drag is in progress, and clears the
	 * plan otherwise. The first read, at creation, does neither.
	 */
	replanOn: () => unknown
}

interface PlanOnSettle {
	/** A gizmo drag is between its first frame and its release. */
	readonly isDragging: boolean
	/** A gizmo drag frame. Cancels the plan in flight and any pending edit. Never plans. */
	drag: () => void
	/** The gizmo let go. Plans once if `drag` ran since the last settle and `canPlan` holds, otherwise does nothing. */
	release: () => void
	/** A pose field edit. Cancels the plan in flight, then plans after `PLAN_EDIT_DEBOUNCE_MS` of quiet. */
	edit: () => void
	/** Plan now, dropping any pending edit. For a replan the panel asks for, such as after a failed move. */
	replan: () => void
	/** Drop the pending edit and the plan in flight. */
	cancel: () => void
}

/**
 * Plans the staged target whenever it settles: gizmo release, a debounced pose edit, or a change to
 * any other input the plan depends on. Clears its pending timer when the owning component is destroyed.
 */
export const usePlanOnSettle = ({
	preview,
	canPlan,
	replanOn,
}: PlanOnSettleOptions): PlanOnSettle => {
	let isDragging = $state(false)
	let editTimer: ReturnType<typeof setTimeout> | undefined

	const dropEditTimer = () => {
		clearTimeout(editTimer)
		editTimer = undefined
	}

	const planIfPlannable = () => {
		if (canPlan()) {
			void preview.requestPreview()
		} else {
			preview.clear()
		}
	}

	let isFirstReplanRun = true
	$effect(() => {
		replanOn()
		if (isFirstReplanRun) {
			isFirstReplanRun = false
			return
		}
		untrack(() => {
			if (isDragging) return
			dropEditTimer()
			planIfPlannable()
		})
	})

	$effect(() => dropEditTimer)

	return {
		get isDragging() {
			return isDragging
		},
		drag: () => {
			isDragging = true
			dropEditTimer()
			preview.clear()
		},
		release: () => {
			if (!isDragging) return
			isDragging = false
			if (canPlan()) void preview.requestPreview()
		},
		edit: () => {
			preview.clear()
			dropEditTimer()
			editTimer = setTimeout(() => {
				editTimer = undefined
				if (canPlan()) void preview.requestPreview()
			}, PLAN_EDIT_DEBOUNCE_MS)
		},
		replan: () => {
			dropEditTimer()
			void preview.requestPreview()
		},
		cancel: () => {
			dropEditTimer()
			preview.clear()
		},
	}
}
