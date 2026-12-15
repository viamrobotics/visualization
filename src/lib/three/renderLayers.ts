import type { TransformControls } from 'three/addons/controls/TransformControls.js'

/**
 * Annotations only the editor's main camera draws, such as transform gizmos and coverage
 * frusta. A point-of-view render leaves them out, since a real camera would not see them.
 */
export const EDITOR_HELPERS_LAYER = 1

/**
 * Solid surfaces that darken their neighbors under ambient occlusion. Enabled alongside
 * the default layer, so every camera still draws them. Points, lines and helpers stay
 * off it, because a pre-pass that saw them would ring them with dark halos.
 */
export const AMBIENT_OCCLUSION_LAYER = 2

export const isolateTransformControls = (controls: TransformControls) => {
	controls.getHelper().traverse((object) => object.layers.set(EDITOR_HELPERS_LAYER))
	controls.getRaycaster().layers.enable(EDITOR_HELPERS_LAYER)
}
