import type { ConfigurableTrait, Entity, World } from 'koota'

import { Matrix4 } from 'three'

import { relations, traits } from '#lib/ecs/index.js'

import type { UrdfPart, UrdfPartShape } from './urdf-part'

const shapeTrait = (shape: UrdfPartShape): ConfigurableTrait => {
	switch (shape.type) {
		case 'box': {
			return traits.Box({ x: shape.x, y: shape.y, z: shape.z })
		}
		case 'sphere': {
			return traits.Sphere({ r: shape.r })
		}
		case 'cylinder': {
			return traits.Cylinder({ r: shape.r, l: shape.l, capped: true })
		}
		case 'mesh': {
			return traits.BufferGeometry(shape.geometry)
		}
		default: {
			const unhandled: never = shape
			throw new Error(`Unhandled URDF part shape: ${JSON.stringify(unhandled)}`)
		}
	}
}

const appearanceTraits = (part: UrdfPart): ConfigurableTrait[] => [
	...(part.color ? [traits.Color(part.color)] : []),
	...(part.opacity === undefined ? [] : [traits.Opacity(part.opacity)]),
]

/**
 * Spawns a dropped URDF as a root entity named `name` with one child per part. Children are
 * parented by relation, not by name, and their names carry the root's as a prefix, so a part
 * named `base_link` can never adopt a machine frame waiting for a parent of that name.
 *
 * @returns The root, whose removal takes every part with it.
 */
export const spawnUrdf = (world: World, name: string, parts: UrdfPart[]): Entity => {
	const root = world.spawn(
		traits.Name(name),
		traits.Matrix(new Matrix4()),
		traits.DroppedFile,
		traits.Removable
	)

	for (const part of parts) {
		world.spawn(
			traits.Name(`${name}/${part.name}`),
			traits.Matrix(part.matrix),
			relations.ChildOf(root),
			shapeTrait(part.shape),
			traits.Removable,
			...appearanceTraits(part)
		)
	}

	return root
}
