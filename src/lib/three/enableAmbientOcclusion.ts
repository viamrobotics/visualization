import type { Mesh, Object3D } from 'three'

import { AMBIENT_OCCLUSION_LAYER } from './renderLayers'

/**
 * Puts `object` on `AMBIENT_OCCLUSION_LAYER` if it is a mesh with a `normal` attribute, and
 * leaves anything else untouched.
 *
 * The occlusion pre-passes write each surface's view normal, which reads that attribute.
 * A glTF mesh may ship without normals and shade flat instead, and the translucent pre-pass
 * draws it with an override material that is not flat-shaded, so it would read a missing
 * attribute. Lines and points have no surface to occlude.
 */
export function enableAmbientOcclusion(object: Object3D): void {
	const mesh = object as Partial<Mesh>
	if (mesh.isMesh !== true || mesh.geometry?.getAttribute('normal') === undefined) return

	object.layers.enable(AMBIENT_OCCLUSION_LAYER)
}
