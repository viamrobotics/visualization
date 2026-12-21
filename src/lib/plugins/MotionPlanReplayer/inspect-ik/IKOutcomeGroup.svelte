<script lang="ts">
	import { mdiInformationOutline } from '@mdi/js'
	import { Collapsible, Icon, Tooltip } from '@viamrobotics/prime-ui'

	import type { IKCandidate } from './ik-candidates'

	import { IK_OUTCOME_HINT, IK_OUTCOME_LABEL } from './ik-outcome'
	import IKSolutionRow from './IKSolutionRow.svelte'
	import { countFailureMessages, type OutcomeGroup } from './outcome-groups'
	import { OUTCOME_STYLE } from './outcome-style'
	import { useIKInspection } from './useIKInspection.svelte'

	interface Props {
		group: OutcomeGroup
	}

	const { group }: Props = $props()

	const ik = useIKInspection()

	const failureMessages = $derived(
		group.outcome === 'no-solution'
			? countFailureMessages(group.causes.flatMap((cause) => cause.candidates))
			: []
	)
</script>

<Collapsible
	bind:open={
		() => !ik.collapsedOutcomes.has(group.outcome),
		(isOpen) => ik.setOutcomeOpen(group.outcome, isOpen)
	}
>
	<div class="flex items-center gap-1">
		<Collapsible.Trigger class="min-w-0 grow">
			<span class="flex w-full items-center gap-2">
				<span
					class={['size-2 shrink-0 rounded-full', OUTCOME_STYLE[group.outcome].swatchClass]}
					aria-hidden="true"
				></span>
				<span class="text-heading grow font-medium">{IK_OUTCOME_LABEL[group.outcome].group}</span>
				<span class="text-subtle-1 tabular-nums">{group.count}</span>
			</span>
		</Collapsible.Trigger>
		<Tooltip>
			<Tooltip.Trigger class="flex shrink-0">
				<button
					type="button"
					class="text-subtle-2 hover:text-default focus-ring flex min-h-6 min-w-6 items-center justify-center rounded-sm"
					aria-label={`About ${IK_OUTCOME_LABEL[group.outcome].group}`}
				>
					<Icon
						icon={mdiInformationOutline}
						size="sm"
					/>
				</button>
			</Tooltip.Trigger>
			<Tooltip.Content>{IK_OUTCOME_HINT[group.outcome]}</Tooltip.Content>
		</Tooltip>
	</div>
	<Collapsible.Content>
		{#if group.outcome === 'no-solution'}
			<p class="text-subtle-1 px-2 py-1">
				These attempts ended without an arm pose that reaches the target, so there's nothing to
				show.
			</p>
			{#if failureMessages.length > 0}
				<ul class="flex flex-col gap-1 px-2 pb-1">
					{#each failureMessages as { message, count } (message)}
						<li class="flex items-start gap-2">
							<span class="text-subtle-1 shrink-0 tabular-nums">×{count}</span>
							<span
								class="border-light bg-extralight font-roboto-mono min-w-0 grow rounded border p-1.5 text-[11px] break-words"
							>
								{message}
							</span>
						</li>
					{/each}
				</ul>
			{/if}
		{:else}
			<div class="flex flex-col gap-1 py-1">
				{#each group.causes as cause (cause.cause ?? '')}
					{#if cause.cause}
						<div
							class="flex flex-col pt-1"
							role="group"
							aria-label={cause.cause}
						>
							<div class="border-light flex items-center gap-2 border-b px-2 pb-1">
								<span class="font-roboto-mono text-default min-w-0 grow truncate">
									{cause.cause}
								</span>
							</div>
							<div class="flex flex-col pt-0.5">
								{@render rows(cause.candidates)}
							</div>
						</div>
					{:else}
						<div class="flex flex-col">
							{@render rows(cause.candidates)}
						</div>
					{/if}
				{/each}
			</div>
		{/if}
	</Collapsible.Content>
</Collapsible>

{#snippet rows(candidates: IKCandidate[])}
	{#each candidates as candidate (candidate.id)}
		<IKSolutionRow
			{candidate}
			seedCount={ik.duplicateSets.get(candidate.id)?.length ?? 1}
			isOutcomeShown={false}
		/>
	{/each}
{/snippet}
