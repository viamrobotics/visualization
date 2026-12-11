import { MachineConnectionEvent } from '@viamrobotics/sdk'
import { useConnectionStatus, useRobotClient } from '@viamrobotics/svelte-sdk'
import { flushSync } from 'svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { type CameraStreamsContext, createCameraStreams } from '../useCameraStreams.svelte'

const streamRequests = vi.hoisted(() => ({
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
		add = streamRequests.add
		remove = streamRequests.remove
	},
}))

type TrackListener = (event: unknown) => void

function buildRobot() {
	const listeners = new Set<TrackListener>()

	return {
		on: (_event: 'track', listener: TrackListener) => listeners.add(listener),
		off: (_event: 'track', listener: TrackListener) => listeners.delete(listener),
		deliverTrack: (streamID: string) => {
			const stream = {
				id: streamID,
				addEventListener: vi.fn(),
				getTracks: () => [{}],
			} as unknown as MediaStream

			for (const listener of listeners) listener({ streams: [stream] })
			flushSync()
			return stream
		},
	}
}

function buildCameraStreams(robot: ReturnType<typeof buildRobot>) {
	vi.mocked(useRobotClient).mockReturnValue({ current: robot } as unknown as ReturnType<
		typeof useRobotClient
	>)
	vi.mocked(useConnectionStatus).mockReturnValue({
		current: MachineConnectionEvent.CONNECTED,
	} as ReturnType<typeof useConnectionStatus>)

	let cameraStreams: CameraStreamsContext | undefined
	const disposeRoot = $effect.root(() => {
		cameraStreams = createCameraStreams(() => 'part')
	})
	flushSync()

	if (!cameraStreams) throw new Error('createCameraStreams did not run')
	return { cameraStreams, disposeRoot }
}

describe('createCameraStreams', () => {
	let robot: ReturnType<typeof buildRobot>
	let cameraStreams: CameraStreamsContext
	let disposeRoot: () => void

	beforeEach(() => {
		streamRequests.add.mockResolvedValue()
		streamRequests.remove.mockResolvedValue()
		robot = buildRobot()
		;({ cameraStreams, disposeRoot } = buildCameraStreams(robot))
	})

	afterEach(() => {
		disposeRoot()
	})

	it('reuses a stream another client already opened, without adding or removing it', () => {
		const stream = robot.deliverTrack('cam')

		const release = cameraStreams.request('cam')
		release()

		expect(cameraStreams.streamFor('cam')).toBe(stream)
		expect(streamRequests.add).not.toHaveBeenCalled()
		expect(streamRequests.remove).not.toHaveBeenCalled()
	})

	it('opens a stream no client has open, and closes it on release', () => {
		const release = cameraStreams.request('cam')
		const stream = robot.deliverTrack('cam')
		release()

		expect(cameraStreams.streamFor('cam')).toBe(stream)
		expect(streamRequests.add.mock.calls).toEqual([['cam']])
		expect(streamRequests.remove.mock.calls).toEqual([['cam']])
	})

	it('keeps a stream it opened until the last of two requests releases it', () => {
		const releaseFirst = cameraStreams.request('cam')
		robot.deliverTrack('cam')
		const releaseSecond = cameraStreams.request('cam')

		releaseFirst()

		expect(streamRequests.remove, 'closed while a request still held it').not.toHaveBeenCalled()

		releaseSecond()

		expect(streamRequests.add.mock.calls).toEqual([['cam']])
		expect(streamRequests.remove.mock.calls).toEqual([['cam']])
	})

	it("finds a remote camera's track named with + in place of :", () => {
		const stream = robot.deliverTrack('remote+cam')

		expect(cameraStreams.streamFor('remote:cam')).toBe(stream)
	})

	it('records why opening a stream failed', async () => {
		streamRequests.add.mockRejectedValue(new Error('unknown stream'))

		cameraStreams.request('cam')
		await vi.waitFor(() => expect(cameraStreams.errorFor('cam')?.message).toBe('unknown stream'))
	})
})
