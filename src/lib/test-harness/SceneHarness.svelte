<!--
@component

The real `<App>` at a fixed size, with `<SceneProbe>` mounted inside its scene. Specs mount it
through `mountScene`, never directly.
-->
<script lang="ts">
	import App from '#lib/components/App.svelte'

	import type { SceneContexts } from './mountScene'

	import SceneProbe from './SceneProbe.svelte'

	interface Props {
		onready: (contexts: SceneContexts) => void
	}

	const { onready }: Props = $props()
</script>

<div style="width: 640px; height: 480px">
	<App inputBindingsEnabled={false}>
		<SceneProbe {onready} />
	</App>
</div>
