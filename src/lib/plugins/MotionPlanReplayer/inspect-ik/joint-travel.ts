import { MathUtils } from 'three'

import type { FrameDescriptor } from '#lib/motion/frameDescriptors.js'

type JointMotion = 'rotational' | 'translational'

/** Component name to the motion of each of its joint columns, by column index. */
export type JointMotions = ReadonlyMap<string, ReadonlyMap<number, JointMotion>>

/**
 * How far a solution moves the joints from the start: rotational joints in degrees, prismatic
 * joints in millimeters. Summed separately, since the two units do not add.
 */
export interface JointTravel {
	degrees: number
	millimeters: number
}

/** A mimic joint has no column of its own, so it is left out rather than counted twice. */
export function collectJointMotions(descriptors: FrameDescriptor[]): JointMotions {
	const motions = new Map<string, Map<number, JointMotion>>()

	for (const descriptor of descriptors) {
		if (descriptor.kind !== 'joint' || descriptor.mimic) continue

		let columns = motions.get(descriptor.componentName)
		if (!columns) {
			columns = new Map()
			motions.set(descriptor.componentName, columns)
		}
		columns.set(descriptor.jointIndex, descriptor.motion)
	}

	return motions
}

/** RDK inputs are radians for a revolute joint and millimeters for a prismatic one. */
export function computeJointTravel(
	start: Record<string, number[]>,
	end: Record<string, number[]>,
	motions: JointMotions
): JointTravel {
	const travel: JointTravel = { degrees: 0, millimeters: 0 }

	for (const [component, columns] of motions) {
		const from = start[component]
		const to = end[component]
		if (!from || !to) continue

		for (const [index, motion] of columns) {
			const a = from[index]
			const b = to[index]
			if (a === undefined || b === undefined) continue

			const delta = Math.abs(b - a)
			if (motion === 'rotational') travel.degrees += MathUtils.radToDeg(delta)
			else travel.millimeters += delta
		}
	}

	return travel
}

/** For example `Moves joints 84°`, or `Moves joints 84° and 120 mm` with a prismatic joint. */
export function formatJointTravel(travel: JointTravel): string {
	const parts: string[] = []
	if (travel.degrees > 0 || travel.millimeters === 0) parts.push(`${Math.round(travel.degrees)}°`)
	if (travel.millimeters > 0) parts.push(`${Math.round(travel.millimeters)} mm`)
	return `Moves joints ${parts.join(' and ')}`
}

/** Orders solutions by how little they move the arm, the closest to "the obvious move" first. */
export function compareJointTravel(a: JointTravel, b: JointTravel): number {
	return a.degrees - b.degrees || a.millimeters - b.millimeters
}
