<script lang="ts">
	import { NumberField, ToggleButtons } from '@viamrobotics/prime-controls'
	import { type Entity } from 'koota'

	import { traits, useTrait } from '#lib/ecs/index.js'

	import DomPortalTarget from '../Portals/DomPortalTarget.svelte'
	import DetailsSections from './DetailsSections.svelte'
	import {
		DEFAULT_MAX_DEPTH_M,
		formatPovNote,
		type PovMode,
		povModeItems,
		povOverlayPortalId,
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
	const entities = $derived([entity])
</script>

<div class="flex flex-col text-xs">
	<div
		class="relative w-full"
		style:aspect-ratio={aspectRatio}
	>
		<FramePovView
			{entity}
			{mode}
			{maxDepthM}
		/>

		<DomPortalTarget id={povOverlayPortalId(entity)} />
	</div>

	<!-- The tab is transparent so the canvas shows through the box. The controls get the panel's own surface back. -->
	<div class="bg-extralight flex flex-col gap-2 p-2">
		<p class="text-subtle-2">{formatPovNote(cameraTrait.current?.intrinsics)}</p>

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

		<DetailsSections
			{entities}
			tab="pov"
		/>
	</div>
</div>
