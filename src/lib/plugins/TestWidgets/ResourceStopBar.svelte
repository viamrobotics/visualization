<!--
@component
A resource's Stop widget as one row. A host renders it above its scrolling region, never inside
it, so Stop stays in reach while the widgets below scroll.
-->
<script lang="ts">
	import type { ClassValue } from 'svelte/elements'

	import { type ResourceWidgetDefinition, Section } from '@viamrobotics/test-widgets'

	interface Props {
		definition: ResourceWidgetDefinition
		partID: string
		resourceName: string
		/** The host's padding around the row. */
		class?: ClassValue
	}

	const { definition, partID, resourceName, class: className }: Props = $props()
</script>

<!--
	Under a host scope the widget drops its heading row, and its errors render wherever the host
	puts them. The widget's section stacks its button over its status line, so the child selector
	lays the two out in a row.
-->
<div
	class={[
		'border-medium flex shrink-0 items-center gap-1 border-b [&>section]:min-w-0 [&>section]:flex-row [&>section]:items-center',
		className,
	]}
>
	<Section.Scope>
		<definition.component
			{partID}
			{resourceName}
		/>
		<Section.Errors />
	</Section.Scope>
</div>
