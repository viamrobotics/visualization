<script lang="ts">
	import { NumberField } from '@viamrobotics/prime-controls'
	import { Collapsible } from '@viamrobotics/prime-ui'

	import TrajectoryScrubber from '#lib/components/motion/TrajectoryScrubber.svelte'

	import type { IKCandidate } from './ik-candidates'

	import { findFailureMessage, formatOutcomeSentence, IK_OUTCOME_LABEL } from './ik-outcome'
	import { MAX_PATH_STEPS, MIN_PATH_STEPS } from './interpolate-configuration'
	import { formatJointTravel } from './joint-travel'
	import { OUTCOME_STYLE } from './outcome-style'
	import { isScored } from './parse-ik-solutions'
	import { PATH_STYLE } from './pose-sets'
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
	const seedSolutions = $derived(ik.duplicateSets.get(candidate.id) ?? [candidate])
</script>

<div class="border-light flex shrink-0 flex-col gap-2 border-t p-2">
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
						label: candidate.collisionPair ? 'Collides here' : 'Fails here',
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

				{#if ik.poseSets.length > 0 || ik.pathPlayer.totalSteps > 0}
					<div class="flex flex-wrap items-center gap-1">
						<span class="text-subtle-1 mr-0.5">Show</span>
						{#each ik.poseSets as poseSet (poseSet.kind)}
							{@const isShown = ik.poseVisibility[poseSet.kind]}
							<button
								type="button"
								class={[
									'flex items-center gap-1 rounded border px-1.5 py-0.5',
									'hover:bg-ghost-light focus-visible:ring-info-dark focus-visible:ring-1 focus-visible:outline-none',
									isShown ? 'border-medium bg-light' : 'border-light text-subtle-2',
								]}
								aria-pressed={isShown}
								onclick={() => ik.setPoseVisible(poseSet.kind, !isShown)}
							>
								<span
									class={[
										'size-2 shrink-0 rounded-full',
										poseSet.style.swatchClass,
										!isShown && 'opacity-40',
									]}
									aria-hidden="true"
								></span>
								{poseSet.label}
							</button>
						{/each}

						{#if ik.pathPlayer.totalSteps > 0}
							{@const isShown = ik.poseVisibility.path}
							<button
								type="button"
								class={[
									'flex items-center gap-1 rounded border px-1.5 py-0.5',
									'hover:bg-ghost-light focus-visible:ring-info-dark focus-visible:ring-1 focus-visible:outline-none',
									isShown ? 'border-medium bg-light' : 'border-light text-subtle-2',
								]}
								aria-pressed={isShown}
								onclick={() => ik.setPoseVisible('path', !isShown)}
							>
								<span
									class={[
										'size-2 shrink-0 rounded-full',
										PATH_STYLE.swatchClass,
										!isShown && 'opacity-40',
									]}
									aria-hidden="true"
								></span>
								Arm
							</button>
						{/if}
					</div>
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

				{#if failureMessage}
					<p
						class="border-light bg-extralight font-roboto-mono rounded border p-1.5 text-[11px] break-words"
					>
						{failureMessage}
					</p>
				{/if}
			</div>
		</Collapsible.Content>
	</Collapsible>
</div>
