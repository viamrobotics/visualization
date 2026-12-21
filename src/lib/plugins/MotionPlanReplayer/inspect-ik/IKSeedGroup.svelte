<script lang="ts">
	import { Collapsible } from '@viamrobotics/prime-ui'
	import { untrack } from 'svelte'

	import type { SeedGroup } from './seed-groups'

	import { IK_OUTCOME_LABEL, IK_OUTCOME_ORDER } from './ik-outcome'
	import IKSolutionRow from './IKSolutionRow.svelte'
	import { OUTCOME_STYLE } from './outcome-style'

	interface Props {
		group: SeedGroup
		/** Opens the group on mount, such as the first seed or the one holding the selection. */
		isInitiallyOpen: boolean
	}

	const { group, isInitiallyOpen }: Props = $props()

	let open = $state(untrack(() => isInitiallyOpen))

	const outcomes = $derived(IK_OUTCOME_ORDER.filter((outcome) => group.counts[outcome] > 0))
</script>

<Collapsible bind:open>
	<Collapsible.Trigger>
		<span class="flex w-full min-w-0 items-center gap-2">
			<span class="text-heading min-w-0 grow truncate font-medium">{group.seed}</span>
			{#each outcomes as outcome (outcome)}
				<span class="text-subtle-1 flex shrink-0 items-center gap-1 tabular-nums">
					<span
						class={['size-2 rounded-full', OUTCOME_STYLE[outcome].swatchClass]}
						aria-hidden="true"
					></span>
					{group.counts[outcome]}
					<span class="sr-only">
						{group.counts[outcome] === 1
							? IK_OUTCOME_LABEL[outcome].one
							: IK_OUTCOME_LABEL[outcome].many}
					</span>
				</span>
			{/each}
		</span>
	</Collapsible.Trigger>
	<Collapsible.Content>
		<div class="flex flex-col py-1">
			{#each group.candidates as candidate (candidate.id)}
				<IKSolutionRow
					{candidate}
					seedCount={1}
					isOutcomeShown
				/>
			{/each}
		</div>
	</Collapsible.Content>
</Collapsible>
