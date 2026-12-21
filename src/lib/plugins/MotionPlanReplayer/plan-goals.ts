import { z } from 'zod'

import { Pose } from '#lib/math/index.js'

import { splitJsonObjects } from './parse-plan'

/** RDK's `motionplan.PositionOnly`: the planner ignores orientation when it checks a goal. */
const POSITION_ONLY_METRIC = 'position_only'

/** RDK's protojson `Pose`: millimeters, `theta` in degrees, and a zero field left out. */
const PoseSchema = z
	.object({
		x: z.number().optional(),
		y: z.number().optional(),
		z: z.number().optional(),
		oX: z.number().optional(),
		oY: z.number().optional(),
		oZ: z.number().optional(),
		theta: z.number().optional(),
	})
	.transform(({ x, y, z, oX, oY, oZ, theta }) => new Pose(x, y, z, oX, oY, oZ, theta))

const PoseInFrameSchema = z.object({
	referenceFrame: z.string(),
	pose: PoseSchema,
})

const FramePosesSchema = z.record(z.string(), PoseInFrameSchema)
const ConfigurationSchema = z.record(z.string(), z.array(z.number()))

/** A goal names frame poses, joint positions, or neither, as with a point-cloud goal. */
const GoalSchema = z.object({
	poses: FramePosesSchema.nullish().transform((poses) => poses ?? undefined),
	configuration: ConfigurationSchema.nullish().transform(
		(configuration) => configuration ?? undefined
	),
})

const RequestChunkSchema = z.object({
	goals: z.array(GoalSchema).nullish(),
	planner_options: z.object({ goal_metric_type: z.string().optional() }).nullish(),
})

const ResponseChunkSchema = z.object({
	trajectory: z.array(ConfigurationSchema).nullish(),
	path: z.array(FramePosesSchema).nullish(),
})

export type PoseInFrame = z.infer<typeof PoseInFrameSchema>
export type FramePoses = z.infer<typeof FramePosesSchema>
export type PlanGoal = z.infer<typeof GoalSchema>

/** What a plan says about its goals and the route that reached them, one `path` entry per waypoint. */
export interface PlanGoals {
	goals: PlanGoal[]
	trajectory: Record<string, number[]>[]
	/** The world pose of every frame at each waypoint. Empty when the plan file predates it. */
	path: FramePoses[]
	isPositionOnly: boolean
}

/**
 * Reads the goals, trajectory and path out of a plan file. A plan that cannot be read reports no
 * goals rather than throwing, since goals only add markers to a plan that already replays.
 */
export function readPlanGoals(content: string): PlanGoals {
	const result: PlanGoals = { goals: [], trajectory: [], path: [], isPositionOnly: false }

	for (const raw of splitPlanChunks(content)) {
		const request = RequestChunkSchema.safeParse(raw)
		if (request.success && request.data.goals) {
			result.goals = request.data.goals
			result.isPositionOnly =
				request.data.planner_options?.goal_metric_type === POSITION_ONLY_METRIC
		}

		const response = ResponseChunkSchema.safeParse(raw)
		if (!(response.success && response.data.trajectory)) {
			continue
		}

		result.trajectory = response.data.trajectory
		result.path = response.data.path ?? []
	}

	return result
}

function splitPlanChunks(content: string): unknown[] {
	try {
		return splitJsonObjects(content).map((raw) => JSON.parse(raw) as unknown)
	} catch {
		return []
	}
}
