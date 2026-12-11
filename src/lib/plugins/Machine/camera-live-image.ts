/** Half and half, so the render and the live image are both readable at first. */
export const DEFAULT_LIVE_IMAGE_OPACITY = 0.5

export const LIVE_IMAGE_OPACITY_STEP = 0.05

/** How long to wait for video before saying none arrived, matching the SDK's own stream timeout. */
export const LIVE_IMAGE_TIMEOUT_MS = 5000

interface LiveImageState {
	hasStream: boolean
	error: Error | undefined
	isOverdue: boolean
}

/** What the live-image overlay says over the box, or `undefined` once video is showing. */
export const formatLiveImageNote = ({
	hasStream,
	error,
	isOverdue,
}: LiveImageState): string | undefined => {
	if (hasStream) return undefined
	if (error) return `Couldn't open this camera's live image: ${error.message}`
	if (isOverdue) return 'No video has arrived from this camera.'
	return 'Connecting to the live image…'
}
