import { DepthTexture, FloatType, NoToneMapping, type PerspectiveCamera, type Scene } from 'three'
import {
	float,
	perspectiveDepthToViewZ,
	sRGBTransferEOTF,
	texture,
	uniform,
	vec3,
	viewportUV,
} from 'three/tsl'
import { NodeMaterial, QuadMesh, RenderTarget, type WebGPURenderer } from 'three/webgpu'

import { type CanvasRect, drawInRect } from './drawInRect'

/**
 * Draws what a camera's depth sensor would report: each pixel's distance along the optical
 * axis, white at the camera fading linearly to black at `maxDepthM` and beyond. Surfaces
 * nothing hits read black, like a sensor pixel with no return.
 *
 * The scene renders into an offscreen depth buffer the size of the region, which is then
 * drawn into that region of the canvas. Dispose it once it is no longer drawn.
 */
export class DepthView {
	private readonly target = new RenderTarget(1, 1, {
		depthTexture: new DepthTexture(1, 1, FloatType),
	})
	private readonly near = uniform(0.01)
	private readonly far = uniform(1000)
	private readonly maxDepth = uniform(1)
	private readonly material = new NodeMaterial()
	private readonly quad = new QuadMesh(this.material)

	constructor() {
		const depth = texture(this.target.depthTexture!, viewportUV).x
		const distance = float(perspectiveDepthToViewZ(depth, this.near, this.far)).negate()
		const brightness = distance.div(this.maxDepth).clamp(0, 1).oneMinus()

		// Decoded so the canvas's sRGB output shows a gray level linear in distance.
		this.material.fragmentNode = sRGBTransferEOTF(vec3(brightness))
	}

	get maxDepthM(): number {
		return this.maxDepth.value
	}

	set maxDepthM(meters: number) {
		this.maxDepth.value = meters
	}

	render(renderer: WebGPURenderer, scene: Scene, camera: PerspectiveCamera, rect: CanvasRect) {
		const pixelRatio = renderer.getPixelRatio()
		this.target.setSize(
			Math.max(1, Math.round(rect.width * pixelRatio)),
			Math.max(1, Math.round(rect.height * pixelRatio))
		)
		this.near.value = camera.near
		this.far.value = camera.far

		const previousTarget = renderer.getRenderTarget()
		renderer.setRenderTarget(this.target)
		renderer.render(scene, camera)
		renderer.setRenderTarget(previousTarget)

		drawInRect(renderer, rect, () => {
			// The WebGPU renderer tone maps in its output pass and ignores `material.toneMapped`, so
			// it is switched off here. Tone mapping would bend the linear scale the gray level encodes.
			const toneMapping = renderer.toneMapping
			renderer.toneMapping = NoToneMapping
			this.quad.render(renderer)
			renderer.toneMapping = toneMapping
		})
	}

	dispose() {
		this.target.depthTexture?.dispose()
		this.target.dispose()
		this.material.dispose()
	}
}
