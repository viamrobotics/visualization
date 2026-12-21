<script lang="ts">
	import { Collapsible } from '@viamrobotics/prime-ui'

	import type { OutcomeGroup } from './outcome-groups'

	import { IK_OUTCOME_LABEL } from './ik-outcome'
	import IKSolutionRow from './IKSolutionRow.svelte'
	import { OUTCOME_STYLE } from './outcome-style'
	import { useIKInspection } from './useIKInspection.svelte'

	interface Props {
		group: OutcomeGroup
	}

	const { group }: Props = $props()

	const ik = useIKInspection()

	let open = $state(true)
</script>

<Collapsible bind:open>
	<Collapsible.Trigger>
		<span class="flex w-full items-center gap-2">
			<span
				class={['size-2 shrink-0 rounded-full', OUTCOME_STYLE[group.outcome].swatchClass]}
				aria-hidden="true"
			></span>
			<span class="text-heading grow font-medium">{IK_OUTCOME_LABEL[group.outcome].group}</span>
			<span class="text-subtle-1 tabular-nums">{group.count}</span>
		</span>
	</Collapsible.Trigger>
	<Collapsible.Content>
		{#if group.outcome === 'no-solution'}
			<p class="text-subtle-1 px-2 py-1">
				These attempts ended without an arm pose that reaches the target, so there's nothing to
				show.
			</p>
		{:else}
			<div class="flex flex-col gap-1 py-1">
				{#each group.causes as cause (cause.cause ?? '')}
					<div class="flex flex-col">
						{#if cause.cause}
							<p class="text-subtle-1 px-2 pt-1">
								<span class="font-roboto-mono">{cause.cause}</span>
								<span class="tabular-nums">· {cause.candidates.length}</span>
							</p>
						{/if}
						{#each cause.candidates as candidate (candidate.id)}
							<IKSolutionRow
								{candidate}
								travel={ik.jointTravel.get(candidate.id)}
								isSelected={candidate.id === ik.selectedCandidate?.id}
								isRan={candidate.id === ik.ranCandidateId}
								seedCount={ik.duplicateSets.get(candidate.id)?.length ?? 1}
								onselect={() => ik.toggleSelected(candidate.id)}
								onhover={(isHovered) => {
									if (isHovered) ik.hover(candidate.id)
									else if (ik.hoveredId === candidate.id) ik.hover(null)
								}}
							/>
						{/each}
					</div>
				{/each}
			</div>
		{/if}
	</Collapsible.Content>
</Collapsible>
