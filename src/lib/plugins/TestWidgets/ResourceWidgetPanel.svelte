<script lang="ts">
	import type { ResourceName } from '@viamrobotics/sdk'

	import { useThrelte } from '@threlte/core/webgpu'
	import {
		HEIGHT_BAND_PX,
		type ResourceWidgetDefinition,
		WIDTH_CLASS_PX,
	} from '@viamrobotics/test-widgets'

	import FloatingPanel from '#lib/components/overlay/FloatingPanel.svelte'
	import { usePartID } from '#lib/hooks/usePartID.svelte.js'

	import { collectResourceWidgets } from './collectResourceWidgets'
	import { groupResourceWidgets, STOP_WIDGET_ID } from './groupResourceWidgets'
	import ResourceStopBar from './ResourceStopBar.svelte'
	import ResourceTypeBadge from './ResourceTypeBadge.svelte'
	import { useTestWidgets, type WidgetRect } from './useTestWidgets.svelte'

	interface Props {
		resource: ResourceName
		widgetId: string
		definition: ResourceWidgetDefinition
		title: string
		stackIndex: number
	}

	const { resource, widgetId, definition, title, stackIndex }: Props = $props()

	const store = useTestWidgets()
	const partID = usePartID()
	const { dom } = useThrelte()

	const CASCADE_STEP = 40

	// A resource that moves keeps its Stop widget above whichever other widget the panel shows.
	const stop = $derived(
		widgetId === STOP_WIDGET_ID
			? undefined
			: groupResourceWidgets(collectResourceWidgets(resource)).stop
	)

	// A widget's declared size is its own box. The panel adds its header (h-9) and the
	// body's padding (p-2) around it.
	const HEADER_HEIGHT = 36
	const BODY_PADDING = 16
	// An `xl` widget has no height bound and scrolls inside the box it is given.
	const UNBOUNDED_HEIGHT = HEIGHT_BAND_PX.lg
	// The stop bar: a 34px button row, its padding (p-2), and its bottom border.
	const STOP_BAR_HEIGHT = 51

	// Opens at the widget's narrowest layout and the tallest height of its band. Saved
	// geometry still wins over this default.
	const baseSize = $derived.by(() => {
		const { width, height } = definition.size
		const bodyHeight = height === 'xl' ? UNBOUNDED_HEIGHT : HEIGHT_BAND_PX[height]
		const stopHeight = stop ? STOP_BAR_HEIGHT : 0

		return {
			width: WIDTH_CLASS_PX[width.min] + BODY_PADDING,
			height: bodyHeight + stopHeight + HEADER_HEIGHT + BODY_PADDING,
		}
	})

	const savedRect = $derived(store.rectFor(partID.current, resource.name, widgetId))
	const defaultPosition = $derived(
		savedRect
			? { x: savedRect.x, y: savedRect.y }
			: {
					x: Math.max(16, dom.clientWidth - baseSize.width - 16),
					y: 48 + (stackIndex % 8) * CASCADE_STEP,
				}
	)

	const defaultSize = $derived(
		savedRect ? { width: savedRect.width, height: savedRect.height } : baseSize
	)

	const currentRect = $derived(savedRect ?? { ...defaultPosition, ...defaultSize })

	let isOpen = $state(true)

	$effect(() => {
		if (isOpen) return
		store.setOpen(partID.current, resource.name, widgetId, false)
	})

	const saveRect = (rect: WidgetRect) => {
		store.saveRect(partID.current, resource.name, widgetId, rect)
	}
</script>

<FloatingPanel
	bind:isOpen
	{title}
	{defaultPosition}
	{defaultSize}
	resizable
	bodyClass="flex flex-col bg-white"
	onPositionChangeEnd={(details) =>
		saveRect({ ...currentRect, x: details.position.x, y: details.position.y })}
	onSizeChangeEnd={(details) =>
		saveRect({ ...currentRect, width: details.size.width, height: details.size.height })}
>
	{#snippet headerPrefix()}
		<ResourceTypeBadge subtype={resource.subtype} />
	{/snippet}

	{#if stop}
		<ResourceStopBar
			class="p-2"
			definition={stop.definition}
			partID={partID.current}
			resourceName={resource.name}
		/>
	{/if}

	<div class="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 text-xs">
		<definition.component
			partID={partID.current}
			resourceName={resource.name}
		/>
	</div>
</FloatingPanel>
