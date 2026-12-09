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
	select,
	unpackRGBToNormal,
} from 'three/tsl'
import { Lighting, MeshBasicNodeMaterial, type Node, type PassNode } from 'three/webgpu'

import { AMBIENT_OCCLUSION_LAYER } from './renderLayers'

/**
 * The pre-passes' share of the drawing buffer. SSAO itself works at half resolution, so
 * full-resolution depth and normals would mostly go unread.
 */
const PRE_PASS_RESOLUTION_SCALE = 0.5

/**
 * The pre-passes' multisample count. A pass defaults to the renderer's, 4 with antialiasing,
 * but SSAO reads one depth and normal per pixel and blurs the result, so the extra samples
 * would only cost fill and a resolve.
 */
const PRE_PASS_SAMPLES = 0

/** A screen-space input SSAO and the scene pass context can `sample(uv)`. */
export type SampledNode = ReturnType<typeof sample<'vec4'>>

export interface OcclusionPasses {
	/** Occlusion among opaque surfaces only, in `.r`. Its SSAO's uniforms tune per frame. */
	readonly opaque: SSAONode
	/** Occlusion among every surface, opaque and translucent, in `.r`. */
	readonly combined: SSAONode
	/** The depth of the nearest surface of either kind, in the renderer's depth convention. */
	readonly combinedDepth: SampledNode
	dispose(): void
}

/**
 * Builds the occlusion for opaque surfaces and the occlusion for translucent ones from two
 * pre-passes over `AMBIENT_OCCLUSION_LAYER`, one per render list:
 *
 * - opaque surfaces, which alone feed the opaque occlusion
 * - translucent surfaces, merged per pixel with the opaque pre-pass by depth, so the
 *   combined occlusion sees the nearest surface of either kind without drawing the opaque
 *   surfaces twice
 *
 * The merge matches a single pre-pass over both lists: a translucent fragment behind an
 * opaque surface loses the depth comparison as it would lose the depth test.
 *
 * SSAO blurs its own result within the frame, so it needs none of the accumulation across
 * frames that the on-demand renderer cannot supply.
 *
 * @param reversedDepth Whether the renderer clears depth to 0 and keeps the greater depth,
 *   as `reversedDepthBuffer` does. Decides which of two depths is nearer.
 */
export const createOcclusionPasses = (
	scene: Scene,
	camera: Camera,
	{ reversedDepth }: { reversedDepth: boolean }
): OcclusionPasses => {
	const opaquePrePass = createPrePass(scene, camera)
	opaquePrePass.transparent = false

	const depthWritingMaterial = createDepthWritingMaterial()
	const translucentPrePass = createPrePass(scene, camera)
	translucentPrePass.opaque = false
	translucentPrePass.overrideMaterial = depthWritingMaterial

	const opaqueDepth = opaquePrePass.getTextureNode('depth')
	const translucentDepth = translucentPrePass.getTextureNode('depth')
	const opaqueNormal = opaquePrePass.getTextureNode()
	const translucentNormal = translucentPrePass.getTextureNode()

	const isTranslucentNearer = (uv: Node<'vec2'>): Node<'bool'> => {
		const opaque = opaqueDepth.sample(uv).r
		const translucent = translucentDepth.sample(uv).r
		return reversedDepth ? translucent.greaterThan(opaque) : translucent.lessThan(opaque)
	}

	const combinedDepth: SampledNode = sample((uv) =>
		select(isTranslucentNearer(uv), translucentDepth.sample(uv), opaqueDepth.sample(uv))
	)
	const combinedNormal = sample((uv) =>
		unpackRGBToNormal(
			select(isTranslucentNearer(uv), translucentNormal.sample(uv), opaqueNormal.sample(uv))
		)
	)

	const opaque = ssao(
		opaqueDepth,
		sample((uv) => unpackRGBToNormal(opaqueNormal.sample(uv))),
		camera
	)
	const combined = ssao(combinedDepth, combinedNormal, camera)

	return {
		opaque,
		combined,
		combinedDepth,
		dispose: () => {
			opaque.dispose()
			combined.dispose()
			opaquePrePass.dispose()
			translucentPrePass.dispose()
			depthWritingMaterial.dispose()
		},
	}
}

/**
 * A half-resolution depth and packed-normal pass over `AMBIENT_OCCLUSION_LAYER`.
 *
 * SSAO renders its pre-pass from inside the scene pass's draw loop, which shapes two
 * settings:
 *
 * - Each pre-pass gets its own `Lighting`. The renderer caches one render list per scene,
 *   camera and lighting, so a shared list would be refilled under the loop still walking it.
 * - Each pre-pass gets its own context. A pass without one inherits the scene pass's, so its
 *   materials would sample occlusion too, and the translucent ones would read the depth
 *   texture the pre-pass is writing. WebGPU rejects that, and discards the whole pass.
 */
const createPrePass = (scene: Scene, camera: Camera): PassNode => {
	const occluderLayers = new Layers()
	occluderLayers.set(AMBIENT_OCCLUSION_LAYER)

	const prePass = pass(scene, camera, { samples: PRE_PASS_SAMPLES })
	prePass.setLayers(occluderLayers)
	prePass.setResolutionScale(PRE_PASS_RESOLUTION_SCALE)
	prePass.lighting = new Lighting()
	prePass.contextNode = context({ getAO: (inputNode: Node<'float'> | null) => inputNode })
	prePass.setMRT(mrt({ output: packNormalToRGB(normalView) }))

	// A packed normal fits 8 bits a channel, a quarter of the bandwidth of the float default.
	prePass.getTexture('output').type = UnsignedByteType

	return prePass
}

/**
 * Translucent surfaces write no depth when drawn, so their pre-pass draws them through one
 * depth-writing material instead of each surface's own, and the depth test leaves the
 * nearest at each pixel.
 *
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
