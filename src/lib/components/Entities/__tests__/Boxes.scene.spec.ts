import { Matrix4, Quaternion, Vector3, Vector4 } from 'three'
import { afterEach, describe, expect, it } from 'vitest'

import { drawTransform } from '#lib/draw.js'
import { traits } from '#lib/ecs/index.js'
import { buildGeometryTransform } from '#lib/test-harness/buildGeometryTransform.js'
import { type MountedScene, mountScene } from '#lib/test-harness/mountScene.js'

const DIMS_MM = { x: 100, y: 200, z: 400 }
const POSITION_MM = { x: 1000, y: -500, z: 250 }
const RED: [number, number, number] = [255, 0, 0]
const METRE_DIGITS = 6

let scene: MountedScene | undefined

afterEach(() => {
	scene?.unmount()
	scene = undefined
})

async function drawBox(
	mounted: MountedScene,
	options: Parameters<typeof buildGeometryTransform>[2]
) {
	const transform = buildGeometryTransform(
		'box',
		{ case: 'box', value: { dimsMm: DIMS_MM } },
		options
	)
	const { entity } = drawTransform(mounted.world, transform, traits.DrawAPI)
	await mounted.runFrame()

	const [instance] = mounted.shapes.instancesFor(entity)
	if (!instance) throw new Error('the box drew no instance')
	return instance
}

function decomposeInstance(matrix: Matrix4) {
	const position = new Vector3()
	const scale = new Vector3()
	matrix.decompose(position, new Quaternion(), scale)
	return { position, scale }
}

describe('Boxes', () => {
	it('places the instance at the transform position, converted from mm to m', async () => {
		scene = await mountScene()
		const instance = await drawBox(scene, { positionMm: POSITION_MM })

		const { position } = decomposeInstance(
			instance.faces.getMatrixAt(instance.faceId, new Matrix4())
		)

		expect(position.x).toBeCloseTo(1, METRE_DIGITS)
		expect(position.y).toBeCloseTo(-0.5, METRE_DIGITS)
		expect(position.z).toBeCloseTo(0.25, METRE_DIGITS)
	})

	it('scales the unit box to the dimensions, converted from mm to m', async () => {
		scene = await mountScene()
		const instance = await drawBox(scene, {})

		const { scale } = decomposeInstance(instance.faces.getMatrixAt(instance.faceId, new Matrix4()))

		expect(scale.x).toBeCloseTo(0.1, METRE_DIGITS)
		expect(scale.y).toBeCloseTo(0.2, METRE_DIGITS)
		expect(scale.z).toBeCloseTo(0.4, METRE_DIGITS)
	})

	it('colors the faces with the metadata color at full opacity', async () => {
		scene = await mountScene()
		const instance = await drawBox(scene, { rgb: RED })

		const color = instance.faces.getColorAt(instance.faceId, new Vector4())

		expect(color.toArray()).toEqual([1, 0, 0, 1])
	})

	it('hides both faces and outline of an invisible box', async () => {
		scene = await mountScene()
		const instance = await drawBox(scene, { invisible: true })

		expect(instance.faces.getVisibleAt(instance.faceId)).toBe(false)
		expect(instance.edges.getVisibleAt(instance.edgeId)).toBe(false)
	})
})
