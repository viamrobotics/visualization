<script lang="ts">
	import type { IKCandidate } from './ik-candidates'

	import { IK_OUTCOME_LABEL } from './ik-outcome'
	import { OUTCOME_STYLE } from './outcome-style'
	import { formatRowMeasure } from './solution-order'
	import { useIKInspection } from './useIKInspection.svelte'

	interface Props {
		candidate: IKCandidate
		/** How many seeds converged on this pose, this solution included. */
		seedCount: number
		/** Marks the outcome on the row, for a list not already grouped by it. */
		isOutcomeShown: boolean
	}

	const { candidate, seedCount, isOutcomeShown }: Props = $props()

	const ik = useIKInspection()

	const isSelected = $derived(candidate.id === ik.selectedCandidate?.id)
	const isRan = $derived(candidate.id === ik.ranCandidateId)
	const measure = $derived(formatRowMeasure(candidate.id, ik.sortMode, ik.rowMeasures))

	function onhover(isHovered: boolean): void {
		if (isHovered) ik.hover(candidate.id)
		else if (ik.hoveredId === candidate.id) ik.hover(null)
	}
</script>

<button
	type="button"
	class={[
		'flex w-full items-center gap-2 rounded px-2 py-1 text-left',
		'hover:bg-ghost-light focus-visible:ring-info-dark focus-visible:ring-1 focus-visible:outline-none',
		isSelected && 'bg-light text-heading font-medium',
	]}
	aria-pressed={isSelected}
	onclick={() => ik.toggleSelected(candidate.id)}
	onpointerenter={() => onhover(true)}
	onpointerleave={() => onhover(false)}
	onfocus={() => onhover(true)}
	onblur={() => onhover(false)}
>
	{#if isOutcomeShown}
		<span
			class={['size-2 shrink-0 rounded-full', OUTCOME_STYLE[candidate.outcome].swatchClass]}
			aria-hidden="true"
		></span>
	{/if}
	<span class="grow">
		Solution {candidate.ordinal}
		{#if isOutcomeShown}
			<span class="sr-only">, {IK_OUTCOME_LABEL[candidate.outcome].single}</span>
		{/if}
		{#if isRan}
			<span class="badge ml-1">Ran</span>
		{/if}
		{#if seedCount > 1}
			<span class="text-subtle-1 ml-1 tabular-nums">
				<span aria-hidden="true">×{seedCount}</span>
				<span class="sr-only">found by {seedCount} seeds</span>
			</span>
		{/if}
	</span>
	{#if measure}
		<span class="text-subtle-1 font-roboto-mono shrink-0 tabular-nums">{measure}</span>
	{/if}
</button>
