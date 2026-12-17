import type { Entity, World } from 'koota'

import { setOrAddTrait, traits } from '#lib/ecs/index.js'

import type { CollisionPair } from './ik-outcome'

import { namespacedFrameName } from './namespace-snapshot'
import { OBSTACLE_PREFIX } from './world-state-obstacles'

/** `danger-bright`, the end-collision color, at full opacity so it reads through the faded arm. */
const HIGHLIGHT_RGB = { r: 0.984, g: 0.173, b: 0.212 }
const HIGHLIGHT_OPACITY = 1

/** What a highlighted entity looked like before, so clearing puts it back. */
export interface HighlightedEntity {
	entity: Entity
	color: { r: number; g: number; b: number } | undefined
	opacity: number | undefined
}

/**
 * The scene entities for a colliding pair. RDK names a robot geometry the way the frame
 * descriptors name it, drawn here under `armPrefix`, and an obstacle by its world-state label. A
 * name that matches neither is skipped.
 */
function findPairEntities(world: World, pair: CollisionPair, armPrefix: string): Entity[] {
	const candidates = new Set<string>()
	for (const name of [pair.first, pair.second]) {
		candidates.add(namespacedFrameName(armPrefix, name))
		candidates.add(namespacedFrameName(OBSTACLE_PREFIX, name))
	}

	return world.query(traits.Name).filter((entity) => {
		const name = entity.get(traits.Name)
		return name !== undefined && candidates.has(name)
	})
}

/** Recolors the pair's two geometries. Returns what to restore once the highlight should go. */
export function highlightCollision(
	world: World,
	pair: CollisionPair,
	armPrefix: string
): HighlightedEntity[] {
	const highlighted: HighlightedEntity[] = []
	for (const entity of findPairEntities(world, pair, armPrefix)) {
		highlighted.push({
			entity,
			color: entity.get(traits.Color),
			opacity: entity.get(traits.Opacity),
		})
		setOrAddTrait(entity, traits.Color, HIGHLIGHT_RGB)
		setOrAddTrait(entity, traits.Opacity, HIGHLIGHT_OPACITY)
	}
	return highlighted
}

/** Puts back what `highlightCollision` changed, skipping entities that are gone. */
export function clearCollisionHighlight(highlighted: HighlightedEntity[]): void {
	for (const { entity, color, opacity } of highlighted) {
		if (!entity.isAlive()) continue
		if (color) setOrAddTrait(entity, traits.Color, color)
		else entity.remove(traits.Color)
		if (opacity === undefined) entity.remove(traits.Opacity)
		else setOrAddTrait(entity, traits.Opacity, opacity)
	}
}
