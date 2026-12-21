<script lang="ts">
	import { ToggleButtons } from '@viamrobotics/prime-controls'
	import { Collapsible } from '@viamrobotics/prime-ui'

	import TrajectoryScrubber from '#lib/components/motion/TrajectoryScrubber.svelte'
	import { usePersistedStates } from '#lib/hooks/usePersistedStates.svelte.js'

	import type { IKCandidate } from './ik-candidates'

	import { findFailureMessage, formatOutcomeSentence, IK_OUTCOME_LABEL } from './ik-outcome'
	import { OUTCOME_STYLE } from './outcome-style'
	import { isScored } from './parse-ik-solutions'
	import { useIKInspection } from './useIKInspection.svelte'

	interface Props {
		candidate: IKCandidate
	}

	const { candidate }: Props = $props()

	const ik = useIKInspection()
	// Remembered across solutions, inspections, and reloads.
	const storedDetailsOpen = usePersistedStates()<unknown>('ik-inspection-details-open', false)

	const isRan = $derived(candidate.id === ik.ranCandidateId)
	const outcomeSentence = $derived(formatOutcomeSentence(candidate.solution, candidate.outcome))
	const failureMessage = $derived(findFailureMessage(candidate.solution))
	/** Only RDK's message says which constraint failed and by how much. A collision names its pair above. */
	const isMessageInline = $derived(candidate.outcome === 'constraint-violation')
	const seedSolutions = $derived(ik.duplicateSets.get(candidate.id) ?? [candidate])
</script>

<div class="border-light flex max-h-3/5 shrink-0 flex-col gap-2 overflow-y-auto border-t p-2">
	<div class="flex items-center gap-2">
		<span
			class={['size-2 shrink-0 rounded-full', OUTCOME_STYLE[candidate.outcome].swatchClass]}
			aria-hidden="true"
		></span>
		<span class="text-heading font-medium">Solution {candidate.ordinal}</span>
		{#if isRan}
			<span class="badge">Ran</span>
		{/if}
		<span class="text-subtle-1 ml-auto">{IK_OUTCOME_LABEL[candidate.outcome].single}</span>
	</div>

	{#if outcomeSentence}
		<p>{outcomeSentence}</p>
	{/if}

	{#if isRan && !ik.isRouteDirect}
		<p>The plan moved to this pose by a different route than the direct path.</p>
	{/if}

	{#if failureMessage && isMessageInline}
		{@render rawMessage(failureMessage)}
	{/if}

	{#if ik.pathPlayer.totalSteps > 0}
		<ToggleButtons
			aria-label="Jump to"
			bind:value={
				() => ik.activeStop?.kind ?? '',
				(next) => {
					const stop = ik.pathStops.find((pathStop) => pathStop.kind === next)
					if (stop) ik.seekStop(stop.kind)
				}
			}
		>
			{#each ik.pathStops as stop (stop.kind)}
				<ToggleButtons.Item value={stop.kind}>
					<span
						class={['size-2 shrink-0 rounded-full', stop.style.swatchClass]}
						aria-hidden="true"
					></span>
					{stop.label}
				</ToggleButtons.Item>
			{/each}
		</ToggleButtons>
		<TrajectoryScrubber
			player={ik.pathPlayer}
			label="Direct path"
			highlights={ik.pathStops.map((stop) => ({
				step: stop.step,
				label: stop.label,
				colorClass: stop.style.swatchClass,
			}))}
		/>
	{/if}

	<Collapsible
		bind:open={
			() => storedDetailsOpen.current === true,
			(isOpen) => {
				storedDetailsOpen.current = isOpen
			}
		}
	>
		<Collapsible.Trigger>
			<span class="text-subtle-1">Details</span>
		</Collapsible.Trigger>
		<Collapsible.Content>
			<div class="flex flex-col gap-2 pt-1">
				<table class="w-full table-fixed">
					<thead>
						<tr class="text-subtle-1 text-left">
							<th class="font-normal">{seedSolutions.length > 1 ? 'Seeds' : 'Seed'}</th>
							<th class="w-20 font-normal">Cost</th>
						</tr>
					</thead>
					<tbody>
						{#each seedSolutions as seedSolution (seedSolution.id)}
							{@const cost = seedSolution.solution.cost}
							<tr>
								<td class="truncate">{seedSolution.seed} · #{seedSolution.indexInSeed + 1}</td>
								<td class="font-roboto-mono tabular-nums">
									{isScored(cost) ? cost.toFixed(4) : 'unscored'}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>

				{#if failureMessage && !isMessageInline}
					{@render rawMessage(failureMessage)}
				{/if}
			</div>
		</Collapsible.Content>
	</Collapsible>
</div>

{#snippet rawMessage(message: string)}
	<p
		class="border-light bg-extralight font-roboto-mono rounded border p-1.5 text-[11px] break-words"
	>
		{message}
	</p>
{/snippet}
