import { describe, expect, it } from 'vitest'

import { collectStreamIDsByMid } from '../peerStreams'

const SDP = [
	'v=0',
	'o=- 1 2 IN IP4 127.0.0.1',
	'm=video 9 UDP/TLS/RTP/SAVPF 96',
	'a=mid:0',
	'a=msid:main-cam track-a',
	'm=video 9 UDP/TLS/RTP/SAVPF 96',
	'a=mid:1',
	'a=msid:- track-b',
	'm=video 9 UDP/TLS/RTP/SAVPF 96',
	'a=mid:2',
	'a=inactive',
	'm=video 9 UDP/TLS/RTP/SAVPF 96',
	'a=mid:3',
	'a=msid:remote+wrist-cam track-d',
	'',
].join('\r\n')

describe('collectStreamIDsByMid', () => {
	it('maps each media section with a stream to its stream id, skipping streamless sections', () => {
		expect([...collectStreamIDsByMid(SDP)]).toEqual([
			['0', 'main-cam'],
			['3', 'remote+wrist-cam'],
		])
	})
})
