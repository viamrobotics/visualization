import { TimestampQuery, type WebGPURenderer } from 'three/webgpu'

import { computeAverageFrameGpuMs } from './computeAverageFrameGpuMs'

/** Not in `@types/three`: the backend's timestamp switch and the pools it resolves. */
interface TimestampBackend {
	timestampQueryPool: Partial<Record<string, { timestamps: ReadonlyMap<string, number> }>>
	trackTimestamp: boolean
}

export interface GpuFrameTimer {
	dispose: () => void
	/** Milliseconds the GPU spent per frame, averaged over the most recently resolved frames. */
	readonly elapsedMs: number
	end: () => void
}

/**
 * Measures how long the GPU spends rendering each frame. Call `end` once per rendered frame.
 *
 * Returns `undefined` where the device has no `timestamp-query` feature, which on the
 * WebGL2 backend means no `EXT_disjoint_timer_query_webgl2`: Safari and a stock Firefox.
 *
 * Turns the renderer's timestamp tracking on for as long as the timer lives. Queries
 * resolve some frames after they are issued, so `elapsedMs` trails the frame on screen.
 */
export const createGpuFrameTimer = (renderer: WebGPURenderer): GpuFrameTimer | undefined => {
	if (!renderer.hasFeature('timestamp-query')) {
		return undefined
	}

	const backend = renderer.backend as unknown as TimestampBackend
	backend.trackTimestamp = true

	let elapsedMs = 0
	let isResolving = false
	let isDisposed = false
	// Queries an earlier timer left unresolved in the pool would skew the first average.
	let isFirstResolve = true

	const resolve = async (): Promise<void> => {
		isResolving = true

		try {
			// The return value is only the latest frame's total, with unusable passes summed in.
			// Average the per-pass durations the pool keeps instead.
			await renderer.resolveTimestampsAsync(TimestampQuery.RENDER)

			const pool = backend.timestampQueryPool[TimestampQuery.RENDER]

			if (isDisposed || pool === undefined) {
				return
			}

			if (isFirstResolve) {
				isFirstResolve = false
				return
			}

			elapsedMs = computeAverageFrameGpuMs(pool.timestamps) ?? elapsedMs
		} finally {
			isResolving = false
		}
	}

	return {
		dispose() {
			isDisposed = true
			backend.trackTimestamp = false
		},

		get elapsedMs() {
			return elapsedMs
		},

		end() {
			if (!isResolving) {
				void resolve()
			}
		},
	}
}
