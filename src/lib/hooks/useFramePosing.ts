import type { RobotClientContext } from '@viamrobotics/svelte-sdk'
import type { Entity } from 'koota'
import type { Matrix4 } from 'three'

import { getContext, setContext } from 'svelte'

import type { ExplainedPosing, FramePairPosing } from './livePoses/liveFrameModel'
import type { ComponentReading } from './useComponentInputs.svelte'
import type { usePoseRefetchOptions } from './usePoseRefetchOptions.svelte'

const key = Symbol('frame-posing-context')

/** What one `<FramePose>` reports about its frame, for the poll-wide staleness and refetch. */
export interface FramePoseRecord {
	/** The frame's name, or `undefined` once its entity has gone. */
	readonly name: string | undefined
	/** The components whose joint readings pose the frame. Absent when it polls `getPose`. */
	readonly computedComponents: ReadonlySet<string> | undefined
	/** When its `getPose` last returned. Absent when joint readings pose it. */
	readonly pollUpdatedAt: number | undefined
	refetch: () => Promise<unknown>
}

/** What `providePoses` shares with each frame's `<FramePose>`: the machine-wide posing inputs and a registry. */
export interface FramePosingContext {
	readonly robotClient: RobotClientContext
	readonly queryOptions: ReturnType<typeof usePoseRefetchOptions>['options']
	/** Polling at 30 or 60 fps, where per-frame "Fetching..." notices collapse to one summary. */
	readonly isLiveRate: boolean
	/** The `source` every pose diagnostic publishes under, so a part change clears them together. */
	readonly diagnosticSource: string
	/** The frame to ask a pose for: a kinematics component's mount rather than the component itself. */
	resolveQueryName: (frameName: string | undefined) => string | undefined
	resolvePosing: (queryName: string, queryParent: string) => FramePairPosing
	/** Whether `component` has a reading that fits its kinematics, so frames it moves can be posed from joints. */
	isReadable: (component: string) => boolean
	/** The frame's pose from its explained path, or `undefined` until every component on it has a reading. */
	computeMatrix: (posing: ExplainedPosing) => Matrix4 | undefined
	findReading: (component: string) => ComponentReading | undefined
	/** Records `entity`'s latest pose state. Called whenever it changes. */
	report: (entity: Entity, record: FramePoseRecord) => void
	/** Drops `entity`'s record. Called when its `<FramePose>` unmounts. */
	forget: (entity: Entity) => void
}

export function provideFramePosing(context: FramePosingContext): void {
	setContext<FramePosingContext>(key, context)
}

/** @throws When `part` is rendered outside `providePoses`. */
export function useFramePosing(part: string): FramePosingContext {
	const context = getContext<FramePosingContext | undefined>(key)
	if (!context) throw new Error(`${part} must be rendered inside a <Machine>.`)
	return context
}
