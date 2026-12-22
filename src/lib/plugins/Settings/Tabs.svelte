<script lang="ts">
	import type { Component } from 'svelte'

	import { normalizeProps, useMachine } from '@zag-js/svelte'
	import * as tabs from '@zag-js/tabs'

	import DomPortalTarget from '#lib/components/overlay/Portals/DomPortalTarget.svelte'
	import {
		settingsTabPortalId,
		type SettingsTabSection,
	} from '#lib/components/overlay/Portals/useSettingsTabs.svelte.js'

	interface Props {
		defaultTab?: string
		onValueChange: (value: string) => void
		/**
		 * A tab with no `component` is contributed through `SettingsPortal`, which moves its content in.
		 * Expected sorted, with every `advanced` tab after the `main` ones.
		 */
		items: { label: string; component?: Component; section?: SettingsTabSection }[]
	}

	let { defaultTab, items, onValueChange }: Props = $props()

	const id = $props.id()
	const service = useMachine(tabs.machine, () => ({
		id,
		defaultValue: defaultTab,
		onValueChange: (details) => onValueChange(details.value),
	}))

	const api = $derived(tabs.connect(service, normalizeProps))

	const firstAdvancedLabel = $derived(items.find((item) => item.section === 'advanced')?.label)
</script>

<div
	{...api.getRootProps()}
	class="flex h-full gap-2 overflow-hidden"
>
	<div
		{...api.getListProps()}
		class="bg-gray-1 flex h-full flex-col items-start p-2 text-sm"
	>
		{#each items as item (item.label)}
			{#if item.label === firstAdvancedLabel}
				<!-- Visual only: a tablist may hold only tabs, so assistive tech skips this. -->
				<div
					aria-hidden="true"
					class="border-light text-subtle-2 mt-3 mb-1 w-full border-b pb-1 pl-3 text-xs"
				>
					Advanced
				</div>
			{/if}
			<button
				{...api.getTriggerProps({ value: item.label })}
				class="text-gray-8 w-full py-1 pr-8 pl-3 text-left"
				class:bg-gray-2={api.focusedValue === item.label}
			>
				{item.label}
			</button>
		{/each}
	</div>

	{#each items as item (item.label)}
		<div
			{...api.getContentProps({ value: item.label })}
			class="h-full w-full overflow-y-auto p-4"
		>
			{#if item.component}
				<item.component />
			{:else}
				<DomPortalTarget id={settingsTabPortalId(item.label)} />
			{/if}
		</div>
	{/each}
</div>
