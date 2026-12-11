<script lang="ts">
	import { NumberField, ToggleButtons } from '@viamrobotics/prime-controls'
	import { type Entity } from 'koota'

	import { traits, useTrait } from '#lib/ecs/index.js'

	import {
		DEFAULT_MAX_DEPTH_M,
		type PovMode,
		povModeItems,
		resolvePovAspectRatio,
	} from './frame-pov'
	import FramePovView from './FramePovView.svelte'

	interface Props {
		entity: Entity
	}

	const { entity }: Props = $props()

	const uid = $props.id()

	const cameraTrait = useTrait(() => entity, traits.Camera)

	let mode = $state<PovMode>('color')
	let maxDepthM = $state(DEFAULT_MAX_DEPTH_M)

	const aspectRatio = $derived(resolvePovAspectRatio(cameraTrait.current?.intrinsics))
</script>

<div class="flex flex-col gap-2 text-xs">
	<div
		class="relative w-full"
		style:aspect-ratio={aspectRatio}
	>
		<FramePovView
			{entity}
			{mode}
			{maxDepthM}
		/>
	</div>

	<ToggleButtons
		label="Render"
		items={povModeItems}
		bind:value={
			() => mode,
			(next) => {
				// Pressing the active button clears the group's value. The box always draws something.
				if (next === 'color' || next === 'depth') mode = next
			}
		}
	/>

	{#if mode === 'depth'}
		<div class="flex items-center justify-between gap-2">
			<label
				id="{uid}-max-depth-label"
				for="{uid}-max-depth"
			>
				Max depth (m)
			</label>

			<div class="w-20">
				<NumberField
					id="{uid}-max-depth"
					aria-labelledby="{uid}-max-depth-label"
					min={0}
					bind:value={
						() => maxDepthM,
						(next) => {
							if (next !== undefined && next > 0) maxDepthM = next
						}
					}
					onkeydown={(event) => event.stopImmediatePropagation()}
				/>
			</div>
		</div>

		<p class="text-subtle-2">
			Distance along the optical axis, white at the camera fading to black at the max depth.
		</p>
	{/if}
</div>
