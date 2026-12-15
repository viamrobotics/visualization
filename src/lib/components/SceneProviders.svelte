<script lang="ts">
	import type { Snippet } from 'svelte'

	import { provideShapeBatches } from '#lib/components/Entities/useShapeBatches.js'
	import { provideAssetLoading, provideHierarchy, provideWorldMatrix } from '#lib/ecs/index.js'
	import { provideTransformControls } from '#lib/hooks/useControls.svelte.js'
	import { provideEventBus } from '#lib/hooks/useEventBus.js'
	import { provideInheritedInvisible } from '#lib/hooks/useInheritedInvisible.svelte.js'
	import { provideLinkedEntities } from '#lib/hooks/useLinked.svelte.js'
	import { provideOpacityOverrides } from '#lib/hooks/useOpacityOverrides.svelte.js'
	import { provideRelationships } from '#lib/hooks/useRelationships.svelte.js'
	import { provideSelectionOrder } from '#lib/hooks/useSelectionOrder.svelte.js'
	import { useSettings } from '#lib/hooks/useSettings.svelte.js'
	import { provideViewExclusions } from '#lib/hooks/useViewExclusions.js'
	import { createShapeBatches } from '#lib/three/shapeBatches.js'
	import { createSurfaceMaterial } from '#lib/three/surfaceShading.js'

	interface Props {
		children: Snippet
	}

	let { children }: Props = $props()

	const settings = useSettings()

	// First, since the providers below publish to it.
	provideEventBus()
	provideTransformControls()

	provideHierarchy()
	provideWorldMatrix()
	provideAssetLoading()
	provideInheritedInvisible()
	provideOpacityOverrides()

	provideRelationships()

	provideLinkedEntities()
	provideSelectionOrder()
	provideViewExclusions()

	// Here rather than in `<ShapeBatches>`, so the batches reach every scene child, not only the shape renderers.
	provideShapeBatches(
		createShapeBatches((parameters) =>
			createSurfaceMaterial(settings.current.renderMode, parameters)
		)
	)
</script>

{@render children()}
