import { describe, expect, it, vi } from 'vitest'

import type { Frame } from '#lib/frame.js'

import {
	createGeometryFromFrame,
	frameGeometryFromTransform,
	type Transform,
} from '#lib/geometry.js'

/**
 * Every geometry below is one rdk accepts, so none may throw and each resolves
 * the way `GeometryConfig.ParseConfig` would. The cast is what a config does.
 */
const asFrame = (geometry: unknown): Partial<Frame> => ({ geometry }) as Partial<Frame>

/** Shape plus the numbers behind it: a box built from the wrong fields still reads as a box. */
const shapeOf = (geometry: unknown) => {
	const result = createGeometryFromFrame(asFrame(geometry))
	if (!result) return undefined

	const type = result.geometryType
	switch (type.case) {
		case 'box': {
			return {
				case: type.case,
				x: type.value.dimsMm?.x,
				y: type.value.dimsMm?.y,
				z: type.value.dimsMm?.z,
			}
		}
		case 'capsule':
		case 'cylinder': {
			return { case: type.case, r: type.value.radiusMm, l: type.value.lengthMm }
		}
		case 'sphere': {
			return { case: type.case, r: type.value.radiusMm }
		}
		default: {
			return { case: type.case }
		}
	}
}

describe('createGeometryFromFrame', () => {
	it('preserves a configured geometry center pose', () => {
		const frame: Partial<Frame> = {
			geometry: {
				type: 'box',
				x: 100,
				y: 200,
				z: 300,
				translation: { x: 257.5, y: 235, z: 0 },
				orientation: {
					type: 'ov_degrees',
					value: { x: 0, y: 0, z: 1, th: 90 },
				},
			},
		}

		const geometry = createGeometryFromFrame(frame)

		expect(geometry?.center).toMatchObject({
			x: 257.5,
			y: 235,
			z: 0,
			oX: 0,
			oY: 0,
			oZ: 1,
			theta: 90,
		})
	})

	it.each([
		['sphere', { type: 'sphere', r: 4 }],
		['capsule', { type: 'capsule', r: 5, l: 60 }],
	])('preserves a configured %s center pose', (_label, shape) => {
		const geometry = createGeometryFromFrame(
			asFrame({
				...shape,
				translation: { x: 10, y: 20, z: 30 },
				orientation: { type: 'ov_degrees', value: { x: 0, y: 0, z: 1, th: 45 } },
			})
		)

		expect(geometry?.center).toMatchObject({ x: 10, y: 20, z: 30, oZ: 1, theta: 45 })
	})

	it('centers a geometry with no offset at the frame origin', () => {
		const geometry = createGeometryFromFrame(asFrame({ type: 'box', x: 1, y: 2, z: 3 }))

		expect(geometry?.center).toMatchObject({ x: 0, y: 0, z: 0, oX: 0, oY: 0, oZ: 1, theta: 0 })
	})

	describe('shapes the frame editor writes', () => {
		it.each([
			[
				{ type: 'box', x: 1, y: 2, z: 3 },
				{ case: 'box', x: 1, y: 2, z: 3 },
			],
			[
				{ type: 'sphere', r: 4 },
				{ case: 'sphere', r: 4 },
			],
			[
				{ type: 'capsule', r: 5, l: 60 },
				{ case: 'capsule', r: 5, l: 60 },
			],
			[
				{ type: 'cylinder', r: 10, l: 100 },
				{ case: 'cylinder', r: 10, l: 100 },
			],
		])('reads %j', (geometry, expected) => {
			expect(shapeOf(geometry)).toEqual(expected)
		})

		it.each([
			['an explicit none', { type: 'none' }],
			['an absent geometry', undefined],
		])('resolves %s to no geometry', (_label, geometry) => {
			expect(createGeometryFromFrame(asFrame(geometry))).toBeUndefined()
		})
	})

	/** A capsule sets `r` as well as `l`, which is why rdk checks length first. */
	describe('an untyped geometry, the way rdk infers it', () => {
		it.each([
			[
				{ x: 10, y: 10, z: 10 },
				{ case: 'box', x: 10, y: 10, z: 10 },
			],
			[
				{ x: 0, y: 0, z: 5 },
				{ case: 'box', x: 0, y: 0, z: 5 },
			],
			[
				{ r: 3, l: 40 },
				{ case: 'capsule', r: 3, l: 40 },
			],
			[{ r: 60 }, { case: 'sphere', r: 60 }],
			[
				{ type: '', r: 60 },
				{ case: 'sphere', r: 60 },
			],
		])('infers %j', (geometry, expected) => {
			expect(shapeOf(geometry)).toEqual(expected)
		})

		it.each([
			['nothing is set', {}],
			['only a negative radius is set', { r: -1 }],
		])('yields no geometry when %s', (_label, geometry) => {
			expect(createGeometryFromFrame(asFrame(geometry))).toBeUndefined()
		})

		it('preserves a configured center pose', () => {
			const geometry = createGeometryFromFrame(
				asFrame({
					x: 100,
					y: 100,
					z: 100,
					translation: { x: 250, y: 0, z: 0 },
					orientation: { type: 'ov_degrees', value: { x: 0, y: 0, z: 1, th: 90 } },
				})
			)

			expect(geometry?.center).toMatchObject({ x: 250, y: 0, z: 0, oZ: 1, theta: 90 })
		})
	})

	/** Dropping these is the intent; the warning is what keeps it from being silent. */
	describe('shapes the SDK union cannot carry', () => {
		it.each([
			['point', { type: 'point' }],
			['mesh', { type: 'mesh', mesh_data: 'AAAA', mesh_content_type: 'ply' }],
		])('skips a %s and says so', (type, geometry) => {
			const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

			expect(createGeometryFromFrame(asFrame(geometry))).toBeUndefined()
			expect(warn).toHaveBeenCalledWith(expect.stringContaining(`"${type}"`))
		})

		it('skips an open cylinder and says so', () => {
			const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

			expect(shapeOf({ type: 'cylinder', r: 10, l: 100, capped: false })).toBeUndefined()
			expect(warn).toHaveBeenCalledWith(expect.stringContaining('open cylinder'))
		})
	})
})

describe('frameGeometryFromTransform', () => {
	const withCylinder = (capped?: boolean): Transform => ({
		referenceFrame: 'part',
		uuid: new Uint8Array(),
		physicalObject: {
			label: '',
			geometryType: { case: 'cylinder', value: { radiusMm: 10, lengthMm: 100, capped } },
		},
	})

	it('omits capped for a solid cylinder, as rdk does', () => {
		expect(frameGeometryFromTransform(withCylinder())).toEqual({ type: 'cylinder', r: 10, l: 100 })
	})

	it('keeps capped false for an open tube', () => {
		expect(frameGeometryFromTransform(withCylinder(false))).toEqual({
			type: 'cylinder',
			r: 10,
			l: 100,
			capped: false,
		})
	})
})
