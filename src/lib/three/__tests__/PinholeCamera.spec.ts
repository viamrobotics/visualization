import { PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import type { Intrinsics } from '#lib/cameraIntrinsics.js'

import { PinholeCamera } from '../PinholeCamera'

const offCenterWide: Intrinsics = {
	widthPx: 640,
	heightPx: 360,
	focalXPx: 400,
	focalYPx: 420,
	centerXPx: 300,
	centerYPx: 200,
}

const unfilled: Intrinsics = {
	widthPx: 0,
	heightPx: 0,
	focalXPx: 0,
	focalYPx: 0,
	centerXPx: 0,
	centerYPx: 0,
}

const DEPTH_M = 2

function projectViamPixelToNdc(
	camera: PinholeCamera,
	intrinsics: Intrinsics,
	u: number,
	v: number
) {
	const { focalXPx, focalYPx, centerXPx, centerYPx } = intrinsics
	const viamY = ((v - centerYPx) / focalYPx) * DEPTH_M

	return new Vector3(((u - centerXPx) / focalXPx) * DEPTH_M, -viamY, -DEPTH_M).applyMatrix4(
		camera.projectionMatrix
	)
}

function buildCamera(intrinsics: Intrinsics | undefined) {
	const camera = new PinholeCamera(60, 1, 0.01, 1000)
	camera.intrinsics = intrinsics
	camera.updateProjectionMatrix()
	return camera
}

describe('PinholeCamera', () => {
	it.each([
		{ u: 0, v: 0, ndcX: -1, ndcY: 1 },
		{ u: 640, v: 0, ndcX: 1, ndcY: 1 },
		{ u: 640, v: 360, ndcX: 1, ndcY: -1 },
		{ u: 0, v: 360, ndcX: -1, ndcY: -1 },
		{ u: 320, v: 180, ndcX: 0, ndcY: 0 },
	])('projects pixel ($u, $v) to the matching image position', ({ u, v, ndcX, ndcY }) => {
		const ndc = projectViamPixelToNdc(buildCamera(offCenterWide), offCenterWide, u, v)

		expect(ndc.x).toBeCloseTo(ndcX, 6)
		expect(ndc.y).toBeCloseTo(ndcY, 6)
	})

	it('puts an off-center principal point off the image center', () => {
		const { centerXPx, centerYPx } = offCenterWide
		const ndc = projectViamPixelToNdc(
			buildCamera(offCenterWide),
			offCenterWide,
			centerXPx,
			centerYPx
		)

		expect(ndc.x).toBeCloseTo(-0.0625, 6)
		expect(ndc.y).toBeCloseTo(-0.111111, 6)
	})

	it('ignores aspect when intrinsics set the projection', () => {
		const camera = buildCamera(offCenterWide)
		const before = camera.projectionMatrix.clone()

		camera.aspect = 3
		camera.updateProjectionMatrix()

		expect(camera.projectionMatrix.elements).toEqual(before.elements)
	})

	it.each([
		{ label: 'no intrinsics', intrinsics: undefined },
		{ label: 'unfilled intrinsics', intrinsics: unfilled },
	])('projects as a plain perspective camera with $label', ({ intrinsics }) => {
		const reference = new PerspectiveCamera(60, 1, 0.01, 1000)

		expect(buildCamera(intrinsics).projectionMatrix.elements).toEqual(
			reference.projectionMatrix.elements
		)
	})

	it('keeps the inverse projection in step', () => {
		const camera = buildCamera(offCenterWide)
		const identity = camera.projectionMatrix.clone().multiply(camera.projectionMatrixInverse)

		expect(identity.elements.map((value) => Math.round(value * 1e6) / 1e6 + 0)).toEqual([
			1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1,
		])
	})
})
