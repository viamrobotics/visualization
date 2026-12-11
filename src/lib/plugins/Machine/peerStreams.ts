const SDP_MEDIA_SECTION = /\r?\nm=/
const SDP_MID = /^a=mid:(\S+)/m
const SDP_MSID = /^a=msid:(\S+)/m

/** The `a=msid` stream id WebRTC writes for a track that belongs to no stream. */
const NO_STREAM_ID = '-'

/**
 * The media stream id each SDP media section belongs to, keyed by the section's `mid`. A
 * section without an `a=msid` line carries no stream, such as one whose stream was removed.
 */
export const collectStreamIDsByMid = (sdp: string): Map<string, string> => {
	const streamIDs = new Map<string, string>()

	for (const section of sdp.split(SDP_MEDIA_SECTION)) {
		const mid = SDP_MID.exec(section)?.[1]
		const streamID = SDP_MSID.exec(section)?.[1]
		if (mid === undefined || streamID === undefined || streamID === NO_STREAM_ID) continue
		streamIDs.set(mid, streamID)
	}

	return streamIDs
}

/**
 * The streams a peer connection is already receiving, keyed by stream id. Built from the
 * receivers, since a `track` event that fired before the caller listened is gone.
 *
 * Each is a new `MediaStream` around the live receiver tracks, so it plays the same video as
 * the stream the original listener holds.
 */
export const collectReceivedStreams = (peer: RTCPeerConnection): Map<string, MediaStream> => {
	const sdp = peer.remoteDescription?.sdp
	const streams = new Map<string, MediaStream>()
	if (!sdp) return streams

	const streamIDs = collectStreamIDsByMid(sdp)

	for (const transceiver of peer.getTransceivers()) {
		const isReceiving =
			transceiver.currentDirection === 'recvonly' || transceiver.currentDirection === 'sendrecv'
		const streamID = transceiver.mid === null ? undefined : streamIDs.get(transceiver.mid)
		const { track } = transceiver.receiver
		if (!isReceiving || streamID === undefined || track.readyState !== 'live') continue

		const stream = streams.get(streamID)
		if (stream) stream.addTrack(track)
		else streams.set(streamID, new MediaStream([track]))
	}

	return streams
}
