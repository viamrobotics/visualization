import { Matrix4, Quaternion, Vector3 } from 'three'
import { afterEach, describe, expect, it } from 'vitest'

import { drawTransform } from '#lib/draw.js'
import { traits } from '#lib/ecs/index.js'
import { buildGeometryTransform } from '#lib/test-harness/buildGeometryTransform.js'
import { type MountedScene, mountScene } from '#lib/test-harness/mountScene.js'

const RADIUS_MM = 250
const POSITION_MM = { x: -300, y: 400, z: 0 }
const METRE_DIGITS = 6

let scene: MountedScene | undefined

afterEach(() => {
	scene?.unmount()
	scene = undefined
})

async function drawSphere(mounted: MountedScene) {
	const transform = buildGeometryTransform(
		'sphere',
		{ case: 'sphere', value: { radiusMm: RADIUS_MM } },
		{ positionMm: POSITION_MM }
	)
	const { entity } = drawTransform(mounted.world, transform, traits.DrawAPI)
	await mounted.runFrame()
	return mounted.shapes.instancesFor(entity)
}

function decomposeFirst(instances: Awaited<ReturnType<typeof drawSphere>>) {
	const [instance] = instances
	if (!instance) throw new Error('the sphere drew no instance')
	const position = new Vector3()
	const scale = new Vector3()
	instance.faces
		.getMatrixAt(instance.faceId, new Matrix4())
		.decompose(position, new Quaternion(), scale)
	return { position, scale }
}

describe('Spheres', () => {
	it('draws one instance per sphere', async () => {
		scene = await mountScene()

		const instances = await drawSphere(scene)

		expect(instances).toHaveLength(1)
	})

	it('places the instance at the transform position, converted from mm to m', async () => {
		scene = await mountScene()

		const { position } = decomposeFirst(await drawSphere(scene))

		expect(position.x).toBeCloseTo(-0.3, METRE_DIGITS)
		expect(position.y).toBeCloseTo(0.4, METRE_DIGITS)
		expect(position.z).toBeCloseTo(0, METRE_DIGITS)
	})

	it('scales the unit sphere uniformly by the radius in m, not the diameter', async () => {
		scene = await mountScene()

		const { scale } = decomposeFirst(await drawSphere(scene))

		expect(scale.x).toBeCloseTo(0.25, METRE_DIGITS)
		expect(scale.y).toBeCloseTo(0.25, METRE_DIGITS)
		expect(scale.z).toBeCloseTo(0.25, METRE_DIGITS)
	})
})
