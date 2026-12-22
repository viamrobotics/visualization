import { commonApi, type robotApi } from '@viamrobotics/sdk'

import type { Pose } from '#lib/math/index.js'

import { orientationJson } from '#lib/kinematicModelJson.js'
import { internalFrameName } from '#lib/kinematicsFrames.js'
import { geometryCenterInFrame } from '#lib/math/spatialJson.js'

/** rdk writes a visual mesh's `contentType` as its file extension. */
const MODEL_CONTENT_TYPE = 'glb'

/**
 * Where each arm link's 3D model sits, link-local, keyed `<component>:<id>` like the link's frame.
 * Read from the typed `model` only: the deprecated `kinematics` struct carries no visual geometry,
 * so a part sending only that contributes nothing, and its links fall back to the collider offset.
 *
 * rdk never reads a visual offset, so nothing there pins its frame. It is read as parent-relative,
 * the convention of a link's collider offset, because that is what `viam kinematics convert` writes
 * from a URDF's `<visual><origin>`, and what puts a module's mesh at its link frame when the module
 * sets its visual offset to the link's own translation.
 */
export const collectLinkModelCenters = (
	parts: readonly robotApi.FrameSystemConfig[]
): Map<string, Pose> => {
	const centers = new Map<string, Pose>()

	for (const part of parts) {
		const componentName = part.frame?.referenceFrame
		if (!componentName || !part.model) continue

		for (const link of part.model.links) {
			const center = findModelVisualCenter(link)
			if (!center) continue

			const linkPose = {
				translation: {
					X: link.pose?.translation?.x ?? 0,
					Y: link.pose?.translation?.y ?? 0,
					Z: link.pose?.translation?.z ?? 0,
				},
				orientation: link.pose ? orientationJson(link.pose) : undefined,
			}

			centers.set(
				internalFrameName(componentName, link.id),
				geometryCenterInFrame(
					{ X: center.x, Y: center.y, Z: center.z },
					{
						type: 'ov_degrees',
						value: { x: center.oX, y: center.oY, z: center.oZ, th: center.theta },
					},
					linkPose
				)
			)
		}
	}

	return centers
}

/**
 * The offset of the visual `get3DModels` serves for a link. A module serving the model's own
 * visuals keys one GLB per link, and a later GLB visual overwrites an earlier one, so the last wins.
 */
const findModelVisualCenter = (link: commonApi.KinematicLink): commonApi.Pose | undefined => {
	const visual = link.visual.findLast(
		({ geometryType }) =>
			geometryType.case === 'mesh' && geometryType.value.contentType === MODEL_CONTENT_TYPE
	)
	if (!visual) return undefined
	// An absent center is the parent frame itself.
	return visual.center ?? new commonApi.Pose({ oZ: 1 })
}
