<!--
@component

A camera's live image laid over the point-of-view render, filling the same box, which has the
camera's image shape. Shows progress until the first frame is drawn.
-->
<script lang="ts">
	import { Progress } from '@viamrobotics/prime-ui'
	import { createStreamClient } from '@viamrobotics/svelte-sdk'

	import { usePartID } from '#lib/hooks/usePartID.svelte.js'

	import { LIVE_IMAGE_TIMEOUT_MS, resolveLiveImageStatus } from './camera-live-image'

	interface Props {
		/** The camera resource, which is also the name of its frame. */
		name: string

		/** From 0, the render alone, to 1, the live image alone. */
		opacity: number
	}

	const { name, opacity }: Props = $props()

	const partID = usePartID()
	// Shared with every other view of this camera, and released when this unmounts.
	const stream = createStreamClient(
		() => partID.current,
		() => name
	)

	let hasFrame = $state(false)
	let isOverdue = $state(false)

	const status = $derived(
		resolveLiveImageStatus({
			hasStream: stream.mediaStream !== null,
			hasFrame,
			error: stream.error,
			isOverdue,
		})
	)

	$effect(() => {
		if (hasFrame) return

		isOverdue = false
		const timer = setTimeout(() => (isOverdue = true), LIVE_IMAGE_TIMEOUT_MS)
		return () => clearTimeout(timer)
	})

	function showStream(video: HTMLVideoElement) {
		const { mediaStream } = stream
		video.srcObject = mediaStream
		hasFrame = false
		if (!mediaStream) return

		const callbackID = video.requestVideoFrameCallback(() => (hasFrame = true))
		return () => video.cancelVideoFrameCallback(callbackID)
	}
</script>

<!-- Fills the box exactly, since the box already has the sensor's aspect ratio. -->
<video
	aria-label="Live image from {name}"
	class="pointer-events-none absolute inset-0 h-full w-full object-fill"
	style:opacity
	muted
	autoplay
	playsinline
	disablepictureinpicture
	{@attach showStream}
></video>

{#if status.phase !== 'playing'}
	<p
		class="text-subtle-1 pointer-events-none absolute top-1 left-1 z-1 rounded bg-white/80 px-1 text-xs"
		role="status"
	>
		{status.note}
	</p>
{/if}

{#if status.phase === 'waiting'}
	<div class="pointer-events-none absolute inset-x-0 bottom-0 z-1">
		<Progress label="Loading live image" />
	</div>
{/if}
