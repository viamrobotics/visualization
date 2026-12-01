import { Quaternion, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { scaledGeometry, scaleHandles } from '../gizmoScale'

const UNTURNED = new Quaternion()
const TURNED = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 4)

const box = { type: 'box', x: 100, y: 200, z: 300 } as const
const capsule = { type: 'capsule', r: 10, l: 50 } as const

describe('scaleHandles', () => {
	it.each([
		{
			name: 'boxes facing the gizmo’s way get a handle per axis',
			targets: [
				{ geometry: box, orientation: UNTURNED },
				{ geometry: box, orientation: UNTURNED },
			],
			gizmo: UNTURNED,
			expected: { showY: true, showZ: true, isUniform: false },
		},
		{
			name: 'boxes facing different ways get only the uniform handle',
			targets: [
				{ geometry: box, orientation: UNTURNED },
				{ geometry: box, orientation: TURNED },
			],
			gizmo: UNTURNED,
			expected: { showY: false, showZ: false, isUniform: true },
		},
		{
			name: 'boxes facing each other’s way but not the gizmo’s get only the uniform handle',
			targets: [
				{ geometry: box, orientation: UNTURNED },
				{ geometry: box, orientation: UNTURNED },
			],
			gizmo: TURNED,
			expected: { showY: false, showZ: false, isUniform: true },
		},
		{
			name: 'a box and a capsule get only the uniform handle',
			targets: [
				{ geometry: box, orientation: UNTURNED },
				{ geometry: capsule, orientation: UNTURNED },
			],
			gizmo: UNTURNED,
			expected: { showY: false, showZ: false, isUniform: true },
		},
		{
			name: 'one turned box under its own gizmo keeps its handle per axis',
			targets: [{ geometry: box, orientation: TURNED }],
			gizmo: TURNED,
			expected: { showY: true, showZ: true, isUniform: false },
		},
		{
			name: 'capsules facing the gizmo’s way get radius and length handles',
			targets: [
				{ geometry: capsule, orientation: UNTURNED },
				{ geometry: capsule, orientation: UNTURNED },
			],
			gizmo: UNTURNED,
			expected: { showY: true, showZ: false, isUniform: false },
		},
	])('$name', ({ targets, gizmo, expected }) => {
		expect(scaleHandles(targets, gizmo)).toEqual(expected)
	})
})

describe('scaledGeometry', () => {
	it('scales every capsule dimension by the x factor when uniform', () => {
		expect(scaledGeometry(capsule, new Vector3(2, 5, 1), true)).toEqual({
			type: 'capsule',
			r: 20,
			l: 100,
		})
	})

	it('scales each box dimension by its own axis factor', () => {
		expect(scaledGeometry(box, new Vector3(2, 0.5, 1), false)).toEqual({
			type: 'box',
			x: 200,
			y: 100,
			z: 300,
		})
	})

	it('clamps a negative factor, from dragging past the origin, at zero', () => {
		expect(scaledGeometry({ type: 'sphere', r: 10 }, new Vector3(-1, 1, 1), true)).toEqual({
			type: 'sphere',
			r: 0,
		})
	})
})

describe('cylinders under the scale gizmo', () => {
	const openCylinder = { type: 'cylinder', r: 10, l: 50, capped: false } as const

	it('get a radius and a length handle, as a capsule does', () => {
		expect(scaleHandles([{ geometry: openCylinder, orientation: UNTURNED }], UNTURNED)).toEqual({
			showY: true,
			showZ: false,
			isUniform: false,
		})
	})

	it('scale radius by x and length by y, and stay open', () => {
		expect(scaledGeometry(openCylinder, new Vector3(2, 3, 1), false)).toEqual({
			type: 'cylinder',
			r: 20,
			l: 150,
			capped: false,
		})
	})
})
