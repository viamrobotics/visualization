<!--
@component
Ambient occlusion for the surfaces on `AMBIENT_OCCLUSION_LAYER`. Two pre-passes feed two
SSAO passes at half resolution, each blurred within the frame, so neither needs
accumulation across the on-demand renderer's sparse frames:

- opaque surfaces only, which is what opaque surfaces are darkened by
- every surface, with translucent ones written into depth, which is what translucent
  surfaces are darkened by, on their nearest wall only

The occlusion darkens only each material's indirect light, which in realistic mode is the
environment map's fill, so a surface the key light hits keeps its color.

Mount inside `<Postprocessing>`.
-->
<script lang="ts">
	import { isInstanceOf, useTask, useThrelte } from '@threlte/core/webgpu'

	import { useCameraControls } from '#lib/hooks/useControls.svelte.js'
	import { useSettings } from '#lib/hooks/useSettings.svelte.js'
	import { ambientOcclusionRadius } from '#lib/three/ambientOcclusionRadius.js'
	import { createOcclusionPass } from '#lib/three/createOcclusionPass.js'
	import { surfaceOcclusionContext } from '#lib/three/surfaceOcclusionContext.js'

	import { usePostprocessing } from './usePostprocessing.svelte.js'

	const { scene, camera, invalidate } = useThrelte()
	const controls = useCameraControls()
	const settings = useSettings()
	const { scenePass } = usePostprocessing()

	// SSAO captures the camera's projection, so a camera swap rebuilds both passes.
	const occlusionPasses = $derived({
		opaque: createOcclusionPass(scene, camera.current, { includeTranslucent: false }),
		combined: createOcclusionPass(scene, camera.current, { includeTranslucent: true }),
	})

	$effect(() => {
		const { opaque, combined } = occlusionPasses

		scenePass.contextNode = surfaceOcclusionContext({
			opaque: opaque.occlusion,
			combined: combined.occlusion,
			combinedDepth: combined.depth,
		})
		scenePass.needsUpdate = true
		invalidate()

		return () => {
			scenePass.contextNode = null
			scenePass.needsUpdate = true
			opaque.dispose()
			combined.dispose()
			invalidate()
		}
	})

	$effect(() => {
		const intensity = settings.current.ambientOcclusionIntensity
		const { opaque, combined } = occlusionPasses

		opaque.ssao.intensity.value = intensity
		combined.ssao.intensity.value = intensity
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

			occlusionPasses.opaque.ssao.radius.value = radius
			occlusionPasses.combined.ssao.radius.value = radius
		},
		{ autoInvalidate: false }
	)
</script>
