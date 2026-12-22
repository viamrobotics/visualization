<script lang="ts">
	import type { Entity } from 'koota'

	import { WidgetsProvider } from '@viamrobotics/test-widgets'

	import DetailsSection from '#lib/components/overlay/details/DetailsSection.svelte'
	import SectionNotice from '#lib/components/overlay/details/SectionNotice.svelte'
	import SettingsPortal from '#lib/components/overlay/Portals/SettingsPortal.svelte'
	import { traits } from '#lib/ecs/index.js'
	import { useEnvironment } from '#lib/hooks/useEnvironment.svelte.js'
	import { useResourceByName } from '#lib/hooks/useResourceByName.svelte.js'

	import { collectResourceWidgets } from './collectResourceWidgets'
	import ResourceTestTab from './ResourceTestTab.svelte'
	import ResourceWidgetList from './ResourceWidgetList.svelte'
	import ResourceWidgetPanel from './ResourceWidgetPanel.svelte'
	import { useResourceWidgets } from './useResourceWidgets.svelte'

	const environment = useEnvironment()
	const resolved = useResourceWidgets()
	const resourceByName = useResourceByName()

	const resourceOf = (entity: Entity) => {
		const name = entity.get(traits.Name)
		return name ? resourceByName.current[name] : undefined
	}

	const isTestable = (entity: Entity) => {
		const resource = resourceOf(entity)
		return resource !== undefined && collectResourceWidgets(resource).length > 0
	}
</script>

<!-- Every widget reads shared resource state and picture-in-picture from this provider. -->
<WidgetsProvider>
	<DetailsSection
		label="test"
		when={isTestable}
		tab="test"
	>
		{#snippet children({ entities })}
			{@const resource = entities.length === 1 ? resourceOf(entities[0]) : undefined}

			{#if resource}
				<ResourceTestTab {resource} />
			{:else}
				<div class="pt-3">
					<SectionNotice
						label="test"
						message="Select a single resource to test it."
					/>
				</div>
			{/if}
		{/snippet}
	</DetailsSection>

	<SettingsPortal
		label="Widgets"
		section="advanced"
		order={0}
	>
		<ResourceWidgetList />
	</SettingsPortal>

	<!-- Registry widget panels render only outside XR. -->
	{#if !environment.current.isImmersive}
		{#each resolved.current as widget, stackIndex (widget.key)}
			<ResourceWidgetPanel
				resource={widget.resource}
				widgetId={widget.widgetId}
				definition={widget.definition}
				title={`${widget.resource.name} · ${widget.label}`}
				{stackIndex}
			/>
		{/each}
	{/if}
</WidgetsProvider>
