<!--
@component
Renders the scene through a scene pass in place of Threlte's own render, so the effects
mounted as its children can read the scene pass and change the frame.

The pass reaches the canvas on a full-screen quad drawn with the renderer's own tone
mapping and color space, not through `RenderPipeline`. The renderer then draws the frame
into its internal framebuffer target before converting it to the canvas, as Threlte's own
render does. Overlays drawn afterward with `autoClear` off, such as the `<Gizmo>` corner,
composite over that target. `RenderPipeline` writes straight to the canvas and leaves the
target stale, so those overlays would cover the scene with a stale rectangle.

Rendering stays on-demand: the quad renders from Threlte's render stage, which runs only
on invalidated frames. An immersive XR session renders through the renderer directly.
-->
<script lang="ts">
	import type { Snippet } from 'svelte'

	import { useTask, useThrelte } from '@threlte/core/webgpu'
	import { untrack } from 'svelte'
	import { pass } from 'three/tsl'
	import { NodeMaterial, QuadMesh } from 'three/webgpu'

	import { providePostprocessing } from './usePostprocessing.svelte.js'

	interface Props {
		/** The effects. Each reaches the scene pass through `usePostprocessing`. */
		children?: Snippet
	}

	let { children }: Props = $props()

	const { renderer, scene, camera, size, autoRender, autoRenderTask, renderStage, invalidate } =
		useThrelte()

	const scenePass = pass(
		scene,
		untrack(() => camera.current)
	)
	const outputMaterial = new NodeMaterial()
	outputMaterial.fragmentNode = scenePass
	const output = new QuadMesh(outputMaterial)

	providePostprocessing({ scenePass })

	// `camera.current` reads untracked, so the store subscription is what follows a camera swap.
	$effect(() => {
		scenePass.camera = $camera
		invalidate()
	})

	$effect(() => {
		const wasAutoRendering = untrack(() => autoRender.current)
		autoRender.set(false)
		invalidate()

		return () => {
			autoRender.set(wasAutoRendering)
			invalidate()
		}
	})

	$effect(() => {
		return () => {
			outputMaterial.dispose()
			scenePass.dispose()
		}
	})

	useTask(
		() => {
			if (renderer.xr.isPresenting) {
				renderer.render(scene, camera.current)
				return
			}

			// Threlte's own render skips a collapsed canvas the same way.
			if (size.current.width <= 0 || size.current.height <= 0) return

			output.render(renderer)
		},
		// Ahead of the stopped auto-render task, so tasks ordered after it, such as the
		// render stats GPU timer, still run after the frame is drawn.
		{ stage: renderStage, before: autoRenderTask, autoInvalidate: false }
	)
</script>

{@render children?.()}
