/**
 * Longest a single pass may plausibly take. A pass whose beginning timestamp was never
 * written resolves as its end time since the GPU clock's epoch, which lands far above this.
 */
const MAX_PASS_MS = 1000

/** three.js keys each pass `<prefix>:<context id>:f<frame>`. */
const FRAME_SUFFIX = /:f(\d+)$/

/**
 * Averages GPU milliseconds per frame from three.js's resolved per-pass durations.
 *
 * Drops passes whose timestamps are not usable. A pass whose end-of-pass timestamp was
 * never written resolves to `0 - begin`, a large negative number. A frame counts only if
 * at least one of its passes survives.
 *
 * @returns `undefined` when no pass survives.
 */
export function computeAverageFrameGpuMs(
	passDurations: ReadonlyMap<string, number>
): number | undefined {
	let totalMs = 0
	const frames = new Set<string>()

	for (const [uid, durationMs] of passDurations) {
		const frame = FRAME_SUFFIX.exec(uid)?.[1]

		if (frame === undefined || !(durationMs >= 0 && durationMs <= MAX_PASS_MS)) {
			continue
		}

		totalMs += durationMs
		frames.add(frame)
	}

	return frames.size === 0 ? undefined : totalMs / frames.size
}
