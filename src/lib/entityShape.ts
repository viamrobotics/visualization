import type { Entity } from 'koota'

import { traits } from '#lib/ecs/index.js'

/**
 * A geometry's shape and size in mm, with no offset, spelled as a frame config writes it.
 * `capped` is present only on an open cylinder, as rdk writes it.
 */
export type EntityShape =
	| { type: 'box'; x: number; y: number; z: number }
	| { type: 'sphere'; r: number }
	| { type: 'capsule'; r: number; l: number }
	| { type: 'cylinder'; r: number; l: number; capped?: false }

/** The traits {@link entityShape} reads, for a reactive reader to watch. */
export const SHAPE_TRAITS = [traits.Box, traits.Sphere, traits.Capsule, traits.Cylinder] as const

/** The entity's shape, or undefined when it carries none. */
export const entityShape = (entity: Entity): EntityShape | undefined => {
	const box = entity.get(traits.Box)
	if (box) return { type: 'box', x: box.x, y: box.y, z: box.z }

	const sphere = entity.get(traits.Sphere)
	if (sphere) return { type: 'sphere', r: sphere.r }

	const capsule = entity.get(traits.Capsule)
	if (capsule) return { type: 'capsule', r: capsule.r, l: capsule.l }

	const cylinder = entity.get(traits.Cylinder)
	if (cylinder) {
		const { r, l, capped } = cylinder
		return capped ? { type: 'cylinder', r, l } : { type: 'cylinder', r, l, capped: false }
	}

	return undefined
}
