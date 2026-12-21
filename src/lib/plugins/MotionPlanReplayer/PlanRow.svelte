<script lang="ts">
	import { mdiBugOutline } from '@mdi/js'
	import { Icon, Tooltip } from '@viamrobotics/prime-ui'
	import { Eye, EyeOff } from 'lucide-svelte'

	import { formatPlanTime } from './format-plan-time'

	interface Props {
		name: string
		time: Date | undefined
		isActive: boolean
		/** Downloading or parsing: the row stays visible but takes no clicks. */
		isBusy: boolean
		isInspectDisabled: boolean
		/** Shown under the row in the danger color. */
		error: string | undefined
		/** Shown under the row in the warning color. */
		warning: string | undefined
		onselect: () => void
		oninspect: () => void
		/** Leave unset for a plan that cannot be removed, such as one captured in Viam data. */
		onremove?: () => void
	}

	const {
		name,
		time,
		isActive,
		isBusy,
		isInspectDisabled,
		error,
		warning,
		onselect,
		oninspect,
		onremove,
	}: Props = $props()
</script>

<div class="flex flex-col">
	<div
		class={['flex items-center gap-1 rounded pr-2', isActive ? 'bg-light' : 'hover:bg-ghost-light']}
	>
		<button
			type="button"
			class="focus-visible:ring-info-dark flex min-w-0 grow items-center gap-2 rounded px-2 py-1 text-left focus-visible:ring-1 focus-visible:outline-none aria-disabled:opacity-60"
			title={name}
			aria-pressed={isActive}
			aria-disabled={isBusy}
			onclick={() => !isBusy && onselect()}
		>
			<span class="text-subtle-1 shrink-0">
				{#if isActive}
					<Eye
						size={14}
						aria-hidden="true"
					/>
				{:else}
					<EyeOff
						size={14}
						aria-hidden="true"
					/>
				{/if}
			</span>
			<span class="flex min-w-0 flex-col">
				<span class={['truncate', isActive && 'text-heading font-medium']}>{name}</span>
				{#if isBusy}
					<span class="text-subtle-2 text-[10px]">Downloading…</span>
				{:else if time}
					<span class="text-subtle-2 text-[10px] tabular-nums">{formatPlanTime(time)}</span>
				{/if}
			</span>
		</button>

		<Tooltip openDelay={0}>
			<Tooltip.Trigger>
				<button
					type="button"
					class="border-success-medium text-success-dark hover:bg-success-light active:bg-success-light focus-visible:ring-success-dark rounded border p-0.5 focus-visible:ring-1 focus-visible:outline-none aria-disabled:opacity-50"
					aria-label={`Inspect IK for ${name}`}
					aria-disabled={isInspectDisabled}
					onclick={() => !isInspectDisabled && oninspect()}
				>
					<Icon
						icon={mdiBugOutline}
						size="sm"
					/>
				</button>
			</Tooltip.Trigger>
			<Tooltip.Content side="bottom">Inspect IK</Tooltip.Content>
		</Tooltip>

		{#if onremove}
			<button
				type="button"
				class="text-subtle-1 hover:text-danger-dark focus-visible:ring-info-dark rounded px-1 focus-visible:ring-1 focus-visible:outline-none"
				aria-label="Remove plan"
				title="Remove plan"
				onclick={onremove}
			>
				×
			</button>
		{/if}
	</div>

	{#if error}
		<p class="text-danger-dark pl-8 text-[10px]">{error}</p>
	{:else if warning}
		<p class="text-warning-dark pl-8 text-[10px]">{warning}</p>
	{/if}
</div>
