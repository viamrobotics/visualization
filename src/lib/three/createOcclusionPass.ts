import type SSAONode from 'three/addons/tsl/display/SSAONode.js'

import { type Camera, DoubleSide, Layers, type Scene, UnsignedByteType } from 'three'
import { ssao } from 'three/addons/tsl/display/SSAONode.js'
import {
	context,
	mrt,
	normalView,
	packNormalToRGB,
	pass,
	sample,
	unpackRGBToNormal,
} from 'three/tsl'
import { Lighting, MeshBasicNodeMaterial, type Node, type TextureNode } from 'three/webgpu'

import { AMBIENT_OCCLUSION_LAYER } from './renderLayers'

export interface OcclusionPass {
	/** The SSAO node, for tuning its uniforms, such as `radius`, per frame. */
	readonly ssao: SSAONode
	/** The blurred occlusion, with 1 unoccluded and 0 fully occluded in `.r`. */
	readonly occlusion: TextureNode
	/** The depth of the nearest surface the pre-pass drew, in the renderer's depth convention. */
	readonly depth: TextureNode
	dispose(): void
}

/**
 * Builds a depth and normal pre-pass over `AMBIENT_OCCLUSION_LAYER` and the SSAO that reads
 * it. SSAO blurs its own result within the frame, so it needs none of the accumulation across
 * frames that the on-demand renderer cannot supply.
 *
 * Translucent surfaces write no depth when drawn, so with `includeTranslucent` the pre-pass
 * draws every surface through one depth-writing material instead of each surface's own.
 * The depth test then leaves the nearest surface at each pixel, opaque or translucent.
 *
 * SSAO renders the pre-pass from inside the scene pass's draw loop, which shapes two settings:
 *
 * - Each pre-pass gets its own `Lighting`. The renderer caches one render list per scene,
 *   camera and lighting, so a shared list would be refilled under the loop still walking it.
 * - Each pre-pass gets its own context. A pass without one inherits the scene pass's, so its
 *   materials would sample occlusion too, and the translucent ones would read the depth
 *   texture the pre-pass is writing. WebGPU rejects that, and discards the whole pass.
 */
export const createOcclusionPass = (
	scene: Scene,
	camera: Camera,
	{ includeTranslucent }: { includeTranslucent: boolean }
): OcclusionPass => {
	const occluderLayers = new Layers()
	occluderLayers.set(AMBIENT_OCCLUSION_LAYER)

	const prePass = pass(scene, camera)
	prePass.setLayers(occluderLayers)
	prePass.lighting = new Lighting()
	prePass.contextNode = context({ getAO: (inputNode: Node<'float'> | null) => inputNode })
	prePass.transparent = includeTranslucent
	prePass.setMRT(mrt({ output: packNormalToRGB(normalView) }))

	// A packed normal fits 8 bits a channel, a quarter of the bandwidth of the float default.
	prePass.getTexture('output').type = UnsignedByteType

	const depthWritingMaterial = includeTranslucent ? createDepthWritingMaterial() : undefined
	prePass.overrideMaterial = depthWritingMaterial ?? null

	const depth = prePass.getTextureNode('depth')
	const normal = sample((uv) => unpackRGBToNormal(prePass.getTextureNode().sample(uv)))

	const ssaoNode = ssao(depth, normal, camera)

	return {
		ssao: ssaoNode,
		occlusion: ssaoNode.getTextureNode(),
		depth,
		dispose: () => {
			ssaoNode.dispose()
			prePass.dispose()
			depthWritingMaterial?.dispose()
		},
	}
}

/**
 * The renderer copies `transparent` onto an override from each surface's own material, but
 * keeps the override's `side` and `depthWrite`. Its opacity stays 1, so a blended write
 * still replaces the normal beneath it. One side per draw is enough, since the depth test
 * keeps whichever wall is nearer.
 */
const createDepthWritingMaterial = (): MeshBasicNodeMaterial => {
	const material = new MeshBasicNodeMaterial({ side: DoubleSide, depthWrite: true })
	material.forceSinglePass = true
	return material
}
