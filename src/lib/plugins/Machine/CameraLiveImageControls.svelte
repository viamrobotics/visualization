<!--
@component

The live-image row under a camera frame's point-of-view render. Turning it on lays the
camera's live image over the render, inside the same box.
-->
<script lang="ts">
	import type { Entity } from 'koota'

	import { Slider } from '@viamrobotics/prime-controls'
	import { Switch } from '@viamrobotics/prime-ui'

	import { povOverlayPortalId } from '#lib/components/overlay/details/frame-pov.js'
	import DomPortal from '#lib/components/overlay/Portals/DomPortal.svelte'
	import { traits, useTrait } from '#lib/ecs/index.js'

	import { DEFAULT_LIVE_IMAGE_OPACITY, LIVE_IMAGE_OPACITY_STEP } from './camera-live-image'
	import CameraLiveImage from './CameraLiveImage.svelte'

	interface Props {
		/** A camera resource's frame. */
		entity: Entity
	}

	const { entity }: Props = $props()

	const name = useTrait(() => entity, traits.Name)

	let isShown = $state(false)
	let opacity = $state(DEFAULT_LIVE_IMAGE_OPACITY)

	function setOpacity(value: number) {
		if (Number.isNaN(value)) return
		opacity = Math.min(1, Math.max(0, value))
	}
</script>

{#if name.current}
	<label class="flex items-center justify-between gap-2">
		Overlay live image

		<Switch bind:checked={isShown} />
	</label>

	{#if isShown}
		<Slider
			label="Live image opacity"
			min={0}
			max={1}
			step={LIVE_IMAGE_OPACITY_STEP}
			bind:value={() => opacity, setOpacity}
		/>

		<p class="text-subtle-2">
			Where the render and the live image disagree, the camera's frame pose or intrinsics are off.
		</p>

		<DomPortal id={povOverlayPortalId(entity)}>
			<CameraLiveImage
				name={name.current}
				{opacity}
			/>
		</DomPortal>
	{/if}
{/if}
