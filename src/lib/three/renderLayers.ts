import type { TransformControls } from 'three/addons/controls/TransformControls.js'

/** Helpers that belong in the interactive editor view, but not sensor/POV views. */
export const TRANSFORM_CONTROLS_LAYER = 1

/**
 * Solid surfaces that darken their neighbors under ambient occlusion. Enabled alongside
 * the default layer, so every camera still draws them. Points, lines and helpers stay
 * off it, because a pre-pass that saw them would ring them with dark halos.
 */
export const AMBIENT_OCCLUSION_LAYER = 2

export const isolateTransformControls = (controls: TransformControls) => {
	controls.getHelper().traverse((object) => object.layers.set(TRANSFORM_CONTROLS_LAYER))
	controls.getRaycaster().layers.enable(TRANSFORM_CONTROLS_LAYER)
}
