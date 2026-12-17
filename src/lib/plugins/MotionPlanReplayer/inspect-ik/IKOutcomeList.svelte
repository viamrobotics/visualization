<script lang="ts">
	import IKCandidateDetail from './IKCandidateDetail.svelte'
	import IKOutcomeGroup from './IKOutcomeGroup.svelte'
	import { useIKInspection } from './useIKInspection.svelte'

	const ik = useIKInspection()
</script>

<div class="flex h-full flex-col">
	<div class="border-light flex shrink-0 flex-col gap-2 border-b p-2">
		<p class="text-heading font-medium tabular-nums">{ik.headline}</p>

		{#if ik.solutionLines.length > 0}
			<p class="text-subtle-1">
				Dashed lines are straight-line test moves. A collision on one doesn't mean the arm can't get
				there.
			</p>
		{:else if ik.candidates.length > 0}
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
