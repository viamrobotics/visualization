import type { WebGPURenderer } from 'three/webgpu'

import { Vector4 } from 'three'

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
 * Runs `draw` with the renderer's viewport and scissor clipped to `rect`, then restores them.
 * For a view drawn into part of the canvas, such as a panel's point-of-view box.
 */
export const drawInRect = (renderer: WebGPURenderer, rect: CanvasRect, draw: () => void) => {
	renderer.getViewport(savedViewport)
	renderer.getScissor(savedScissor)
	const wasScissorTesting = renderer.getScissorTest()

	renderer.setViewport(rect.x, rect.y, rect.width, rect.height)
	renderer.setScissor(rect.x, rect.y, rect.width, rect.height)
	renderer.setScissorTest(true)

	try {
		draw()
	} finally {
		renderer.setViewport(savedViewport)
		renderer.setScissor(savedScissor)
		renderer.setScissorTest(wasScissorTesting)
	}
}
