<script lang="ts">
	import type { Snippet } from 'svelte'

	import { mdiBugOutline } from '@mdi/js'
	import { Icon, Tooltip, useToast } from '@viamrobotics/prime-ui'
	import { Eye, EyeOff } from 'lucide-svelte'

	import TrajectoryScrubber from '#lib/components/motion/TrajectoryScrubber.svelte'
	import FloatingPanel from '#lib/components/overlay/FloatingPanel.svelte'
	import { hasViamAppClient } from '#lib/hooks/hasViamAppClient.js'

	import ImportFromData from './import-from-data/ImportFromData.svelte'
	import IKInspectionView from './inspect-ik/IKInspectionView.svelte'
	import { useIKInspection } from './inspect-ik/useIKInspection.svelte'
	import { planDropper, type ResolvePlanSnapshots } from './plan-dropper'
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
	const REPLAYER_SIZE = { width: 320, height: 260 }
	const INSPECT_SIZE = { width: 380, height: 520 }

	const ctx = useMotionPlanReplayer()
	const ik = useIKInspection()
	const toast = useToast()
	const isAppClientMounted = hasViamAppClient()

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
			{#if ctx.plans.length === 0}
				<div class="text-subtle-1 flex grow items-center justify-center text-center">
					Use the button below to upload a plan JSON file
				</div>
			{/if}

			{#each ctx.plans as plan, i (plan.id)}
				{@const isActive = ctx.activePlanIndex === i}
				<div
					class={[
						'group flex cursor-pointer items-center gap-1 rounded px-2 py-1',
						isActive ? 'bg-light font-medium' : 'hover:bg-ghost-light',
					]}
					role="button"
					tabindex="0"
					onclick={() => (isActive ? ctx.clearActivePlan() : ctx.selectPlan(i))}
					onkeydown={(e) =>
						e.target === e.currentTarget &&
						e.key === 'Enter' &&
						(isActive ? ctx.clearActivePlan() : ctx.selectPlan(i))}
				>
					<span class="text-subtle-1 mr-1 shrink-0">
						{#if isActive}
							<Eye size={14} />
						{:else}
							<EyeOff size={14} />
						{/if}
					</span>
					<span class="grow truncate">{plan.name}</span>
					<Tooltip openDelay={0}>
						<Tooltip.Trigger>
							<button
								type="button"
								class="border-success-medium text-success-dark hover:bg-success-light active:bg-success-light focus-visible:ring-success-dark ml-1 rounded border p-0.5 focus-visible:ring-1 focus-visible:outline-none aria-disabled:opacity-50"
								aria-label={`Inspect IK for ${plan.name}`}
								aria-disabled={ik.status === 'loading'}
								onclick={(e) => {
									e.stopPropagation()
									if (ik.status === 'loading') return
									// Inspect mode takes the panel over, leaving no control for a replayed plan's
									// geometry — so it goes rather than lingering unreachable in the scene.
									ctx.clearActivePlan()
									void ik.inspect(plan.name, plan.content)
								}}
							>
								<Icon
									icon={mdiBugOutline}
									size="sm"
								/>
							</button>
						</Tooltip.Trigger>
						<Tooltip.Content side="bottom">Inspect IK plans</Tooltip.Content>
					</Tooltip>

					<button
						type="button"
						class="text-subtle-1 hover:text-danger-dark ml-1 rounded px-1"
						onclick={(e) => {
							e.stopPropagation()
							ctx.removePlan(i)
						}}
						aria-label="Remove plan"
						title="Remove plan"
					>
						×
					</button>
				</div>

				{#if plan.status === 'error'}
					<div class="text-danger-dark pl-5 text-[10px]">{plan.error}</div>
				{/if}
				{#if plan.status === 'no-trajectory'}
					<div class="text-warning-dark pl-5 text-[10px]">No trajectory — nothing to replay</div>
				{/if}
			{/each}

			<div class="mt-auto flex flex-col gap-2 pt-1">
				<TrajectoryScrubber
					player={ctx.player}
					label="motion plan"
				/>
				{@render children?.()}
				<input
					bind:this={fileInput}
					type="file"
					accept=".json"
					class="hidden"
					onchange={onFileChange}
				/>
				<div class="flex gap-2">
					<button
						type="button"
						class="border-light text-subtle-1 hover:bg-light w-full rounded border px-2 py-1 aria-disabled:opacity-50"
						aria-disabled={uploadsInFlight > 0}
						onclick={() => uploadsInFlight === 0 && fileInput?.click()}
					>
						{uploadsInFlight > 0 ? 'Uploading…' : 'Upload plan JSON'}
					</button>
					{#if partID && isAppClientMounted}
						<ImportFromData
							{partID}
							{resolvePlanSnapshots}
						/>
					{/if}
				</div>
			</div>
		</div>
	{/if}
</FloatingPanel>
