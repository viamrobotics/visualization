import { Matrix4, Quaternion, Vector3 } from 'three'
import { afterEach, describe, expect, it } from 'vitest'

import { drawTransform } from '#lib/draw.js'
import { traits } from '#lib/ecs/index.js'
import { buildGeometryTransform } from '#lib/test-harness/buildGeometryTransform.js'
import { type MountedScene, mountScene } from '#lib/test-harness/mountScene.js'

const RADIUS_MM = 50
const LENGTH_MM = 300
const METRE_DIGITS = 6

let scene: MountedScene | undefined

afterEach(() => {
	scene?.unmount()
	scene = undefined
})

async function drawCapsuleParts(mounted: MountedScene) {
	const transform = buildGeometryTransform('capsule', {
		case: 'capsule',
		value: { radiusMm: RADIUS_MM, lengthMm: LENGTH_MM },
	})
	const { entity } = drawTransform(mounted.world, transform, traits.DrawAPI)
	await mounted.runFrame()

	return mounted.shapes.instancesFor(entity).map(({ faces, faceId }) => {
		const position = new Vector3()
		const scale = new Vector3()
		faces.getMatrixAt(faceId, new Matrix4()).decompose(position, new Quaternion(), scale)
		return {
			z: Number(position.z.toFixed(METRE_DIGITS)),
			scaleZ: Number(Math.abs(scale.z).toFixed(METRE_DIGITS)),
		}
	})
}

describe('Capsules', () => {
	it('draws a body spanning the length between the caps, and a cap at each end', async () => {
		scene = await mountScene()

		const parts = await drawCapsuleParts(scene)

		expect(parts, 'body is l - 2r = 0.2 m long, caps sit at +/-(l - 2r)/2 = 0.1 m').toEqual(
			expect.arrayContaining([
				{ z: 0, scaleZ: 0.2 },
				{ z: 0.1, scaleZ: 0.05 },
				{ z: -0.1, scaleZ: 0.05 },
			])
		)
		expect(parts).toHaveLength(3)
	})
})
