<script lang="ts">
	import type { Snippet } from 'svelte'

	import { mdiInformationOutline } from '@mdi/js'
	import { ToggleButtons } from '@viamrobotics/prime-controls'
	import { Icon, Tooltip } from '@viamrobotics/prime-ui'

	import TrajectoryScrubber from '#lib/components/motion/TrajectoryScrubber.svelte'
	import CompactBanner from '#lib/components/overlay/CompactBanner.svelte'

	import type { PreviewDetail, PreviewMove } from './usePreviewMove.svelte'

	interface Props {
		preview: PreviewMove
		/**
		The frame this previews, for labeling the controls when several panels are open.
		*/
		frameName: string
		/**
		Rendered between the plan's status and its trajectory, such as the IK residual.
		*/
		children?: Snippet
	}

	const { preview, frameName, children }: Props = $props()

	const isReady = $derived(preview.status === 'ready')

	const detailItems: { value: PreviewDetail; label: string }[] = [
		{ value: 'waypoints', label: 'Waypoints' },
		{ value: 'interpolated', label: 'Interpolated' },
	]

	const frameCount = $derived(preview.player.totalSteps)

	/**
	What the scrubber walks, in a tooltip by the toggle rather than a standing line.
	*/
	const frameSummary = $derived(
		preview.detail === 'waypoints'
			? `${frameCount} frames, one per configuration the planner returned and nothing between.`
			: `${frameCount} frames across ${preview.plannedSteps} planned waypoints, along the straight joint path the planner checks between them.`
	)
</script>

<div class="flex flex-col gap-2">
	{#if preview.status === 'planning'}
		<p
			class="text-subtle-1 flex items-center gap-2"
			role="status"
		>
			<span
				class="progress-dots"
				aria-hidden="true"
			></span>
			Planning a path…
		</p>
	{:else if preview.status === 'error' && preview.message}
		<p
			class="text-danger-dark"
			role="alert"
		>
			{preview.message}
		</p>
	{:else if preview.status === 'already-at-goal' && preview.message}
		<!--
			`status` rather than `alert`, and not styled as a failure: the planner answered, and its
			answer was "nothing to do". A correct result in danger red teaches people to distrust
			the ones that are real.
		-->
		<p
			class="text-subtle-1"
			role="status"
		>
			{preview.message}
		</p>
	{/if}

	{@render children?.()}

	{#if isReady}
		<!-- A standing caveat, not an update, so a `note` rather than a live `status`. -->
		<CompactBanner role="note">
			<span class="inline-flex items-center gap-1">
				This preview is an approximation
				<Tooltip>
					<Tooltip.Trigger>
						<button
							type="button"
							class="flex opacity-70 hover:opacity-100"
							aria-label="About this approximation"
						>
							<Icon icon={mdiInformationOutline} />
						</button>
					</Tooltip.Trigger>
					<Tooltip.Content side="top">
						Plans carry no timing, so this plays at a fixed rate. The arm may also deviate from the
						planned waypoints: how it moves between them is the component's decision, not the
						planner's.
					</Tooltip.Content>
				</Tooltip>
			</span>
		</CompactBanner>

		<div class="flex items-end gap-1">
			<ToggleButtons
				label="Each frame is"
				items={detailItems}
				bind:value={
					() => preview.detail,
					(next) => {
						if (next === 'waypoints' || next === 'interpolated') preview.detail = next
					}
				}
			/>
			<Tooltip>
				<Tooltip.Trigger>
					<button
						type="button"
						class="flex pb-1.5 opacity-70 hover:opacity-100"
						aria-label="About these frames"
					>
						<Icon icon={mdiInformationOutline} />
					</button>
				</Tooltip.Trigger>
				<Tooltip.Content side="top">{frameSummary}</Tooltip.Content>
			</Tooltip>
		</div>

		<TrajectoryScrubber
			player={preview.player}
			label="{frameName} preview"
			markers={preview.waypointIndices}
		/>
	{/if}
</div>
