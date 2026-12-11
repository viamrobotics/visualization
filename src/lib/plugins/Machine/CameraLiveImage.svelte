<!--
@component

A camera's live image laid over the point-of-view render, filling the same box. The box has
the camera's image shape, so where the two disagree the camera's frame pose or intrinsics
are off.
-->
<script lang="ts">
	import { formatLiveImageNote, LIVE_IMAGE_TIMEOUT_MS } from './camera-live-image'
	import { useCameraStreams } from './useCameraStreams.svelte'

	interface Props {
		/** The camera resource, which is also the name of its frame. */
		name: string

		/** From 0, the render alone, to 1, the live image alone. */
		opacity: number
	}

	const { name, opacity }: Props = $props()

	const cameraStreams = useCameraStreams()

	let isOverdue = $state(false)

	const mediaStream = $derived(cameraStreams.streamFor(name))
	const note = $derived(
		formatLiveImageNote({
			hasStream: mediaStream !== undefined,
			error: cameraStreams.errorFor(name),
			isOverdue,
		})
	)

	$effect(() => cameraStreams.request(name))

	$effect(() => {
		if (mediaStream) return

		isOverdue = false
		const timer = setTimeout(() => (isOverdue = true), LIVE_IMAGE_TIMEOUT_MS)
		return () => clearTimeout(timer)
	})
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
	{@attach (video) => {
		video.srcObject = mediaStream ?? null
	}}
></video>

{#if note}
	<p
		class="text-subtle-1 pointer-events-none absolute top-1 left-1 z-1 rounded bg-white/80 px-1 text-xs"
		role="status"
	>
		{note}
	</p>
{/if}
