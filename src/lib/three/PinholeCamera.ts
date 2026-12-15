import { PerspectiveCamera } from 'three'

import { type Intrinsics, isUsableIntrinsics } from '#lib/cameraIntrinsics.js'

/**
 * A perspective camera that can project exactly as a real pinhole sensor does.
 *
 * With usable `intrinsics`, the projection comes from the focal lengths, principal point,
 * and resolution, so the field of view, aspect, and an off-center principal point all match
 * the sensor's image. `fov` and `aspect` are then ignored. Without them, it is a plain
 * `PerspectiveCamera`.
 *
 * Like any Three.js camera it looks down -Z with +Y up. A Viam camera frame looks down +Z
 * with image-down along +Y, so the caller rotates 180° about X to place it.
 */
export class PinholeCamera extends PerspectiveCamera {
	intrinsics: Intrinsics | undefined = undefined

	override updateProjectionMatrix() {
		const { intrinsics } = this
		if (!intrinsics || !isUsableIntrinsics(intrinsics)) {
			super.updateProjectionMatrix()
			return
		}

		const { widthPx, heightPx, focalXPx, focalYPx, centerXPx, centerYPx } = intrinsics
		const { near, far } = this

		// Image rows run down and Three.js +Y runs up, so row 0 is the top of the frustum.
		const left = (-centerXPx / focalXPx) * near
		const right = ((widthPx - centerXPx) / focalXPx) * near
		const top = (centerYPx / focalYPx) * near
		const bottom = (-(heightPx - centerYPx) / focalYPx) * near

		this.projectionMatrix.makePerspective(
			left,
			right,
			top,
			bottom,
			near,
			far,
			this.coordinateSystem,
			this.reversedDepth
		)
		this.projectionMatrixInverse.copy(this.projectionMatrix).invert()
	}
}
