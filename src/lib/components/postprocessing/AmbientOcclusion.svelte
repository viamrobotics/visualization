<!--
@component
Ambient occlusion for the surfaces on `AMBIENT_OCCLUSION_LAYER`. Two half-resolution
pre-passes, one over opaque surfaces and one over translucent ones, feed two SSAO passes,
each blurred within the frame, so neither needs accumulation across the on-demand
renderer's sparse frames:

- opaque surfaces only, which is what opaque surfaces are darkened by
- every surface, merging both pre-passes by depth, which is what translucent surfaces
  are darkened by, on their nearest wall only

The occlusion darkens only each material's indirect light, which in realistic mode is the
environment map's fill, so a surface the key light hits keeps its color.

Mount inside `<Postprocessing>`.
-->
<script lang="ts">
	import { isInstanceOf, useTask, useThrelte } from '@threlte/core/webgpu'

	import { useCameraControls } from '#lib/hooks/useControls.svelte.js'
	import { useSettings } from '#lib/hooks/useSettings.svelte.js'
	import { ambientOcclusionRadius } from '#lib/three/ambientOcclusionRadius.js'
	import { createOcclusionPasses } from '#lib/three/createOcclusionPasses.js'
	import { surfaceOcclusionContext } from '#lib/three/surfaceOcclusionContext.js'

	import { usePostprocessing } from './usePostprocessing.svelte.js'

	const { renderer, scene, camera, invalidate } = useThrelte()
	const controls = useCameraControls()
	const settings = useSettings()
	const { scenePass } = usePostprocessing()

	// SSAO captures the camera's projection, so a camera swap rebuilds both passes.
	// `camera.current` reads untracked, so the store subscription is what follows the swap.
	const occlusionPasses = $derived(
		createOcclusionPasses(scene, $camera, {
			reversedDepth: renderer.reversedDepthBuffer,
		})
	)

	$effect(() => {
		const passes = occlusionPasses

		scenePass.contextNode = surfaceOcclusionContext({
			opaque: passes.opaque.getTextureNode(),
			combined: passes.combined.getTextureNode(),
			combinedDepth: passes.combinedDepth,
		})
		scenePass.needsUpdate = true
		invalidate()

		return () => {
			scenePass.contextNode = null
			scenePass.needsUpdate = true
			passes.dispose()
			invalidate()
		}
	})

	$effect(() => {
		const intensity = settings.current.ambientOcclusionIntensity
		const { opaque, combined } = occlusionPasses

		opaque.intensity.value = intensity
		combined.intensity.value = intensity
		invalidate()
	})

	// Runs on every frame but never asks for one: the radius only changes when the camera moves, which already invalidates.
	useTask(
		() => {
			const current = camera.current

			if (
				!isInstanceOf(current, 'PerspectiveCamera') &&
				!isInstanceOf(current, 'OrthographicCamera')
			) {
				return
			}

			const targetDistance = controls.current?.distance ?? current.position.length()
			const radius = ambientOcclusionRadius(current, targetDistance)

			occlusionPasses.opaque.radius.value = radius
			occlusionPasses.combined.radius.value = radius
		},
		{ autoInvalidate: false }
	)
</script>
