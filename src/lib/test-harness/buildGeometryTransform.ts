import type { PartialMessage } from '@bufbuild/protobuf'

import { Geometry, Transform } from '#lib/buf/common/v1/common_pb.js'
import { Pose } from '#lib/math/index.js'

interface GeometryTransformOptions {
	readonly positionMm?: { x: number; y: number; z: number }
	/** 0-255 channels, sent as the base64 `colors` metadata field the draw service reads. */
	readonly rgb?: readonly [number, number, number]
	readonly invisible?: boolean
}

/** A world-parented transform carrying one geometry, as the draw service receives it. */
export function buildGeometryTransform(
	name: string,
	geometryType: PartialMessage<Geometry>['geometryType'],
	options: GeometryTransformOptions = {}
) {
	const { positionMm = { x: 0, y: 0, z: 0 }, rgb, invisible = false } = options

	return new Transform({
		referenceFrame: name,
		poseInObserverFrame: {
			referenceFrame: 'world',
			pose: new Pose(positionMm.x, positionMm.y, positionMm.z),
		},
		physicalObject: new Geometry({ geometryType }),
		metadata: {
			fields: {
				invisible: { kind: { case: 'boolValue', value: invisible } },
				...(rgb && {
					colors: { kind: { case: 'stringValue', value: btoa(String.fromCharCode(...rgb)) } },
				}),
			},
		},
	})
}
