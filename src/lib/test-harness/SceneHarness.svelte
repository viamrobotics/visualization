<!--
@component

The real `<App>` at a fixed size, with `<SceneProbe>` and any `plugins` mounted inside it. Specs
mount it through `mountScene`, never directly.
-->
<script lang="ts">
	import type { Component } from 'svelte'

	import App from '#lib/components/App.svelte'

	import type { SceneContexts } from './mountScene'

	import SceneProbe from './SceneProbe.svelte'

	interface Props {
		plugins: Component[]
		onready: (contexts: SceneContexts) => void
	}

	const { plugins, onready }: Props = $props()
</script>

<div style="width: 640px; height: 480px">
	<App inputBindingsEnabled={false}>
		<SceneProbe {onready} />
		{#each plugins as Plugin, index (index)}
			<Plugin />
		{/each}
	</App>
</div>
