<script lang="ts">
	import { ToggleButtons } from '@viamrobotics/prime-controls'

	import IKCandidateDetail from './IKCandidateDetail.svelte'
	import IKOutcomeGroup from './IKOutcomeGroup.svelte'
	import IKSeedGroup from './IKSeedGroup.svelte'
	import {
		GROUP_MODE_HINT,
		HINTED_LABEL_CLASS,
		resolveGroupMode,
		resolveSortMode,
		SOLUTION_GROUP_MODES,
		SOLUTION_SORT_MODES,
		SORT_MODE_HINT,
	} from './list-view'
	import { useIKInspection } from './useIKInspection.svelte'

	const ik = useIKInspection()

	/** The seed holding the selection when the list opens, so the selected row is in view. */
	const selectedSeedIndex = $derived(ik.selectedCandidate?.seedIndex ?? 0)
</script>

<div class="flex h-full flex-col">
	<div class="border-light flex shrink-0 flex-col gap-2 border-b p-2">
		<p class="text-heading font-medium tabular-nums">{ik.headline}</p>

		<div class="flex flex-wrap items-center gap-x-3 gap-y-1">
			<ToggleButtons
				label="Group"
				class={HINTED_LABEL_CLASS}
				hint={GROUP_MODE_HINT}
				items={[...SOLUTION_GROUP_MODES]}
				bind:value={() => ik.groupMode, (next) => ik.setGroupMode(resolveGroupMode(next))}
			/>
			<ToggleButtons
				label="Sort"
				class={HINTED_LABEL_CLASS}
				hint={SORT_MODE_HINT}
				items={[...SOLUTION_SORT_MODES]}
				bind:value={() => ik.sortMode, (next) => ik.setSortMode(resolveSortMode(next))}
			/>
		</div>

		{#if ik.solutionLines.length === 0 && ik.candidates.length > 0}
			<p class="text-subtle-2">
				No paths to draw: the plan has no start configuration or no goal frame to trace.
			</p>
		{/if}
	</div>

	<div class="min-h-0 flex-1 overflow-y-auto p-1">
		{#if ik.groups.length === 0}
			<div class="text-subtle-1 flex h-full items-center justify-center text-center">
				IK returned no solutions for this plan.
			</div>
		{:else if ik.groupMode === 'seed'}
			<div class="flex flex-col gap-1">
				{#each ik.seedGroups as group (group.seedIndex)}
					<IKSeedGroup
						{group}
						isInitiallyOpen={group.seedIndex === selectedSeedIndex}
					/>
				{/each}
			</div>
		{:else}
			<div class="flex flex-col gap-1">
				{#each ik.groups as group (group.outcome)}
					<IKOutcomeGroup {group} />
				{/each}
			</div>
		{/if}
	</div>

	{#if ik.selectedCandidate}
		{#key ik.selectedCandidate.id}
			<IKCandidateDetail candidate={ik.selectedCandidate} />
		{/key}
	{/if}
</div>
