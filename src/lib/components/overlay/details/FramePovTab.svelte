<script lang="ts">
	import { type Entity } from 'koota'

	import { traits, useTrait } from '#lib/ecs/index.js'

	import { resolvePovAspectRatio } from './frame-pov'
	import FramePovView from './FramePovView.svelte'

	interface Props {
		entity: Entity
	}

	const { entity }: Props = $props()

	const cameraTrait = useTrait(() => entity, traits.Camera)

	const aspectRatio = $derived(resolvePovAspectRatio(cameraTrait.current?.intrinsics))
</script>

<div
	class="relative w-full"
	style:aspect-ratio={aspectRatio}
>
	<FramePovView {entity} />
</div>
