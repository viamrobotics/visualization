<script lang="ts">
	import { useTask, useThrelte } from '@threlte/core/webgpu'
	import { type Entity } from 'koota'
	import { Matrix4 } from 'three'

	import { traits, useTrait } from '#lib/ecs/index.js'
	import { useViewExclusions } from '#lib/hooks/useViewExclusions.js'
	import { DepthView } from '#lib/three/DepthView.js'
	import { drawInRect } from '#lib/three/drawInRect.js'
	import { PinholeCamera } from '#lib/three/PinholeCamera.js'

	import { APPROXIMATE_FOV_DEG, type PovMode } from './frame-pov'

	interface Props {
		entity: Entity
		mode: PovMode

		/** The depth drawn black in depth mode, in meters. */
		maxDepthM: number
	}

	const { entity, mode, maxDepthM }: Props = $props()

	const { scene, renderer, canvas, renderStage, autoRenderTask, invalidate } = useThrelte()

	const viewExclusions = useViewExclusions('<FramePovView>')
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

	// The box redraws only with the next frame, so a mode switch asks for one.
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

			// Read by the fallback projection only. Intrinsics fix their own aspect, and the box is sized to match.
			camera.aspect = clientWidth / clientHeight
			camera.updateProjectionMatrix()
			camera.updateMatrixWorld(true)
		},
		{ stage: renderStage, autoInvalidate: false }
	)

	// Drawn by hand instead of through <View>, so the frame's own geometry can be left out: the
	// view starts inside it, and would otherwise show only its interior.
	useTask(
		() => {
			if (!viewEl || renderer.xr.isPresenting) return

			const view = viewEl.getBoundingClientRect()
			const bounds = canvas.getBoundingClientRect()
			if (view.width <= 0 || view.height <= 0) return

			const rect = {
				x: view.left - bounds.left,
				y: view.top - bounds.top,
				width: view.width,
				height: view.height,
			}

			viewExclusions.drawWithout([entity], () => {
				if (mode === 'depth') {
					depthView.render(renderer, scene, camera, rect)
				} else {
					drawInRect(renderer, rect, () => renderer.render(scene, camera))
				}
			})
		},
		{
			stage: renderStage,
			after: [autoRenderTask, placeCameraTask],
			autoInvalidate: false,
		}
	)
</script>

<div
	bind:this={viewEl}
	class="absolute inset-0 block h-full w-full"
></div>
