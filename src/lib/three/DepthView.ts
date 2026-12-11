import { DepthTexture, FloatType, type PerspectiveCamera, type Scene, Vector4 } from 'three'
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

/** A region of the canvas in CSS pixels, with `y` measured down from the top, as WebGPU does. */
export interface CanvasRect {
	x: number
	y: number
	width: number
	height: number
}

const savedViewport = new Vector4()
const savedScissor = new Vector4()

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
		// Tone mapping would bend the linear scale the gray level encodes.
		this.material.toneMapped = false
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

		renderer.getViewport(savedViewport)
		renderer.getScissor(savedScissor)
		const wasScissorTesting = renderer.getScissorTest()

		renderer.setViewport(rect.x, rect.y, rect.width, rect.height)
		renderer.setScissor(rect.x, rect.y, rect.width, rect.height)
		renderer.setScissorTest(true)
		this.quad.render(renderer)

		renderer.setViewport(savedViewport)
		renderer.setScissor(savedScissor)
		renderer.setScissorTest(wasScissorTesting)
	}

	dispose() {
		this.target.depthTexture?.dispose()
		this.target.dispose()
		this.material.dispose()
	}
}
