<script lang="ts">
	import { T, useTask, useThrelte } from '@threlte/core/webgpu'
	import { View } from '@threlte/extras/webgpu'
	import { type Entity } from 'koota'
	import { Matrix4 } from 'three'

	import { traits, useTrait } from '#lib/ecs/index.js'
	import { DepthView } from '#lib/three/DepthView.js'
	import { PinholeCamera } from '#lib/three/PinholeCamera.js'

	import { APPROXIMATE_FOV_DEG, formatPovNote, type PovMode } from './frame-pov'

	interface Props {
		entity: Entity
		mode: PovMode

		/** The depth drawn black in depth mode, in meters. */
		maxDepthM: number
	}

	const { entity, mode, maxDepthM }: Props = $props()

	const { scene, renderer, canvas, renderStage, autoRenderTask, invalidate } = useThrelte()

	const cameraTrait = useTrait(() => entity, traits.Camera)

	let viewEl = $state.raw<HTMLDivElement>()

	const intrinsics = $derived(cameraTrait.current?.intrinsics)

	// Three.js cameras look down -Z. Viam camera frames put the optical axis along
	// +Z with image-down along +Y, so a 180° rotation around X aligns the render
	// with what a sensor at this frame would see.
	const VIAM_TO_THREE_CAMERA = new Matrix4().makeRotationX(Math.PI)

	const camera = new PinholeCamera(APPROXIMATE_FOV_DEG, 1, 0.01, 1000)
	camera.up.set(0, 0, 1)

	$effect(() => {
		camera.intrinsics = intrinsics
		camera.updateProjectionMatrix()
		invalidate()
	})

	const depthView = new DepthView()

	$effect(() => {
		depthView.maxDepthM = maxDepthM
		invalidate()
	})

	// Switching modes swaps which task draws the box, and neither redraws until the next frame.
	$effect(() => {
		void mode
		invalidate()
	})

	$effect(() => {
		return () => depthView.dispose()
	})

	const composed = new Matrix4()

	const { task: placeCameraTask } = useTask(
		() => {
			if (!viewEl) return
			const worldMat = entity.get(traits.WorldMatrix)
			const { clientWidth, clientHeight } = viewEl
			if (!worldMat || clientWidth <= 0 || clientHeight <= 0) return

			composed.multiplyMatrices(worldMat, VIAM_TO_THREE_CAMERA)
			composed.decompose(camera.position, camera.quaternion, camera.scale)

			// <View> leaves aspect to the camera. Intrinsics fix their own, and the box is sized to match.
			camera.aspect = clientWidth / clientHeight
			camera.updateProjectionMatrix()
			camera.updateMatrixWorld(true)
		},
		{ stage: renderStage, autoInvalidate: false }
	)

	useTask(
		() => {
			if (!viewEl || renderer.xr.isPresenting) return

			const view = viewEl.getBoundingClientRect()
			const bounds = canvas.getBoundingClientRect()
			if (view.width <= 0 || view.height <= 0) return

			depthView.render(renderer, scene, camera, {
				x: view.left - bounds.left,
				y: view.top - bounds.top,
				width: view.width,
				height: view.height,
			})
		},
		{
			stage: renderStage,
			after: [autoRenderTask, placeCameraTask],
			autoInvalidate: false,
			running: () => mode === 'depth',
		}
	)
</script>

<div
	bind:this={viewEl}
	class="absolute inset-0 block h-full w-full"
></div>

<p
	class="text-subtle-1 pointer-events-none absolute right-1 bottom-1 z-1 rounded bg-white/80 px-1 text-xs"
>
	{formatPovNote(intrinsics)}
</p>

{#if mode === 'color'}
	<View
		dom={viewEl}
		{scene}
	>
		<T
			is={camera}
			makeDefault
		/>
	</View>
{/if}
