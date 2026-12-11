<script lang="ts">
	import type { OrthographicCamera, PerspectiveCamera } from 'three'

	import { isInstanceOf, useThrelte } from '@threlte/core/webgpu'
	import { CameraControls, type CameraControlsRef, Gizmo } from '@threlte/extras/webgpu'
	import CameraControlsImpl from 'camera-controls'
	import { MathUtils } from 'three'

	import { useCameraControls, useTransformControls } from '#lib/hooks/useControls.svelte.js'
	import { useEnvironment } from '#lib/hooks/useEnvironment.svelte.js'
	import { useSettings } from '#lib/hooks/useSettings.svelte.js'
	import {
		computeOrthographicZoom,
		computePerspectiveDistance,
		measureViewHeight,
	} from '#lib/three/cameraViewHeight.js'

	import InputBindings from './InputBindings.svelte'

	const { camera, size } = useThrelte()
	const cameraControls = useCameraControls()
	const environment = useEnvironment()
	const settings = useSettings()
	const transformControls = useTransformControls()

	const inputBindingsEnabled = $derived(environment.current.inputBindingsEnabled)

	let viewedCamera: PerspectiveCamera | OrthographicCamera | undefined

	// The controls follow a camera swap with their target and orbit, but not with how much of
	// the scene the view shows, which perspective sets by distance and orthographic by zoom.
	$effect(() => {
		const next = $camera
		const previous = viewedCamera
		const controls = cameraControls.current

		if (!isViewCamera(next)) return

		viewedCamera = next

		if (!controls) return

		mapZoomInput(controls, next)

		if (!previous || isPerspective(previous) === isPerspective(next)) return

		matchViewHeight(controls, previous, next)
	})

	function isViewCamera(value: unknown): value is PerspectiveCamera | OrthographicCamera {
		return isInstanceOf(value, 'PerspectiveCamera') || isInstanceOf(value, 'OrthographicCamera')
	}

	function isPerspective(
		value: PerspectiveCamera | OrthographicCamera
	): value is PerspectiveCamera {
		return isInstanceOf(value, 'PerspectiveCamera')
	}

	// camera-controls picks wheel and pinch actions from the camera it was built with, and keeps
	// them across a swap. Perspective zooming would change its FOV, so it dollies instead.
	function mapZoomInput(controls: CameraControlsRef, next: PerspectiveCamera | OrthographicCamera) {
		const isNextPerspective = isPerspective(next)
		controls.mouseButtons.wheel = isNextPerspective
			? CameraControlsImpl.ACTION.DOLLY
			: CameraControlsImpl.ACTION.ZOOM
		controls.touches.two = isNextPerspective
			? CameraControlsImpl.ACTION.TOUCH_DOLLY_TRUCK
			: CameraControlsImpl.ACTION.TOUCH_ZOOM_TRUCK
	}

	function matchViewHeight(
		controls: CameraControlsRef,
		previous: PerspectiveCamera | OrthographicCamera,
		next: PerspectiveCamera | OrthographicCamera
	) {
		const viewHeight = measureViewHeight(previous, controls.distance)

		if (isPerspective(next)) {
			controls.zoomTo(1, false)
			controls.dollyTo(computePerspectiveDistance(next, viewHeight), false)
			return
		}

		controls.zoomTo(computeOrthographicZoom(size.current.height, viewHeight), false)
	}
</script>

<CameraControls
	smoothTime={settings.current.cameraSmoothTime}
	draggingSmoothTime={settings.current.cameraDraggingSmoothTime}
	dollyToCursor={settings.current.enableDollyToCursor}
	enabled={!transformControls.active}
	oncreate={(ref) => {
		cameraControls.set(ref)
		;(globalThis as unknown as { MathUtils: typeof MathUtils }).MathUtils = MathUtils
		;(globalThis as unknown as { cameraControls: CameraControlsRef }).cameraControls = ref
	}}
>
	{#snippet children({ ref }: { ref: CameraControlsRef })}
		{#if inputBindingsEnabled}
			<InputBindings cameraControls={ref} />
		{/if}
		<Gizmo placement="bottom-right" />
	{/snippet}
</CameraControls>
