import type { Intersection, Object3D } from 'three'

/** The `userData` key that marks an object as a priority pointer target. */
const PRIORITY_KEY = 'isPriorityPointerTarget'

/** Marks `object` to win pointer hits over anything else along the ray, wherever priority is on. */
export function markPriorityPointerTarget(object: Object3D): void {
	object.userData[PRIORITY_KEY] = true
}

/**
 * The one hit a pointer event goes to: the nearest visible hit, or with `isPriorityOn` the nearest
 * visible priority target when the ray crosses one. `intersections` arrive nearest first.
 */
export function findPointerHit(
	intersections: Intersection[],
	isPriorityOn: boolean
): Intersection | undefined {
	if (isPriorityOn) {
		const priorityHit = intersections.find(
			(hit) => isVisibleHit(hit) && hit.object.userData[PRIORITY_KEY] === true
		)
		if (priorityHit) return priorityHit
	}
	return intersections.find((hit) => isVisibleHit(hit))
}

function isVisibleHit(hit: Intersection): boolean {
	return hit.object.visible === undefined || hit.object.visible === true
}
