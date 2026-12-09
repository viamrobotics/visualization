import type { Node, TextureNode } from 'three/webgpu'

import {
	abs,
	cameraProjectionMatrixInverse,
	context,
	float,
	getViewPosition,
	positionView,
	screenUV,
	select,
} from 'three/tsl'

import type { SampledNode } from './createOcclusionPasses'

/**
 * How far, as a share of its view distance, a translucent fragment may sit from the nearest
 * surface at its pixel and still count as that surface. Two shells 1 cm apart 5 m away
 * differ by 0.2%, so this tells them apart while absorbing depth-buffer rounding.
 */
const FRONT_SURFACE_TOLERANCE = 0.001

interface SurfaceOcclusion {
	/** Occlusion among opaque surfaces only, in `.r`. */
	opaque: TextureNode
	/** Occlusion among every surface, opaque and translucent, in `.r`. */
	combined: TextureNode
	/** The depth of the nearest surface of either kind at each pixel. */
	combinedDepth: SampledNode
}

/**
 * A scene pass context that darkens each material's indirect light by the occlusion meant
 * for it. An opaque surface takes opaque-only occlusion, so a translucent collider around a
 * CAD model never darkens the model. A translucent surface takes the combined occlusion,
 * but only where it is the nearest surface at its pixel. A shell's far wall, or a shell seen
 * through another, would otherwise wear the occlusion of the surface in front of it.
 */
export const surfaceOcclusionContext = ({ opaque, combined, combinedDepth }: SurfaceOcclusion) => {
	const opaqueOcclusion = opaque.sample(screenUV).r
	const translucentOcclusion = nearestSurfaceOnly(combined.sample(screenUV).r, combinedDepth)

	return context({
		getAO: (
			inputNode: Node<'float'> | null,
			{ material }: { material: { transparent: boolean } }
		) => {
			const occlusion = material.transparent ? translucentOcclusion : opaqueOcclusion
			return inputNode === null ? occlusion : inputNode.mul(occlusion)
		},
	})
}

const nearestSurfaceOnly = (
	occlusion: Node<'float'>,
	combinedDepth: SurfaceOcclusion['combinedDepth']
): Node<'float'> => {
	const nearestDepth = combinedDepth.sample(screenUV).r
	const nearestViewZ = getViewPosition(screenUV, nearestDepth, cameraProjectionMatrixInverse).z
	const fragmentViewZ = positionView.z

	const isNearest = abs(fragmentViewZ.sub(nearestViewZ)).lessThanEqual(
		abs(fragmentViewZ).mul(FRONT_SURFACE_TOLERANCE)
	)

	return select(isNearest, occlusion, float(1))
}
