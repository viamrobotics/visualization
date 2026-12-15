import type { PartialMessage } from '@bufbuild/protobuf'

import { Drawing, Shape } from '#lib/buf/draw/v1/drawing_pb.js'
import { Metadata } from '#lib/buf/draw/v1/metadata_pb.js'
import { Pose } from '#lib/math/index.js'

/** Packs float32 components into the little-endian byte layout the drawing protos carry. */
export function packFloats(...values: number[]): Uint8Array<ArrayBuffer> {
	return new Uint8Array(new Float32Array(values).buffer as ArrayBuffer)
}

/** A world-parented drawing carrying one shape, as the draw service receives it. */
export function buildDrawing(
	name: string,
	geometryType: PartialMessage<Shape>['geometryType'],
	options: { readonly rgb?: readonly [number, number, number] } = {}
) {
	return new Drawing({
		referenceFrame: name,
		poseInObserverFrame: { referenceFrame: 'world', pose: new Pose() },
		physicalObject: new Shape({ geometryType }),
		metadata: new Metadata(options.rgb ? { colors: new Uint8Array(options.rgb) } : {}),
	})
}
