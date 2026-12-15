<!--
@component

Reads the scene's contexts from inside `<App>` and hands them to a spec. Context reaches
only descendants, so a spec cannot read them from outside the tree it mounted.

It also stops the scene from drawing before the first frame. Specs assert scene state, not
pixels, and under SwiftShader one draw of the realistic pipeline costs seconds.
-->
<script lang="ts">
	import { useTask, useThrelte } from '@threlte/core/webgpu'
	import { untrack } from 'svelte'

	import { useShapeBatches } from '#lib/components/Entities/useShapeBatches.js'
	import { useWorld } from '#lib/ecs/index.js'
	import { useSettings } from '#lib/hooks/useSettings.svelte.js'

	import type { SceneContexts } from './mountScene'

	interface Props {
		onready: (contexts: SceneContexts) => void
	}

	const { onready }: Props = $props()

	const threlte = useThrelte()
	const world = useWorld()
	const shapes = useShapeBatches()
	const settings = useSettings()

	threlte.renderMode.set('manual')
	threlte.autoRender.set(false)
	// `<Postprocessing>` draws from its own task, which `autoRender` does not stop.
	settings.current.ambientOcclusion = false

	const frameWaiters = new Set<() => void>()

	function waitForNextFrame() {
		const { promise, resolve } = Promise.withResolvers<void>()
		frameWaiters.add(resolve)
		return promise
	}

	// In the render stage, which runs only on frames the scheduler lets through, after the render task.
	useTask(
		() => {
			for (const resolve of frameWaiters) resolve()
			frameWaiters.clear()
		},
		{ stage: threlte.renderStage, after: threlte.autoRenderTask, autoInvalidate: false }
	)

	$effect(() => {
		untrack(() => onready({ world, threlte, shapes, waitForNextFrame }))
	})
</script>
