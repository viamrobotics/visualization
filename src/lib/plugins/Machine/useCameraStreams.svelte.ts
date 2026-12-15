import { MachineConnectionEvent, StreamClient } from '@viamrobotics/sdk'
import { useConnectionStatus, useRobotClient } from '@viamrobotics/svelte-sdk'
import { getContext, setContext, untrack } from 'svelte'
import { SvelteMap } from 'svelte/reactivity'

import { collectReceivedStreams } from './peerStreams'

const key = Symbol('camera-streams-context')

export interface CameraStreamsContext {
	/** The live video for a camera, from whichever stream client opened it. */
	streamFor: (name: string) => MediaStream | undefined
	/** Why the stream this context opened for `name` failed, if it did. */
	errorFor: (name: string) => Error | undefined
	/**
	 * Keeps a camera's live video available until the returned release is called. Call it from an
	 * effect: the effect re-runs to request again after a reconnect, or when a stream it reused
	 * goes away.
	 *
	 * A camera already streaming, such as one a test card opened, is reused and never closed from
	 * here. The reverse is not covered: while this context holds a stream open, the SDK's
	 * `getStream` for the same camera on another client waits for a track that never comes.
	 */
	request: (name: string) => () => void
}

/** What `open` returns for a camera it found already streaming. */
const REUSED = Symbol('reused')

/**
 * Records every camera stream the machine connection carries, from any stream client on it,
 * including streams that were open before this was created.
 *
 * The SDK's `getStream` waits for a new track event, which never comes for a camera another
 * client already streams on the same connection. Keeping every stream lets a later caller reuse
 * it.
 */
export const createCameraStreams = (partID: () => string): CameraStreamsContext => {
	const client = useRobotClient(partID)
	const connectionStatus = useConnectionStatus(partID)

	const streams = new SvelteMap<string, MediaStream>()
	const errors = new SvelteMap<string, Error>()
	const requestCounts = new Map<string, number>()
	/** Cameras this context opened whose `addStream` succeeded, on `addedBy`. */
	const added = new Set<string>()
	/** Cameras with an `addStream` in flight, so a reconnect doesn't send a second. */
	const adding = new Set<string>()
	/** Cameras whose `removeStream` failed while disconnected. The SDK re-adds them on reconnect. */
	const pendingRemovals = new Set<string>()
	let addedBy: StreamClient | undefined

	const isConnected = $derived(connectionStatus.current === MachineConnectionEvent.CONNECTED)
	// One per robot client, not per connection. The SDK's client re-adds what it opened after a
	// reconnect and never detaches its listeners, so a client per reconnect would pile up.
	const streamClient = $derived(client.current ? new StreamClient(client.current) : undefined)

	function record(id: string, stream: MediaStream) {
		streams.set(id, stream)

		const forget = () => {
			if (
				streams.get(id) !== stream ||
				stream.getTracks().some((track) => track.readyState === 'live')
			)
				return
			streams.delete(id)
		}
		stream.addEventListener('removetrack', forget)
		for (const track of stream.getTracks()) track.addEventListener('ended', forget)
	}

	$effect(() => {
		const robot = client.current
		if (!robot || !isConnected) return

		untrack(() => {
			const peer = robot.peerConnection
			if (!peer) return
			for (const [id, stream] of collectReceivedStreams(peer)) {
				if (!streams.has(id)) record(id, stream)
			}
		})

		function ontrack(event: unknown) {
			const [stream] = (event as RTCTrackEvent).streams
			if (stream) record(stream.id, stream)
		}

		robot.on('track', ontrack)

		return () => {
			robot.off('track', ontrack)
			streams.clear()
		}
	})

	// After a reconnect: retry what failed while the connection was down. The SDK's client re-adds
	// what it had already added, so only requests that never got that far are added here.
	$effect(() => {
		const opener = streamClient
		if (!opener || !isConnected) return

		untrack(() => {
			if (opener !== addedBy) {
				added.clear()
				addedBy = opener
			}

			for (const name of pendingRemovals) {
				pendingRemovals.delete(name)
				removeStream(opener, name)
			}

			for (const name of requestCounts.keys()) {
				if (!added.has(name) && !adding.has(name)) addStream(opener, name)
			}
		})
	})

	function streamFor(name: string) {
		// The SDK requests a remote camera's stream with `+` in place of `:`, so its track may carry either name.
		return streams.get(name) ?? streams.get(name.replaceAll(':', '+'))
	}

	function addStream(opener: StreamClient, name: string) {
		errors.delete(name)
		adding.add(name)
		opener.add(name).then(
			() => {
				adding.delete(name)
				added.add(name)
				// Released while the request was in flight.
				if (!requestCounts.has(name)) removeStream(opener, name)
			},
			(error: unknown) => {
				adding.delete(name)
				errors.set(name, error instanceof Error ? error : new Error(String(error)))
			}
		)
	}

	function removeStream(opener: StreamClient, name: string) {
		added.delete(name)
		opener.remove(name).catch(() => {
			// A stream already gone with its resource has nothing left to release.
			if (!untrack(() => isConnected)) pendingRemovals.add(name)
		})
	}

	function open(name: string, opener: StreamClient | undefined): (() => void) | typeof REUSED {
		if (!opener) return () => {}
		if (!requestCounts.has(name) && streamFor(name) !== undefined) return REUSED

		const count = requestCounts.get(name) ?? 0
		requestCounts.set(name, count + 1)
		if (count === 0 && isConnected) addStream(opener, name)

		return () => {
			const remaining = (requestCounts.get(name) ?? 1) - 1
			if (remaining > 0) {
				requestCounts.set(name, remaining)
				return
			}

			requestCounts.delete(name)
			errors.delete(name)
			if (added.has(name)) removeStream(opener, name)
		}
	}

	function request(name: string) {
		// Tracked, so the caller's effect requests again from a new client.
		const opener = streamClient
		const opened = untrack(() => open(name, opener))
		if (opened !== REUSED) return opened

		// Tracked only when reused: if the other client closes it, the caller's effect re-runs and
		// opens it here. A stream this context opened stays untracked, or its own arrival would
		// release it.
		streamFor(name)
		return () => {}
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
