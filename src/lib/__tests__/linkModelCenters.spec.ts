import { commonApi, robotApi } from '@viamrobotics/sdk'
import { describe, expect, it } from 'vitest'

import { collectLinkModelCenters } from '../linkModelCenters'

const PRECISION = 9

function buildVisual(
	contentType: string,
	center: Partial<commonApi.Pose>,
	label = 'visual'
): commonApi.Geometry {
	return new commonApi.Geometry({
		label,
		center: new commonApi.Pose({ oZ: 1, ...center }),
		geometryType: {
			case: 'mesh',
			value: new commonApi.Mesh({ contentType, mesh: new Uint8Array() }),
		},
	})
}

function buildPart(componentName: string, links: commonApi.KinematicLink[]) {
	return new robotApi.FrameSystemConfig({
		frame: new commonApi.Transform({ referenceFrame: componentName }),
		model: new commonApi.KinematicModel({ name: componentName, links }),
	})
}

describe('collectLinkModelCenters', () => {
	it("places a visual whose offset is its link's own translation at the link origin", () => {
		const upperArm = new commonApi.KinematicLink({
			id: 'upper_arm',
			parent: 'base_top',
			pose: new commonApi.LinkPose({
				translation: new commonApi.Vector3({ x: 53.5, y: 0, z: 284.5 }),
			}),
			visual: [buildVisual('glb', { x: 53.5, y: 0, z: 284.5 })],
		})

		const center = collectLinkModelCenters([buildPart('arm', [upperArm])]).get('arm:upper_arm')

		expect(center?.x).toBeCloseTo(0, PRECISION)
		expect(center?.y).toBeCloseTo(0, PRECISION)
		expect(center?.z).toBeCloseTo(0, PRECISION)
		expect(center?.oZ).toBeCloseTo(1, PRECISION)
		expect(center?.theta).toBeCloseTo(0, PRECISION)
	})

	it("expresses a parent-relative offset in a rotated link's own frame", () => {
		const link = new commonApi.KinematicLink({
			id: 'wrist',
			pose: new commonApi.LinkPose({
				translation: new commonApi.Vector3({ x: 100, y: 0, z: 0 }),
				orientation: {
					case: 'orientationVector',
					value: new commonApi.Orientation({ oX: 0, oY: 0, oZ: 1, theta: 90 }),
				},
			}),
			visual: [buildVisual('glb', { x: 100, y: 50, z: 0 })],
		})

		const center = collectLinkModelCenters([buildPart('arm', [link])]).get('arm:wrist')

		expect(center?.x, "the parent's +Y is the link's +X after a 90° turn about Z").toBeCloseTo(
			50,
			PRECISION
		)
		expect(center?.y).toBeCloseTo(0, PRECISION)
		expect(center?.z).toBeCloseTo(0, PRECISION)
		expect(center?.oZ).toBeCloseTo(1, PRECISION)
		expect(center?.theta).toBeCloseTo(-90, PRECISION)
	})

	it('gives no offset to a link whose visuals get3DModels would not serve', () => {
		const colliderOnly = new commonApi.KinematicLink({ id: 'base' })
		const stlOnly = new commonApi.KinematicLink({
			id: 'base_top',
			visual: [buildVisual('stl', { z: 10 })],
		})

		const centers = collectLinkModelCenters([buildPart('arm', [colliderOnly, stlOnly])])

		expect(centers.size, 'neither link should fall back to anything but its collider').toBe(0)
	})

	it('takes the last GLB visual, the one get3DModels keeps', () => {
		const link = new commonApi.KinematicLink({
			id: 'base',
			visual: [buildVisual('glb', { z: 10 }, 'first'), buildVisual('glb', { z: 20 }, 'last')],
		})

		const center = collectLinkModelCenters([buildPart('arm', [link])]).get('arm:base')

		expect(center?.z).toBeCloseTo(20, PRECISION)
	})

	it('reads nothing from a part that sends only the deprecated kinematics struct', () => {
		const part = new robotApi.FrameSystemConfig({
			frame: new commonApi.Transform({ referenceFrame: 'arm' }),
		})

		expect(collectLinkModelCenters([part]).size).toBe(0)
	})
})
