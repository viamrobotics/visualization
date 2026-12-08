import type { CameraControlsRef } from '@threlte/extras/webgpu'
import type { Vector3Tuple } from 'three'

import { getContext, setContext } from 'svelte'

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
	active: boolean
	setActive: (value: boolean) => void
}

export const provideTransformControls = () => {
	let isActive = $state(false)

	setContext<TransformControlsContext>(TRANSFORM_CONTROLS_KEY, {
		get active() {
			return isActive
		},
		setActive(value: boolean) {
			isActive = value
		},
	})
}

export const useTransformControls = (): TransformControlsContext => {
	return getContext<TransformControlsContext>(TRANSFORM_CONTROLS_KEY)
}
