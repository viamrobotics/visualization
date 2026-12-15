const WORLD_FRAME = 'world'

/**
 * The frame a world-state obstacle declared in `referenceFrame` is drawn under, so it lands where
 * RDK's motion planner collision-checks it.
 *
 * RDK resolves obstacles through `WorldState.ObstaclesInWorldFrame`, whose `FrameSystem.Transform`
 * places a `GeometriesInFrame` from a non-world frame through that frame's parent and skips the
 * frame's own pose. Parenting the obstacle to `referenceFrame` itself would apply that pose and draw
 * it offset from where the planner sees it. A frame missing from `parents` keeps its own name, so
 * the obstacle shows as orphaned rather than silently moving to the world origin.
 */
export function resolveObstacleParentFrame(
	referenceFrame: string,
	parents: Readonly<Record<string, string>>
): string {
	if (referenceFrame === '' || referenceFrame === WORLD_FRAME) return WORLD_FRAME
	return parents[referenceFrame] ?? referenceFrame
}
