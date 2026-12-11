<!--
@component

The details panel for the selection, shown unless the active mode shows its own.
-->
<script lang="ts">
	import { useEnvironment } from '#lib/hooks/useEnvironment.svelte.js'
	import { useSelectionOrder } from '#lib/hooks/useSelectionOrder.svelte.js'

	import FramelessComponentDetails from './FramelessComponentDetails.svelte'
	import { isFramelessSelection } from './isFramelessSelection'
	import SelectionDetails from './SelectionDetails.svelte'

	const environment = useEnvironment()
	const selected = useSelectionOrder()
</script>

{#if !environment.modeOwnsDetails}
	{#if isFramelessSelection(selected.current)}
		<FramelessComponentDetails entities={selected.current} />
	{:else if selected.current.length > 0}
		<SelectionDetails entities={selected.current} />
	{/if}
{/if}
