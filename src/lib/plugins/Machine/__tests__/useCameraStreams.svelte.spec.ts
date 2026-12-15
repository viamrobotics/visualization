import { MachineConnectionEvent } from '@viamrobotics/sdk'
import { useConnectionStatus, useRobotClient } from '@viamrobotics/svelte-sdk'
import { flushSync } from 'svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { type CameraStreamsContext, createCameraStreams } from '../useCameraStreams.svelte'

const streamClients = vi.hoisted(() => ({
	created: 0,
	add: vi.fn<(name: string) => Promise<void>>(),
	remove: vi.fn<(name: string) => Promise<void>>(),
}))

vi.mock('@viamrobotics/svelte-sdk', () => ({
	useConnectionStatus: vi.fn(),
	useRobotClient: vi.fn(),
}))

vi.mock('@viamrobotics/sdk', async (importOriginal) => ({
	...(await importOriginal<typeof import('@viamrobotics/sdk')>()),
	StreamClient: class {
		add = streamClients.add
		remove = streamClients.remove
		constructor() {
			streamClients.created++
		}
	},
}))

type TrackListener = (event: unknown) => void

interface FakeStream extends MediaStream {
	end: () => void
}

function buildStream(id: string): FakeStream {
	const track = Object.assign(new EventTarget(), { readyState: 'live' as MediaStreamTrackState })
	const stream = Object.assign(new EventTarget(), {
		id,
		getTracks: () => [track],
		end: () => {
			track.readyState = 'ended'
			track.dispatchEvent(new Event('ended'))
		},
	})
	return stream as unknown as FakeStream
}

function buildPeerReceiving(streamID: string): RTCPeerConnection {
	const [track] = document.createElement('canvas').captureStream().getVideoTracks()
	return {
		remoteDescription: {
			sdp: `v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\na=mid:0\r\na=msid:${streamID} track-a\r\n`,
		},
		getTransceivers: () => [{ mid: '0', currentDirection: 'recvonly', receiver: { track } }],
	} as unknown as RTCPeerConnection
}

function buildMachine(peerConnection?: RTCPeerConnection) {
	const listeners = new Set<TrackListener>()
	let status = $state(MachineConnectionEvent.CONNECTED)
	const robot = {
		peerConnection,
		on: (_event: 'track', listener: TrackListener) => listeners.add(listener),
		off: (_event: 'track', listener: TrackListener) => listeners.delete(listener),
	}

	vi.mocked(useRobotClient).mockReturnValue({ current: robot } as unknown as ReturnType<
		typeof useRobotClient
	>)
	vi.mocked(useConnectionStatus).mockReturnValue({
		get current() {
			return status
		},
	} as ReturnType<typeof useConnectionStatus>)

	return {
		deliverTrack: (streamID: string) => {
			const stream = buildStream(streamID)
			for (const listener of listeners) listener({ streams: [stream] })
			flushSync()
			return stream
		},
		setConnected: (isConnected: boolean) => {
			status = isConnected ? MachineConnectionEvent.CONNECTED : MachineConnectionEvent.DISCONNECTED
			flushSync()
		},
	}
}

function buildCameraStreams(requested: string[] = []) {
	let cameraStreams: CameraStreamsContext | undefined
	const disposeRoot = $effect.root(() => {
		const context = createCameraStreams(() => 'part')
		cameraStreams = context
		for (const name of requested) $effect(() => context.request(name))
	})
	flushSync()

	if (!cameraStreams) throw new Error('createCameraStreams did not run')
	return { cameraStreams, disposeRoot }
}

function requestFromEffect(cameraStreams: CameraStreamsContext, name: string) {
	const dispose = $effect.root(() => {
		$effect(() => cameraStreams.request(name))
	})
	flushSync()
	return dispose
}

describe('createCameraStreams', () => {
	let disposeRoot: (() => void) | undefined

	beforeEach(() => {
		streamClients.created = 0
		streamClients.add.mockResolvedValue()
		streamClients.remove.mockResolvedValue()
	})

	afterEach(() => {
		disposeRoot?.()
		disposeRoot = undefined
	})

	it('reuses a stream another client already opened, without adding or removing it', () => {
		const machine = buildMachine()
		const built = buildCameraStreams()
		disposeRoot = built.disposeRoot
		const stream = machine.deliverTrack('cam')

		built.cameraStreams.request('cam')()

		expect(built.cameraStreams.streamFor('cam')).toBe(stream)
		expect(streamClients.add).not.toHaveBeenCalled()
		expect(streamClients.remove).not.toHaveBeenCalled()
	})

	it('reuses a stream the connection was receiving before it was created', () => {
		buildMachine(buildPeerReceiving('cam'))
		const built = buildCameraStreams()
		disposeRoot = built.disposeRoot

		built.cameraStreams.request('cam')()

		expect(built.cameraStreams.streamFor('cam')?.getTracks()).toHaveLength(1)
		expect(streamClients.add).not.toHaveBeenCalled()
	})

	it('opens a stream itself once a stream it reused ends', async () => {
		const machine = buildMachine()
		const built = buildCameraStreams()
		disposeRoot = built.disposeRoot
		const stream = machine.deliverTrack('cam')
		const disposeRequest = requestFromEffect(built.cameraStreams, 'cam')
		expect(streamClients.add, 'added a stream it could reuse').not.toHaveBeenCalled()

		stream.end()
		flushSync()

		await vi.waitFor(() => expect(streamClients.add.mock.calls).toEqual([['cam']]))
		disposeRequest()
	})

	it('opens a stream no client has open, and closes it on release', async () => {
		const machine = buildMachine()
		const built = buildCameraStreams()
		disposeRoot = built.disposeRoot
		const release = built.cameraStreams.request('cam')
		machine.deliverTrack('cam')
		await vi.waitFor(() => expect(streamClients.add).toHaveBeenCalled())

		release()

		expect(streamClients.add.mock.calls).toEqual([['cam']])
		expect(streamClients.remove.mock.calls).toEqual([['cam']])
	})

	it('closes a stream released before its add finished, once the add finishes', async () => {
		buildMachine()
		const built = buildCameraStreams()
		disposeRoot = built.disposeRoot

		built.cameraStreams.request('cam')()

		await vi.waitFor(() => expect(streamClients.remove.mock.calls).toEqual([['cam']]))
	})

	it('keeps a stream it opened until the last of two requests releases it', async () => {
		const machine = buildMachine()
		const built = buildCameraStreams()
		disposeRoot = built.disposeRoot
		const releaseFirst = built.cameraStreams.request('cam')
		machine.deliverTrack('cam')
		const releaseSecond = built.cameraStreams.request('cam')
		await vi.waitFor(() => expect(streamClients.add).toHaveBeenCalled())

		releaseFirst()

		expect(streamClients.remove, 'closed while a request still held it').not.toHaveBeenCalled()

		releaseSecond()

		expect(streamClients.remove.mock.calls).toEqual([['cam']])
	})

	it('builds one stream client across reconnects', () => {
		const machine = buildMachine()
		const built = buildCameraStreams(['cam'])
		disposeRoot = built.disposeRoot

		machine.setConnected(false)
		machine.setConnected(true)

		expect(streamClients.created).toBe(1)
	})

	it('retries a removal that failed while disconnected once it reconnects', async () => {
		const machine = buildMachine()
		const built = buildCameraStreams()
		disposeRoot = built.disposeRoot
		const release = built.cameraStreams.request('cam')
		await vi.waitFor(() => expect(streamClients.add).toHaveBeenCalled())
		machine.setConnected(false)
		streamClients.remove.mockRejectedValueOnce(new Error('disconnected'))
		release()
		await vi.waitFor(() => expect(streamClients.remove).toHaveBeenCalledTimes(1))

		machine.setConnected(true)

		await vi.waitFor(() => expect(streamClients.remove.mock.calls).toEqual([['cam'], ['cam']]))
	})

	it('adds a stream requested while disconnected once it reconnects', () => {
		const machine = buildMachine()
		machine.setConnected(false)
		const built = buildCameraStreams(['cam'])
		disposeRoot = built.disposeRoot

		machine.setConnected(true)

		expect(streamClients.add.mock.calls).toEqual([['cam']])
	})

	it("finds a remote camera's track named with + in place of :", () => {
		const machine = buildMachine()
		const built = buildCameraStreams()
		disposeRoot = built.disposeRoot

		const stream = machine.deliverTrack('remote+cam')

		expect(built.cameraStreams.streamFor('remote:cam')).toBe(stream)
	})

	it('records why opening a stream failed', async () => {
		buildMachine()
		streamClients.add.mockRejectedValue(new Error('unknown stream'))
		const built = buildCameraStreams()
		disposeRoot = built.disposeRoot

		built.cameraStreams.request('cam')

		await vi.waitFor(() =>
			expect(built.cameraStreams.errorFor('cam')?.message).toBe('unknown stream')
		)
	})
})
