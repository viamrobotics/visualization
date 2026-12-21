<script lang="ts">
	import { NumberField, ToggleButtons } from '@viamrobotics/prime-controls'
	import { Collapsible } from '@viamrobotics/prime-ui'

	import TrajectoryScrubber from '#lib/components/motion/TrajectoryScrubber.svelte'

	import type { IKCandidate } from './ik-candidates'

	import { findFailureMessage, formatOutcomeSentence, IK_OUTCOME_LABEL } from './ik-outcome'
	import { MAX_PATH_STEPS, MIN_PATH_STEPS } from './interpolate-configuration'
	import { formatJointTravel } from './joint-travel'
	import { OUTCOME_STYLE } from './outcome-style'
	import { isScored } from './parse-ik-solutions'
	import { PATH_STYLE } from './pose-sets'
	import { formatFailureLabel } from './solution-lines'
	import { useIKInspection } from './useIKInspection.svelte'

	interface Props {
		candidate: IKCandidate
	}

	const { candidate }: Props = $props()

	const ik = useIKInspection()
	const stepsInputID = $props.id()
	const stepsLabelID = `${stepsInputID}-label`

	let isDetailsOpen = $state(false)

	const travel = $derived(ik.jointTravel.get(candidate.id))
	const isRan = $derived(candidate.id === ik.ranCandidateId)
	const failureMessage = $derived(findFailureMessage(candidate.solution))
	/** Only RDK's message says which constraint failed and by how much. A collision names its pair above. */
	const isMessageInline = $derived(candidate.outcome === 'constraint-violation')
	const seedSolutions = $derived(ik.duplicateSets.get(candidate.id) ?? [candidate])
	const poseOptions = $derived([
		...ik.poseSets.map((poseSet) => ({
			kind: poseSet.kind,
			label: poseSet.label,
			swatchClass: poseSet.style.swatchClass,
		})),
		...(ik.pathPlayer.totalSteps > 0
			? [{ kind: 'path' as const, label: 'Arm', swatchClass: PATH_STYLE.swatchClass }]
			: []),
	])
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

	<p>{formatOutcomeSentence(candidate.solution, candidate.outcome)}</p>

	{#if isRan}
		<p>
			{ik.isRouteDirect
				? 'The plan moved straight to this pose.'
				: 'The plan moved to this pose by a different route than the direct path.'}
		</p>
	{/if}

	{#if failureMessage && isMessageInline}
		{@render rawMessage(failureMessage)}
	{/if}

	{#if travel}
		<p class="text-subtle-1">{formatJointTravel(travel)} from the start.</p>
	{/if}

	{#if ik.pathPlayer.totalSteps > 0}
		<TrajectoryScrubber
			player={ik.pathPlayer}
			label="Direct path"
			highlight={ik.failureStepIndex === null
				? undefined
				: {
						step: ik.failureStepIndex,
						label: formatFailureLabel(candidate),
					}}
		/>
	{/if}

	<Collapsible bind:open={isDetailsOpen}>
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

				{#if poseOptions.length > 1}
					<ToggleButtons
						label="Show"
						bind:value={
							() => ik.shownPose,
							(next) => {
								const option = poseOptions.find((candidateOption) => candidateOption.kind === next)
								if (option) ik.showPose(option.kind)
							}
						}
					>
						{#each poseOptions as option (option.kind)}
							<ToggleButtons.Item value={option.kind}>
								<span
									class={['size-2 shrink-0 rounded-full', option.swatchClass]}
									aria-hidden="true"
								></span>
								{option.label}
							</ToggleButtons.Item>
						{/each}
					</ToggleButtons>
				{/if}

				{#if ik.pathPlayer.totalSteps > 0}
					<div class="flex items-center gap-2">
						<label
							id={stepsLabelID}
							class="text-subtle-1"
							for={stepsInputID}
						>
							Interpolate
						</label>
						<NumberField
							id={stepsInputID}
							aria-labelledby={stepsLabelID}
							class="w-16"
							min={MIN_PATH_STEPS}
							max={MAX_PATH_STEPS}
							step={1}
							bind:value={
								() => ik.pathSteps,
								(next) => {
									if (next !== undefined) ik.setPathSteps(next)
								}
							}
						/>
						<span class="text-subtle-1">steps from start to end</span>
					</div>
				{/if}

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
