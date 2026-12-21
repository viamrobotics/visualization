<script lang="ts">
	import type { IKCandidate } from './ik-candidates'
	import type { JointTravel } from './joint-travel'

	import { formatJointTravel } from './joint-travel'

	interface Props {
		candidate: IKCandidate
		travel: JointTravel | undefined
		isSelected: boolean
		/** The plan moved to this solution. */
		isRan: boolean
		/** How many seeds converged on this pose, this solution included. */
		seedCount: number
		onselect: () => void
		onhover: (isHovered: boolean) => void
	}

	const { candidate, travel, isSelected, isRan, seedCount, onselect, onhover }: Props = $props()
</script>

<button
	type="button"
	class={[
		'flex w-full items-center gap-2 rounded px-2 py-1 text-left',
		'hover:bg-ghost-light focus-visible:ring-info-dark focus-visible:ring-1 focus-visible:outline-none',
		isSelected && 'bg-light text-heading font-medium',
	]}
	aria-pressed={isSelected}
	onclick={onselect}
	onpointerenter={() => onhover(true)}
	onpointerleave={() => onhover(false)}
	onfocus={() => onhover(true)}
	onblur={() => onhover(false)}
>
	<span class="grow">
		Solution {candidate.ordinal}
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
	{#if travel}
		<span class="text-subtle-1 font-roboto-mono shrink-0 tabular-nums">
			{formatJointTravel(travel)}
		</span>
	{/if}
</button>
