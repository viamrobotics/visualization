<script lang="ts">
	import type { Snippet } from 'svelte'

	import { mdiChevronRight, mdiUpload } from '@mdi/js'
	import { Icon, useToast } from '@viamrobotics/prime-ui'

	import TrajectoryScrubber from '#lib/components/motion/TrajectoryScrubber.svelte'
	import FloatingPanel from '#lib/components/overlay/FloatingPanel.svelte'
	import { hasViamAppClient } from '#lib/hooks/hasViamAppClient.js'

	import CapturedPlanList from './captured-plans/CapturedPlanList.svelte'
	import {
		buildGoalNavigation,
		GOAL_MARKER_CLASS,
		resolveInspectedGoalIndex,
	} from './goal-navigation'
	import GoalStepper from './GoalStepper.svelte'
	import IKInspectionView from './inspect-ik/IKInspectionView.svelte'
	import { useIKInspection } from './inspect-ik/useIKInspection.svelte'
	import { planDropper, type ResolvePlanSnapshots } from './plan-dropper'
	import PlanRow from './PlanRow.svelte'
	import { useMotionPlanReplayer } from './useMotionPlanReplayer.svelte'

	interface Props {
		children?: Snippet
		resolvePlanSnapshots?: ResolvePlanSnapshots
		partID?: string
	}

	const { children, resolvePlanSnapshots, partID }: Props = $props()

	const truncate = (s: string, max = 40): string => (s.length > max ? `${s.slice(0, max - 1)}…` : s)

	// Module-stable objects: FloatingPanel re-applies `size` whenever the reference changes, so a
	// fresh literal per render would undo the user's manual resizes.
	const REPLAYER_SIZE = { width: 340, height: 440 }
	const INSPECT_SIZE = { width: 380, height: 600 }

	const ctx = useMotionPlanReplayer()
	const ik = useIKInspection()
	const toast = useToast()
	const isAppClientMounted = hasViamAppClient()
	const hasCapturedPlans = $derived(Boolean(partID) && isAppClientMounted)

	// Plans downloaded from Viam data show in the captured list, so only uploads and seeded plans
	// belong here. Indexes are kept because the replayer addresses plans by position.
	const uploadedPlans = $derived(
		ctx.plans.flatMap((plan, index) => (plan.binaryDataId ? [] : { plan, index }))
	)

	let isUploadedOpen = $state(false)

	const goalMarkers = $derived(
		ctx.goalSteps.flatMap((step) =>
			step === undefined ? [] : { step, colorClass: GOAL_MARKER_CLASS }
		)
	)
	const goalNavigation = $derived(
		ctx.goalSteps.length > 1 ? buildGoalNavigation(ctx.goalSteps, ctx.currentStep) : undefined
	)

	// Mounted only in replay mode. Leaving hides the active plan rather than clearing it, so coming
	// back resumes at the same plan and step.
	$effect(() => {
		ctx.setPlanHidden(false)
		return () => {
			ctx.setPlanHidden(true)
			ik.exit()
		}
	})

	let fileInput: HTMLInputElement | undefined = $state()
	// resolvePlanSnapshots may round-trip to a server, so uploads are no longer instant.
	let uploadsInFlight = $state(0)

	const handlePlanFile = async (name: string, content: string) => {
		uploadsInFlight += 1
		try {
			const result = await planDropper({ name, content, resolvePlanSnapshots })

			if (!result.success) {
				toast.danger(result.error.message)
				return
			}

			ctx.addPlan(result.name, result.content, result.snapshots)
			isUploadedOpen = true
		} finally {
			uploadsInFlight -= 1
		}
	}

	const readAndHandle = (file: File) => {
		const reader = new FileReader()
		reader.addEventListener('load', async (e) => {
			const content = e.target?.result
			if (typeof content === 'string') await handlePlanFile(file.name, content)
		})
		reader.addEventListener('error', () => {
			toast.danger(`"${truncate(file.name, 24)}" failed to load.`)
		})
		reader.readAsText(file)
	}

	const onFileChange = (e: Event) => {
		const files = (e.currentTarget as HTMLInputElement).files
		if (!files) return
		for (const file of files) readAndHandle(file)
		if (fileInput) fileInput.value = ''
	}
</script>

<!--
	One panel for both modes. Inspect-IK takes the replayer's place rather than opening beside it, so
	the inspected plan's select / delete / scrub controls are out of reach while inspecting — and
	because a second FloatingPanel instance owns its own zag machine, swapping the body is the only
	way to keep the window where the user put it.

	Mounted only in replay mode and never closable: the panel holds the only controls for the drawn
	plan, and leaving replay mode is how the user dismisses it.
-->
<FloatingPanel
	isOpen
	exitable={false}
	title={ik.isActive ? `IK Inspection · ${ik.planName ?? ''}` : 'Motion Plan Replayer'}
	defaultSize={REPLAYER_SIZE}
	size={ik.isActive ? INSPECT_SIZE : REPLAYER_SIZE}
	minSize={{ width: 300, height: 240 }}
	resizable
>
	{#if ik.isActive}
		<IKInspectionView />
	{:else}
		<div class="flex h-full flex-col gap-1 p-2 text-xs">
			{#if hasCapturedPlans && partID}
				<div class="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
					<!-- Keyed so a machine switch starts a fresh list, with no downloads or errors carried over. -->
					{#key partID}
						<CapturedPlanList
							{partID}
							{resolvePlanSnapshots}
						/>
					{/key}
				</div>
			{/if}

			<!-- Styled after the machine picker's "Manual configs" section. -->
			<details
				class={[
					'group',
					hasCapturedPlans && 'border-medium border-t pt-2',
					isUploadedOpen ? 'min-h-0 flex-1 overflow-y-auto' : 'shrink-0',
				]}
				open={isUploadedOpen}
				ontoggle={(event) => {
					isUploadedOpen = event.currentTarget.open
				}}
			>
				<summary
					class="text-subtle-1 hover:text-default flex cursor-pointer items-center gap-1 rounded px-1 py-1 text-xs focus-visible:outline-2"
				>
					<Icon
						icon={mdiChevronRight}
						class="group-open:rotate-90"
					/>
					Uploaded plans ({uploadedPlans.length})
				</summary>
				<div class="flex flex-col gap-0.5 pt-2">
					{#each uploadedPlans as { plan, index } (plan.id)}
						<PlanRow
							name={plan.name}
							time={plan.addedAt}
							isActive={ctx.activePlanIndex === index}
							isBusy={false}
							isInspectDisabled={ik.status === 'loading'}
							error={plan.status === 'error' ? (plan.error ?? undefined) : undefined}
							warning={plan.status === 'no-trajectory' ? 'No trajectory to replay' : undefined}
							onselect={() =>
								ctx.activePlanIndex === index ? ctx.clearActivePlan() : ctx.selectPlan(index)}
							oninspect={() => {
								const goalIndex =
									ctx.activePlanIndex === index
										? resolveInspectedGoalIndex(ctx.goalSteps, ctx.currentStep)
										: 0
								// Inspect mode takes the panel over, leaving no control for a replayed plan's geometry.
								ctx.clearActivePlan()
								void ik.inspect(plan.name, plan.content, goalIndex)
							}}
							onremove={() => ctx.removePlan(index)}
						/>
					{/each}

					<input
						bind:this={fileInput}
						type="file"
						accept=".json"
						class="hidden"
						onchange={onFileChange}
					/>
					<div class="flex justify-center pt-1">
						<button
							type="button"
							class="button button-compact"
							aria-disabled={uploadsInFlight > 0}
							onclick={() => uploadsInFlight === 0 && fileInput?.click()}
						>
							<Icon icon={mdiUpload} />
							{uploadsInFlight > 0 ? 'Uploading…' : 'Upload plan JSON'}
						</button>
					</div>
				</div>
			</details>

			<!-- Only when it has content, so an empty footer adds no space under the uploaded plans trigger. -->
			{#if ctx.player.totalSteps > 0 || children}
				<div class="flex shrink-0 flex-col gap-2 pt-1">
					<TrajectoryScrubber
						player={ctx.player}
						label="motion plan"
						highlights={goalMarkers}
						controls={goalNavigation && goalStepper}
					/>
					{@render children?.()}
				</div>
			{/if}
		</div>
	{/if}
</FloatingPanel>

{#snippet goalStepper()}
	{#if goalNavigation}
		{@const { label, previousStep, nextStep, nextDisabledReason } = goalNavigation}
		<GoalStepper
			{label}
			isPreviousDisabled={previousStep === undefined}
			isNextDisabled={nextStep === undefined}
			{nextDisabledReason}
			onprevious={() => previousStep !== undefined && ctx.setStep(previousStep)}
			onnext={() => nextStep !== undefined && ctx.setStep(nextStep)}
		/>
	{/if}
{/snippet}
