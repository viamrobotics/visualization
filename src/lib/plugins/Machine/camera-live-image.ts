/** Half and half, so the render and the live image are both readable at first. */
export const DEFAULT_LIVE_IMAGE_OPACITY = 0.5

export const LIVE_IMAGE_OPACITY_STEP = 0.05

/** How long to wait for video before saying none arrived, matching the SDK's own stream timeout. */
export const LIVE_IMAGE_TIMEOUT_MS = 5000

/** Where the live image stands: drawing frames, still on its way, or not coming. */
export type LiveImageStatus =
	{ phase: 'playing' } | { phase: 'waiting'; note: string } | { phase: 'failed'; note: string }

interface LiveImageState {
	hasStream: boolean
	hasFrame: boolean
	error: Error | undefined
	isOverdue: boolean
}

/**
 * The live image's status. A stream exists before its first frame decodes, so only a drawn
 * frame counts as playing.
 */
export const resolveLiveImageStatus = ({
	hasStream,
	hasFrame,
	error,
	isOverdue,
}: LiveImageState): LiveImageStatus => {
	if (hasFrame) return { phase: 'playing' }
	if (error)
		return { phase: 'failed', note: `Couldn't open this camera's live image: ${error.message}` }
	if (isOverdue) return { phase: 'failed', note: 'No video has arrived from this camera.' }
	if (hasStream) return { phase: 'waiting', note: 'Waiting for the first frame…' }
	return { phase: 'waiting', note: 'Connecting to the live image…' }
}
