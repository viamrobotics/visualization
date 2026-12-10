import type { CameraControlsRef } from '@threlte/extras/webgpu'
import type { Vector3Tuple } from 'three'

import { getContext, setContext } from 'svelte'
import { on } from 'svelte/events'

const TRANSFORM_CONTROLS_KEY = Symbol('tranform-controls-context')
const CAMERA_CONTROLS_KEY = Symbol('camera-controls-context')

export interface CameraPose {
	position: Vector3Tuple
	lookAt: Vector3Tuple
}

interface CameraControlsContext {
	current: CameraControlsRef | undefined
	set(current: CameraControlsRef): void
	setPose(pose: CameraPose, animate?: boolean): void
	setInitialPose(): void
	setZoom(zoom: number): void
}

export const provideCameraControls = (initialCameraPose: () => CameraPose | undefined) => {
	let controls = $state.raw<CameraControlsRef>()

	const setPose = (pose: CameraPose, animate = false) => {
		if (!controls) return

		const [x, y, z] = pose.position
		const [lookAtX, lookAtY, lookAtZ] = pose.lookAt

		controls.setPosition(x, y, z, animate)
		controls.setLookAt(x, y, z, lookAtX, lookAtY, lookAtZ, animate)
	}

	const setZoom = (zoom: number) => {
		controls?.zoomTo(zoom)
	}

	const setInitialPose = () => {
		if (!controls) return

		const pose = initialCameraPose()
		setPose(pose ?? { position: [3, 3, 3], lookAt: [0, 0, 0] }, true)
	}

	$effect(() => {
		const pose = initialCameraPose()

		if (pose) {
			setPose(pose)
		}
	})

	setContext<CameraControlsContext>(CAMERA_CONTROLS_KEY, {
		get current() {
			return controls
		},
		set(current) {
			controls = current
		},
		setPose,
		setInitialPose,
		setZoom,
	})
}

export const useCameraControls = (): CameraControlsContext => {
	return getContext<CameraControlsContext>(CAMERA_CONTROLS_KEY)
}

interface TransformControlsContext {
	readonly active: boolean
	/**
	 * True while a gizmo drag is active, and from its release until the click that release
	 * produces. Scene click handlers check this so ending a drag never selects or deselects.
	 */
	readonly isClaimingClick: boolean
	setActive: (value: boolean) => void
}

export const provideTransformControls = () => {
	let active = $state(false)
	// Not $state: read only inside click handlers, never rendered.
	let isReleasePending = false

	// A gizmo releases on pointerup, which the browser dispatches before the click. Window
	// listeners run after the canvas's, so the click lands while the release is still pending.
	// Clearing on the next pointerdown too covers a release off the canvas, which fires no click.
	$effect(() => {
		const clearRelease = () => {
			isReleasePending = false
		}
		const offClick = on(window, 'click', clearRelease)
		const offPointerDown = on(window, 'pointerdown', clearRelease, { capture: true })
		return () => {
			offClick()
			offPointerDown()
		}
	})

	setContext<TransformControlsContext>(TRANSFORM_CONTROLS_KEY, {
		get active() {
			return active
		},
		get isClaimingClick() {
			return active || isReleasePending
		},
		setActive(value: boolean) {
			if (active && !value) {
				isReleasePending = true
			}
			active = value
		},
	})
}

export const useTransformControls = (): TransformControlsContext => {
	return getContext<TransformControlsContext>(TRANSFORM_CONTROLS_KEY)
}
