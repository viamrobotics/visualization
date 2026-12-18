import type { Pose } from '#lib/buf/common/v1/common_pb.js'
import type { Snapshot } from '#lib/buf/draw/v1/snapshot_pb.js'

/** Below this a pose component reads as unchanged: millimeters for position, unitless or degrees otherwise. */
const SAME_VALUE_TOLERANCE = 1e-6

const POSE_KEYS = ['x', 'y', 'z', 'oX', 'oY', 'oZ', 'theta'] as const

/**
 * The frames that move over a plan's steps: those whose pose changes against their parent, and every
 * frame below one. A frame absent from some step counts as moving, since it cannot be shown to hold
 * still.
 */
export function collectMovingFrames(snapshots: Snapshot[]): Set<string> {
	const parents = new Map<string, string>()
	const firstPoses = new Map<string, Pose | undefined>()
	const changed = new Set<string>()

	// A step with no snapshot behind it shows nothing, so it says nothing about what moved.
	const [first, ...rest] = snapshots.filter(
		(snapshot): snapshot is Snapshot => snapshot !== undefined
	)
	for (const transform of first?.transforms ?? []) {
		parents.set(transform.referenceFrame, transform.poseInObserverFrame?.referenceFrame ?? '')
		firstPoses.set(transform.referenceFrame, transform.poseInObserverFrame?.pose)
	}

	for (const snapshot of rest) {
		const seen = new Set<string>()
		for (const transform of snapshot.transforms) {
			const name = transform.referenceFrame
			seen.add(name)
			if (
				!firstPoses.has(name) ||
				!isSamePose(firstPoses.get(name), transform.poseInObserverFrame?.pose)
			) {
				changed.add(name)
			}
		}
		for (const name of firstPoses.keys()) {
			if (!seen.has(name)) changed.add(name)
		}
	}

	const moving = new Set<string>()
	for (const name of new Set([...firstPoses.keys(), ...changed])) {
		if (hasMovingAncestor(name, parents, changed)) moving.add(name)
	}
	return moving
}

function isSamePose(a: Pose | undefined, b: Pose | undefined): boolean {
	return POSE_KEYS.every(
		(key) => Math.abs((a?.[key] ?? 0) - (b?.[key] ?? 0)) <= SAME_VALUE_TOLERANCE
	)
}

/** Whether `name` or a frame up its parent chain changed pose. Stops on a cycle rather than looping. */
function hasMovingAncestor(
	name: string,
	parents: ReadonlyMap<string, string>,
	changed: ReadonlySet<string>
): boolean {
	const visited = new Set<string>()
	let current: string | undefined = name
	while (current !== undefined && !visited.has(current)) {
		if (changed.has(current)) return true
		visited.add(current)
		current = parents.get(current)
	}
	return false
}
