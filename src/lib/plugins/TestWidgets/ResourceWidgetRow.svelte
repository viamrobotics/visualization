<script lang="ts">
	import type { ResourceName } from '@viamrobotics/sdk'

	import { mdiUnfoldLessHorizontal, mdiUnfoldMoreHorizontal } from '@mdi/js'
	import { Icon, Switch } from '@viamrobotics/prime-ui'

	import { usePartID } from '#lib/hooks/usePartID.svelte.js'
	import { usePersistedStates } from '#lib/hooks/usePersistedStates.svelte.js'

	import { collectResourceWidgets, type ResourceWidgetEntry } from './collectResourceWidgets'
	import { groupResourceWidgets } from './groupResourceWidgets'
	import { useTestWidgets } from './useTestWidgets.svelte'

	interface Props {
		resource: ResourceName
	}

	const { resource }: Props = $props()

	const store = useTestWidgets()
	const partID = usePartID()

	const toggles = $derived(collectResourceWidgets(resource))
	const groups = $derived(groupResourceWidgets(toggles))
	// Stop leads the controls, since it is the one a moving resource needs first.
	const controls = $derived(groups.stop ? [groups.stop, ...groups.controls] : groups.controls)
	const enabledCount = $derived(
		toggles.filter((toggle) => store.isOpen(partID.current, resource.name, toggle.id)).length
	)

	const persistedState = usePersistedStates()
	const expanded = $derived(
		persistedState(`${partID.current}:${resource.name}:widgets-expanded`, false)
	)

	const setWidget = (widgetId: string, on: boolean) => {
		store.setOpen(partID.current, resource.name, widgetId, on)
	}
</script>

{#snippet switches(group: ResourceWidgetEntry[])}
	{#each group as toggle (toggle.id)}
		<div class="flex items-center justify-between gap-2 py-0.5">
			<span class="min-w-0 truncate">{toggle.label}</span>
			<Switch
				aria-label={toggle.label}
				bind:checked={
					() => store.isOpen(partID.current, resource.name, toggle.id),
					(next) => setWidget(toggle.id, next)
				}
			/>
		</div>
	{/each}
{/snippet}

<div class="border-gray-3 border-b last:border-b-0">
	<button
		type="button"
		class="hover:bg-light flex w-full items-center gap-1.5 py-1 text-left"
		aria-expanded={expanded.current}
		onclick={() => (expanded.current = !expanded.current)}
	>
		<Icon
			icon={expanded.current ? mdiUnfoldMoreHorizontal : mdiUnfoldLessHorizontal}
			size="lg"
			class="text-subtle-1 shrink-0"
		/>
		<span class="min-w-0 flex-1 truncate">{resource.name}</span>
		<span class="text-subtle-2 shrink-0 tabular-nums">{enabledCount}/{toggles.length}</span>
	</button>

	{#if expanded.current}
		<div class="flex flex-col gap-0.5 pb-1 pl-6">
			{@render switches(controls)}

			{#if controls.length > 0 && groups.apis.length > 0}
				<h4 class="text-subtle-2 pt-1">API methods</h4>
			{/if}

			{@render switches(groups.apis)}
		</div>
	{/if}
</div>
