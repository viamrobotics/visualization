import type {
	Capsule,
	PointCloud,
	Cylinder as RDKCylinder,
	Geometry as RDKGeometry,
	Transform as RDKTransform,
	RectangularPrism,
	Sphere,
} from '@viamrobotics/sdk'

import { inferGeometryType } from '#lib/math/geometryJson.js'
import { Pose } from '#lib/math/index.js'

import type { Frame } from './frame'

/**
 * The SDK's cylinder plus `capped`. False is an open tube. Absent means solid, the only kind
 * `common.v1.Cylinder` can carry.
 */
export interface Cylinder extends RDKCylinder {
	capped?: boolean
}

/**
 * The geometry union the scene works in: the SDK's, widened with a cylinder that can be an open
 * tube. Only `deriveKinematicsFrames` builds an open one, and its transforms never leave this
 * client. Anything that writes to the wire takes `RDKGeometry`.
 */
export type Geometry = Omit<RDKGeometry, 'geometryType'> & {
	geometryType: RDKGeometry['geometryType'] | { case: 'cylinder'; value: Cylinder }
}

export type Transform = Omit<RDKTransform, 'physicalObject'> & {
	physicalObject?: Geometry
}

export const createGeometry = (
	geometryType?: RDKGeometry['geometryType'],
	label = '',
	center = new Pose()
): RDKGeometry => {
	return {
		center,
		label,
		geometryType: geometryType ?? { case: undefined, value: undefined },
	}
}

/**
 * Reads a geometry the frame editor cannot write but rdk accepts: an untyped one
 * for rdk to infer, or a shape the SDK's `Geometry` union has no case for.
 */
const createGeometryFromRdkConfig = (raw: Record<string, unknown>): RDKGeometry | undefined => {
	const x = (raw.x as number) ?? 0
	const y = (raw.y as number) ?? 0
	const z = (raw.z as number) ?? 0
	const r = (raw.r as number) ?? 0
	const l = (raw.l as number) ?? 0
	const center = new Pose().setFromFrame(raw as Partial<Frame>)

	switch (inferGeometryType(raw)) {
		case 'box': {
			return createGeometry({ case: 'box', value: { dimsMm: { x, y, z } } }, '', center)
		}
		case 'capsule': {
			return createGeometry({ case: 'capsule', value: { radiusMm: r, lengthMm: l } }, '', center)
		}
		case 'sphere': {
			return createGeometry({ case: 'sphere', value: { radiusMm: r } }, '', center)
		}
		// RDK's own spelling of "no geometry", and what inference returns when no
		// dimension was set either.
		case '': {
			return undefined
		}
		default: {
			// `point` has no `common.v1.Geometry` case, and a frame config's `mesh` names a file
			// this client cannot read.
			console.warn(`[frame] geometry type "${raw.type as string}" cannot be drawn — skipping it`)
			return undefined
		}
	}
}

export const createGeometryFromFrame = (frame: Partial<Frame>): RDKGeometry | undefined => {
	const geometry = frame.geometry
	if (!geometry) {
		return undefined
	}

	switch (geometry.type) {
		case 'none': {
			return undefined
		}
		case 'box': {
			return createGeometry(
				{
					case: 'box',
					value: {
						dimsMm: {
							x: geometry.x,
							y: geometry.y,
							z: geometry.z,
						},
					},
				},
				'',
				new Pose().setFromFrame(geometry)
			)
		}
		case 'sphere': {
			return createGeometry(
				{
					case: 'sphere',
					value: {
						radiusMm: geometry.r,
					},
				},
				'',
				new Pose().setFromFrame(geometry)
			)
		}
		case 'capsule': {
			return createGeometry(
				{
					case: 'capsule',
					value: {
						radiusMm: geometry.r,
						lengthMm: geometry.l,
					},
				},
				'',
				new Pose().setFromFrame(geometry)
			)
		}
		case 'cylinder': {
			// rdk v1.18 still panics encoding an open cylinder, so a machine with one in its
			// frame config serves no frames to draw it against.
			if (geometry.capped === false) {
				console.warn('[frame] an open cylinder cannot be drawn from a frame config — skipping it')
				return undefined
			}
			return createGeometry(
				{ case: 'cylinder', value: { radiusMm: geometry.r, lengthMm: geometry.l } },
				'',
				new Pose().setFromFrame(geometry)
			)
		}
		default: {
			// The assignment catches a shape added to the union without a case here.
			// The call handles what the union does not bound: a config is authored
			// against rdk, so a `GeometryConfig` is what arrives.
			const _exhaustive: never = geometry
			return createGeometryFromRdkConfig(_exhaustive)
		}
	}
}

export const createBox = (box?: RectangularPrism) => {
	return {
		x: box?.dimsMm?.x ?? 0,
		y: box?.dimsMm?.y ?? 0,
		z: box?.dimsMm?.z ?? 0,
	}
}

export const createCapsule = (capsule?: Capsule) => {
	return {
		r: capsule?.radiusMm ?? 0,
		l: capsule?.lengthMm ?? 0,
	}
}

export const createSphere = (sphere?: Sphere) => {
	return {
		r: sphere?.radiusMm ?? 0,
	}
}

export const createCylinder = (cylinder?: Cylinder) => {
	return {
		r: cylinder?.radiusMm ?? 0,
		l: cylinder?.lengthMm ?? 0,
		capped: cylinder?.capped ?? true,
	}
}

export const isPointCloud = (
	geometry?: Geometry['geometryType']
): geometry is { case: 'pointcloud'; value: PointCloud } => {
	return geometry?.case === 'pointcloud'
}

/**
 * Reads a Transform's geometry back into the frame geometry shape: the dimensions of
 * {@link createGeometryFromFrame}'s output, not its offset. The center is dropped because
 * the visualizer never writes a geometry offset. Anything a frame cannot express, which is
 * every case beyond box, sphere, capsule and cylinder, resolves to undefined.
 */
export const frameGeometryFromTransform = (transform: Transform): Frame['geometry'] => {
	const geometryType = transform.physicalObject?.geometryType
	switch (geometryType?.case) {
		case 'box': {
			return { type: 'box', ...createBox(geometryType.value) }
		}
		case 'sphere': {
			return { type: 'sphere', ...createSphere(geometryType.value) }
		}
		case 'capsule': {
			return { type: 'capsule', ...createCapsule(geometryType.value) }
		}
		case 'cylinder': {
			const { r, l, capped } = createCylinder(geometryType.value)
			// rdk writes `capped` only to mark an open tube.
			return capped ? { type: 'cylinder', r, l } : { type: 'cylinder', r, l, capped }
		}
		default: {
			return undefined
		}
	}
}
