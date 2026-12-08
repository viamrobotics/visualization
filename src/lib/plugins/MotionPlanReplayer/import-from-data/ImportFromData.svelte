<script lang="ts">
	import { Checkbox, Dialog, useToast } from '@viamrobotics/prime-ui'
	import { useViamClient } from '@viamrobotics/svelte-sdk'

	import type { ResolvePlanSnapshots } from '../plan-dropper'

	import { useMotionPlanReplayer } from '../useMotionPlanReplayer.svelte'
	import { createCapturedPlans } from './captured-plans.svelte'
	import { importCapturedPlans, MAX_PLANS_PER_IMPORT } from './import-captured-plans'

	interface Props {
		partID: string
		resolvePlanSnapshots?: ResolvePlanSnapshots
	}

	const { partID, resolvePlanSnapshots }: Props = $props()

	const viamClient = useViamClient()
	const ctx = useMotionPlanReplayer()
	const toast = useToast()

	const captured = createCapturedPlans(
		() => viamClient.current?.dataClient,
		() => partID
	)

	let open = $state(false)
	let selectedIds = $state.raw(new Set<string>())
	let isImporting = $state(false)

	// Derived from the live plan list, so removing an imported plan frees its row again.
	const loadedIds = $derived(
		new Set(
			ctx.plans
				.filter((plan): plan is (typeof ctx.plans)[number] & { binaryDataId: string } =>
					Boolean(plan.binaryDataId)
				)
				.map((plan) => plan.binaryDataId)
		)
	)
	const isAtCap = $derived(selectedIds.size >= MAX_PLANS_PER_IMPORT)

	const openDialog = () => {
		selectedIds = new Set()
		captured.reload()
	}

	const setSelected = (binaryDataId: string, isSelected: boolean) => {
		const next = new Set(selectedIds)
		if (isSelected) next.add(binaryDataId)
		else next.delete(binaryDataId)
		selectedIds = next
	}

	const importSelected = async () => {
		const dataClient = viamClient.current?.dataClient
		if (!dataClient || selectedIds.size === 0 || isImporting) return

		isImporting = true
		try {
			const failures = await importCapturedPlans({
				dataClient,
				plans: captured.plans.filter((plan) => selectedIds.has(plan.binaryDataId)),
				resolvePlanSnapshots,
				addPlan: ctx.addPlan,
			})
			for (const failure of failures) toast.danger(failure)
			open = false
		} finally {
			isImporting = false
		}
	}

	const formatTime = (date: Date | undefined): string => date?.toLocaleString() ?? 'Unknown'
</script>

<Dialog bind:open>
	<Dialog.Trigger
		class="border-light text-subtle-1 hover:bg-light w-full rounded border px-2 py-1"
		onclick={openDialog}
	>
		Import from data
	</Dialog.Trigger>

	<Dialog.Content class="w-full max-w-lg gap-3">
		<Dialog.Title>Import motion plans</Dialog.Title>
		<Dialog.Description>Plans this part captured and synced to Viam data.</Dialog.Description>

		{#if captured.error}
			<div class="flex flex-col items-start gap-2 text-xs">
				<p class="text-danger-dark">{captured.error}</p>
				<button
					type="button"
					class="button button-compact button-outline"
					onclick={captured.reload}
				>
					Retry
				</button>
			</div>
		{:else if captured.plans.length === 0 && captured.isLoading}
			<p class="text-subtle-1 text-xs">Loading plans…</p>
		{:else if captured.plans.length === 0}
			<p class="text-subtle-1 text-xs">
				No plans tagged motion-plan or motion-plan-err for this part. Set <code>
					plan_file_path
				</code>
				on the motion service and sync it.
			</p>
		{:else}
			<div class="border-light max-h-80 overflow-auto rounded border">
				<table class="w-full text-left text-xs">
					<thead class="bg-light text-subtle-1 sticky top-0">
						<tr>
							<th
								scope="col"
								class="w-8 px-2 py-1"
							>
								<span class="sr-only">Select</span>
							</th>
							<th
								scope="col"
								class="px-2 py-1 font-medium"
							>
								Time received
							</th>
							<th
								scope="col"
								class="px-2 py-1 font-medium"
							>
								File name
							</th>
						</tr>
					</thead>
					<tbody>
						{#each captured.plans as plan (plan.binaryDataId)}
							{@const isLoaded = loadedIds.has(plan.binaryDataId)}
							{@const isSelected = selectedIds.has(plan.binaryDataId)}
							<tr class="border-light border-t">
								<td class="px-2 py-1">
									<Checkbox
										aria-label={`Select ${plan.fileName}`}
										disabled={isLoaded || (isAtCap && !isSelected)}
										bind:checked={
											() => isLoaded || isSelected,
											(checked) => setSelected(plan.binaryDataId, checked)
										}
									/>
								</td>
								<td class="text-subtle-1 font-roboto-mono px-2 py-1 whitespace-nowrap">
									{formatTime(plan.timeReceived)}
								</td>
								<td class="px-2 py-1">
									<span class="break-all">{plan.fileName}</span>
									{#if isLoaded}
										<span class="text-subtle-2 ml-1">Loaded</span>
									{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>

			{#if captured.hasMore}
				<button
					type="button"
					class="button button-compact button-ghost self-start"
					aria-disabled={captured.isLoading}
					onclick={() => !captured.isLoading && captured.loadMore()}
				>
					{captured.isLoading ? 'Loading…' : 'Load more'}
				</button>
			{/if}
		{/if}

		<div class="mt-1 flex items-center gap-2">
			<span class="text-subtle-2 grow text-xs">
				{selectedIds.size} of {MAX_PLANS_PER_IMPORT} selected
			</span>
			<Dialog.Close class="button button-compact button-ghost">Cancel</Dialog.Close>
			<button
				type="button"
				class="button button-compact"
				aria-disabled={selectedIds.size === 0 || isImporting}
				onclick={importSelected}
			>
				{isImporting ? 'Importing…' : 'Import'}
			</button>
		</div>
	</Dialog.Content>
</Dialog>
