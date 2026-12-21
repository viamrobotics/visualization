<script lang="ts">
	import { useViamClient } from '@viamrobotics/svelte-sdk'
	import { untrack } from 'svelte'

	import type { ResolvePlanSnapshots } from '../plan-dropper'
	import type { CapturedPlan } from './list-captured-plans'

	import { resolveInspectedGoalIndex } from '../goal-navigation'
	import { useIKInspection } from '../inspect-ik/useIKInspection.svelte'
	import PlanRow from '../PlanRow.svelte'
	import { useMotionPlanReplayer } from '../useMotionPlanReplayer.svelte'
	import { createCapturedPlans } from './captured-plans.svelte'
	import { downloadCapturedPlan } from './download-captured-plan'
	import { observeVisible } from './observe-visible'

	interface Props {
		partID: string
		resolvePlanSnapshots?: ResolvePlanSnapshots
	}

	const { partID, resolvePlanSnapshots }: Props = $props()

	const viamClient = useViamClient()
	const ctx = useMotionPlanReplayer()
	const ik = useIKInspection()

	const captured = createCapturedPlans(
		() => viamClient.current?.dataClient,
		() => partID
	)

	let downloadingIds = $state.raw<ReadonlySet<string>>(new Set())
	let downloadErrors = $state.raw<ReadonlyMap<string, string>>(new Map())
	/** The plan the user last asked to open, so an earlier download finishing late does not steal the selection. */
	let pendingOpenId: string | undefined

	const isClientReady = $derived(viamClient.current?.dataClient !== undefined)

	// Mounted each time the pane opens, so each open lists what has been captured since. On a cold
	// load the app client connects after mount, so the first load waits for it.
	$effect(() => {
		if (isClientReady) untrack(() => captured.reload())
	})

	function findLoadedIndex(binaryDataId: string): number {
		return ctx.plans.findIndex((plan) => plan.binaryDataId === binaryDataId)
	}

	function setDownloading(binaryDataId: string, isDownloading: boolean): void {
		const next = new Set(downloadingIds)
		if (isDownloading) next.add(binaryDataId)
		else next.delete(binaryDataId)
		downloadingIds = next
	}

	function setDownloadError(binaryDataId: string, message: string | undefined): void {
		const next = new Map(downloadErrors)
		if (message) next.set(binaryDataId, message)
		else next.delete(binaryDataId)
		downloadErrors = next
	}

	/** Downloads the plan into the replayer once. Resolves to its index, or -1 when it failed. */
	async function ensureLoaded(plan: CapturedPlan): Promise<number> {
		const loadedIndex = findLoadedIndex(plan.binaryDataId)
		const dataClient = viamClient.current?.dataClient
		if (loadedIndex !== -1 || !dataClient || downloadingIds.has(plan.binaryDataId)) {
			return loadedIndex
		}

		setDownloading(plan.binaryDataId, true)
		setDownloadError(plan.binaryDataId, undefined)
		try {
			const result = await downloadCapturedPlan({ dataClient, plan, resolvePlanSnapshots })
			if (!result.success) {
				setDownloadError(plan.binaryDataId, result.message)
				return -1
			}
			ctx.addPlan(result.name, result.content, result.snapshots, {
				binaryDataId: plan.binaryDataId,
				select: false,
			})
			return findLoadedIndex(plan.binaryDataId)
		} finally {
			setDownloading(plan.binaryDataId, false)
		}
	}

	async function onselect(plan: CapturedPlan): Promise<void> {
		const loadedIndex = findLoadedIndex(plan.binaryDataId)
		if (loadedIndex !== -1 && ctx.activePlanIndex === loadedIndex) {
			ctx.clearActivePlan()
			return
		}

		pendingOpenId = plan.binaryDataId
		const index = await ensureLoaded(plan)
		if (index !== -1 && pendingOpenId === plan.binaryDataId) ctx.selectPlan(index)
	}

	async function oninspect(plan: CapturedPlan): Promise<void> {
		const index = await ensureLoaded(plan)
		const loaded = ctx.plans[index]
		if (!loaded) return

		const goalIndex =
			ctx.activePlanIndex === index ? resolveInspectedGoalIndex(ctx.goalSteps, ctx.currentStep) : 0
		// Inspect mode takes the panel over, leaving no control for a replayed plan's geometry.
		ctx.clearActivePlan()
		void ik.inspect(loaded.name, loaded.content, goalIndex)
	}
</script>

{#each captured.plans as plan (plan.binaryDataId)}
	{@const loadedIndex = findLoadedIndex(plan.binaryDataId)}
	{@const loaded = ctx.plans[loadedIndex]}
	<PlanRow
		name={plan.fileName}
		time={plan.timeReceived}
		isActive={loadedIndex !== -1 && ctx.activePlanIndex === loadedIndex}
		isBusy={downloadingIds.has(plan.binaryDataId)}
		isInspectDisabled={ik.status === 'loading' || downloadingIds.has(plan.binaryDataId)}
		error={downloadErrors.get(plan.binaryDataId) ?? loaded?.error ?? undefined}
		warning={loaded?.status === 'no-trajectory' ? 'No trajectory to replay' : undefined}
		onselect={() => void onselect(plan)}
		oninspect={() => void oninspect(plan)}
	/>
{/each}

{#if captured.error}
	<div class="flex items-center gap-2 px-2 py-1">
		<p class="text-danger-dark grow">{captured.error}</p>
		<button
			type="button"
			class="button button-compact button-ghost"
			onclick={captured.reload}
		>
			Retry
		</button>
	</div>
{:else if !isClientReady}
	<p
		class="text-subtle-1 px-2 py-1"
		role="status"
	>
		Connecting to Viam app…
	</p>
{:else if captured.isLoading}
	<p
		class="text-subtle-1 px-2 py-1"
		role="status"
	>
		Loading captured plans…
	</p>
{:else if captured.plans.length === 0}
	<p class="text-subtle-1 px-2 py-1">
		No captured plans yet. Set <code>plan_file_path</code>
		on the motion service and sync it with the data manager.
	</p>
{/if}

{#if captured.hasMore && !captured.error}
	<div
		class="h-px shrink-0"
		aria-hidden="true"
		{@attach (node) => {
			// Read so the observer is rebuilt after each page. A rebuilt observer reports right away
			// when the sentinel is still in view, which keeps a short page from stalling the scroll.
			void captured.plans.length
			return observeVisible(node, () => {
				if (!captured.isLoading) captured.loadMore()
			})
		}}
	></div>
{/if}
