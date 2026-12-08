import type { BufferGeometry, Matrix4 } from 'three'

/**
Primitive dimensions are in mm, as the geometry traits take them. A mesh is in meters.
*/
export type UrdfPartShape =
	| { type: 'box'; x: number; y: number; z: number }
	| { type: 'sphere'; r: number }
	| { type: 'cylinder'; r: number; l: number }
	| { type: 'mesh'; geometry: BufferGeometry }

/**
One `<visual>` of a dropped URDF, posed in the robot's root frame with every joint at zero.
*/
export interface UrdfPart {
	/**
	The link's name, suffixed with the visual's name or index when the link has several.
	*/
	name: string
	/**
	Root-frame pose in meters, without scale. A mesh's scale is baked into its geometry.
	*/
	matrix: Matrix4
	shape: UrdfPartShape
	/**
	From the visual's `<material>`, 0-1. Absent when the URDF gives none.
	*/
	color?: { r: number; g: number; b: number }
	opacity?: number
}
