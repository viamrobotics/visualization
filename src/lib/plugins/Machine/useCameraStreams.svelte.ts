import { MachineConnectionEvent, StreamClient } from '@viamrobotics/sdk'
import { useConnectionStatus, useRobotClient } from '@viamrobotics/svelte-sdk'
import { getContext, setContext, untrack } from 'svelte'
import { SvelteMap } from 'svelte/reactivity'

const key = Symbol('camera-streams-context')

export interface CameraStreamsContext {
	/** The live video for a camera, from whichever stream client opened it. */
	streamFor: (name: string) => MediaStream | undefined
	/** Why the stream this context opened for `name` failed, if it did. */
	errorFor: (name: string) => Error | undefined
	/**
	 * Keeps a camera's live video open until the returned release is called. A camera that is
	 * already streaming, such as one a test card opened, is reused and never closed from here.
	 * Reads the connection reactively, so call it from an effect to re-request after a reconnect.
	 */
	request: (name: string) => () => void
}

/**
 * Records every camera track the machine connection delivers, from any stream client on it.
 *
 * The SDK's `getStream` waits for a new track event, which never comes for a camera another
 * client already streams on the same connection. Keeping every track that arrives lets a later
 * caller reuse it.
 */
export const createCameraStreams = (partID: () => string): CameraStreamsContext => {
	const client = useRobotClient(partID)
	const connectionStatus = useConnectionStatus(partID)

	const streams = new SvelteMap<string, MediaStream>()
	const errors = new SvelteMap<string, Error>()
	const requestCounts = new Map<string, number>()

	const isConnected = $derived(connectionStatus.current === MachineConnectionEvent.CONNECTED)
	const streamClient = $derived(
		isConnected && client.current ? new StreamClient(client.current) : undefined
	)

	$effect(() => {
		const robot = client.current
		if (!robot || !isConnected) return

		function ontrack(event: unknown) {
			const [stream] = (event as RTCTrackEvent).streams
			if (!stream) return

			streams.set(stream.id, stream)
			stream.addEventListener('removetrack', () => {
				if (stream.getTracks().length === 0) streams.delete(stream.id)
			})
		}

		robot.on('track', ontrack)

		return () => {
			robot.off('track', ontrack)
			streams.clear()
			errors.clear()
			requestCounts.clear()
		}
	})

	function streamFor(name: string) {
		// The SDK requests a remote camera's stream with `+` in place of `:`, so its track may carry either name.
		return streams.get(name) ?? streams.get(name.replaceAll(':', '+'))
	}

	function request(name: string) {
		// Read tracked, so a caller's effect requests again on reconnect. Nothing else is, or its own
		// arriving track would re-run that effect and release the stream it just opened.
		const opener = streamClient
		return untrack(() => open(name, opener))
	}

	function open(name: string, opener: StreamClient | undefined) {
		const isOpenedHere =
			opener !== undefined && (requestCounts.has(name) || streamFor(name) === undefined)
		if (!isOpenedHere) return () => {}

		const count = requestCounts.get(name) ?? 0
		requestCounts.set(name, count + 1)

		if (count === 0) {
			errors.delete(name)
			opener.add(name).catch((error: unknown) => {
				errors.set(name, error instanceof Error ? error : new Error(String(error)))
			})
		}

		return () => {
			const remaining = (requestCounts.get(name) ?? 1) - 1
			if (remaining > 0) {
				requestCounts.set(name, remaining)
				return
			}

			requestCounts.delete(name)
			errors.delete(name)
			// The stream may already be gone with its resource. There is nothing left to release.
			opener.remove(name).catch(() => {})
		}
	}

	return {
		streamFor,
		errorFor: (name) => errors.get(name),
		request,
	}
}

export const provideCameraStreams = (partID: () => string) => {
	setContext<CameraStreamsContext>(key, createCameraStreams(partID))
}

export const useCameraStreams = (): CameraStreamsContext => {
	const context = getContext<CameraStreamsContext | undefined>(key)
	if (!context) throw new Error('useCameraStreams must be called inside <Machine>.')
	return context
}
