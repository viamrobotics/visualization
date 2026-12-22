import { describe, expect, it } from 'vitest'

import { computeAverageFrameGpuMs } from '../computeAverageFrameGpuMs'

describe('computeAverageFrameGpuMs', () => {
	it('sums the passes of each frame and averages across frames', () => {
		const durations = new Map([
			['r:0:1:f10', 2],
			['r:1:2:f10', 1],
			['r:0:1:f11', 4],
		])

		expect(computeAverageFrameGpuMs(durations)).toBe(3.5)
	})

	it('drops a pass whose end timestamp was never written', () => {
		const durations = new Map([
			['r:0:1:f10', 2],
			['r:1:2:f10', -1_234_567_890],
		])

		expect(computeAverageFrameGpuMs(durations)).toBe(2)
	})

	it('drops a pass whose begin timestamp was never written', () => {
		const durations = new Map([
			['r:0:1:f10', 2],
			['r:1:2:f10', 9_876_543],
		])

		expect(computeAverageFrameGpuMs(durations)).toBe(2)
	})

	it('leaves out a frame whose every pass was dropped', () => {
		const durations = new Map([
			['r:0:1:f10', 2],
			['r:0:1:f11', -5],
		])

		expect(computeAverageFrameGpuMs(durations)).toBe(2)
	})

	it('returns undefined when no pass is usable', () => {
		expect(computeAverageFrameGpuMs(new Map([['r:0:1:f10', -5]]))).toBeUndefined()
	})
})
