<!--
@component

Mounts the batches every primitive renderer draws into. `<SceneProviders>` creates
and provides them. `Boxes`, `Capsules`, `Cylinders`, and `Spheres` allocate instances
rather than owning meshes. Opaque shapes share one batch in the opaque pass, and
translucent ones share another, so one depth sort covers every translucent
primitive in the scene.

The faces batches are the pointer-interaction surface: each raycasts per instance
(skipping invisible ones) and stamps `batchId` on each hit, which `entityAt`
maps back to the entity.
-->
<script lang="ts">
	import type { Snippet } from 'svelte'

	import { T } from '@threlte/core/webgpu'

	import { useViewExclusions } from '#lib/hooks/useViewExclusions.js'

	import { useInstancedEntityEvents } from './hooks/useEntityEvents.svelte'
	import { useSurfaceMaterials } from './hooks/useSurfaceMaterials.svelte'
	import { useShapeBatches } from './useShapeBatches'

	interface Props {
		children: Snippet
	}

	const { children }: Props = $props()

	const shapes = useShapeBatches()
	const viewExclusions = useViewExclusions('<ShapeBatches>')

	const passes = [shapes.opaque, shapes.translucent]

	useSurfaceMaterials(passes.map((pass) => ({ mesh: pass.faces, parameters: pass.faceParameters })))

	$effect(() => viewExclusions.register(shapes.hideEntities))

	const events = useInstancedEntityEvents((event) =>
		event.batchId === undefined ? undefined : shapes.entityAt(event.object, event.batchId)
	)
</script>

<!--
`bvh={{ enabled: false }}` on every batch: the plugin would replace `raycast` with
three-mesh-bvh's, and `BatchedMesh`'s own per-instance raycast is what stamps
`batchId`.
-->
{#each passes as pass (pass.faces.id)}
	<T
		is={pass.faces}
		bvh={{ enabled: false }}
		{...events}
	/>

	<T
		is={pass.edges}
		bvh={{ enabled: false }}
		raycast={() => null}
	/>
{/each}

{@render children()}
