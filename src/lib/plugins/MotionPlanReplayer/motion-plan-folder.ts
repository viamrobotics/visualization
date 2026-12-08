import type { FolderSpec } from '#lib/ecs/index.js'

import { traits } from '#lib/ecs/index.js'

/**
 * The world tree folder for the replayed plan. Its order comes ahead of Drawn (700), which claims
 * `SnapshotAPI`, so plan frames stay with their plan rather than splitting off into Drawn.
 */
export const MOTION_PLAN_FOLDER = {
	id: 'motion-plan',
	name: 'Motion plan',
	order: 650,
	sources: [traits.MotionPlan],
} satisfies FolderSpec
