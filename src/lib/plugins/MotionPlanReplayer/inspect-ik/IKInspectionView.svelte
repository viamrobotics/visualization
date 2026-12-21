<script lang="ts">
	import { mdiAlertCircleOutline, mdiChevronLeft } from '@mdi/js'
	import { Icon } from '@viamrobotics/prime-ui'

	import GoalStepper from '../GoalStepper.svelte'
	import IKSolutionList from './IKSolutionList.svelte'
	import { useIKInspection } from './useIKInspection.svelte'

	const ctx = useIKInspection()
</script>

<div class="flex h-full flex-col text-xs">
	<div class="border-light flex shrink-0 items-center border-b pr-2">
		<button
			type="button"
			class="text-subtle-1 hover:bg-ghost-light hover:text-default focus-visible:ring-info-dark flex grow items-center gap-1 px-2 py-1.5 text-left focus-visible:ring-1 focus-visible:outline-none"
			onclick={() => ctx.exit()}
		>
			<Icon
				icon={mdiChevronLeft}
				size="sm"
			/>
			Back to plans
		</button>

		{#if ctx.goalChoice}
			{@const choice = ctx.goalChoice}
			<GoalStepper
				label={choice.label}
				isPreviousDisabled={choice.previousIndex === undefined}
				isNextDisabled={choice.nextIndex === undefined}
				nextDisabledReason={choice.nextDisabledReason}
				onprevious={() =>
					choice.previousIndex !== undefined && ctx.selectGoal(choice.previousIndex)}
				onnext={() => choice.nextIndex !== undefined && ctx.selectGoal(choice.nextIndex)}
			/>
		{/if}
	</div>

	{#if ctx.status === 'loading'}
		<div
			class="text-subtle-1 flex grow flex-col items-center justify-center gap-3"
			role="status"
		>
			<div class="flex w-40 flex-col gap-1.5">
				{#each [0, 1, 2] as row (row)}
					<div class="bg-light h-2 animate-pulse rounded"></div>
				{/each}
			</div>
			<p>Running IK inspection…</p>
		</div>
	{:else if ctx.status === 'error'}
		<div class="flex grow flex-col items-center justify-center gap-2 p-4 text-center">
			<Icon
				icon={mdiAlertCircleOutline}
				size="lg"
			/>
			<p class="text-danger-dark break-words">{ctx.error}</p>
		</div>
	{:else if ctx.status === 'ready'}
		<div class="min-h-0 flex-1">
			<IKSolutionList />
		</div>
	{:else}
		<div class="text-subtle-1 flex grow items-center justify-center p-4 text-center">
			Use a plan's bug icon to inspect its IK candidates.
		</div>
	{/if}
</div>
