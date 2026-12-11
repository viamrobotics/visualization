import { describe, expect, it } from 'vitest'

import { resolveLiveImageStatus } from '../camera-live-image'

const nothingYet = { hasStream: false, hasFrame: false, error: undefined, isOverdue: false }

describe('resolveLiveImageStatus', () => {
	it.each([
		{
			label: 'connecting before a stream exists',
			state: nothingYet,
			expected: { phase: 'waiting', note: 'Connecting to the live image…' },
		},
		{
			label: 'still waiting once a stream exists but no frame has drawn',
			state: { ...nothingYet, hasStream: true },
			expected: { phase: 'waiting', note: 'Waiting for the first frame…' },
		},
		{
			label: 'playing once a frame has drawn',
			state: { ...nothingYet, hasStream: true, hasFrame: true },
			expected: { phase: 'playing' },
		},
		{
			label: 'failed with the reason when opening the stream failed',
			state: { ...nothingYet, error: new Error('unknown stream') },
			expected: {
				phase: 'failed',
				note: "Couldn't open this camera's live image: unknown stream",
			},
		},
		{
			label: 'failed when no frame arrived in time',
			state: { ...nothingYet, hasStream: true, isOverdue: true },
			expected: { phase: 'failed', note: 'No video has arrived from this camera.' },
		},
	])('reports $label', ({ state, expected }) => {
		expect(resolveLiveImageStatus(state)).toEqual(expected)
	})
})
