<script lang="ts">
	import type { ResourceName } from '@viamrobotics/sdk'

	import { Collapsible } from '@viamrobotics/prime-ui'

	import { usePartID } from '#lib/hooks/usePartID.svelte.js'

	import { collectResourceWidgets, type ResourceWidgetEntry } from './collectResourceWidgets'
	import { groupResourceWidgets } from './groupResourceWidgets'
	import ResourceStopBar from './ResourceStopBar.svelte'

	interface Props {
		resource: ResourceName
	}

	const { resource }: Props = $props()

	const partID = usePartID()

	const groups = $derived(groupResourceWidgets(collectResourceWidgets(resource)))
</script>

{#snippet widgetList(entries: ResourceWidgetEntry[])}
	{#each entries as entry (entry.id)}
		<entry.definition.component
			partID={partID.current}
			resourceName={resource.name}
		/>
	{/each}
{/snippet}

<div class="flex max-h-[60vh] flex-col text-xs">
	{#if groups.stop}
		<ResourceStopBar
			class="py-1"
			definition={groups.stop.definition}
			partID={partID.current}
			resourceName={resource.name}
		/>
	{/if}

	<div
		class={[
			'flex min-h-0 flex-col gap-3 overflow-y-auto overscroll-contain',
			groups.stop ? 'pt-2' : 'pt-1',
		]}
	>
		{@render widgetList(groups.controls)}

		{#if groups.controls.length === 0}
			{@render widgetList(groups.apis)}
		{:else if groups.apis.length > 0}
			<Collapsible class="border-medium border-t">
				<Collapsible.Trigger class="hover:bg-light py-2">
					<h3 class="text-sm font-semibold">API methods</h3>
				</Collapsible.Trigger>
				<Collapsible.Content class="flex flex-col gap-3 pt-1">
					{@render widgetList(groups.apis)}
				</Collapsible.Content>
			</Collapsible>
		{/if}
	</div>
</div>
