<script
	module
	lang="ts"
>
	/** Screen pixels added to every screen-space line's width when hovering or clicking it, so thin lines are easy to hit. */
	const LINE_HIT_MARGIN = 12
</script>

<script lang="ts">
	import type { Snippet } from 'svelte'

	import { T, useThrelte } from '@threlte/core/webgpu'
	import { Grid, interactivity, PortalTarget } from '@threlte/extras/webgpu'
	import { NodeMaterial } from 'three/webgpu'

	import Camera from '#lib/components/Camera.svelte'
	import Entities from '#lib/components/Entities/Entities.svelte'
	import AmbientOcclusion from '#lib/components/postprocessing/AmbientOcclusion.svelte'
	import Postprocessing from '#lib/components/postprocessing/Postprocessing.svelte'
	import RealisticLighting from '#lib/components/RealisticLighting.svelte'
	import SceneEnvironment from '#lib/components/SceneEnvironment.svelte'
	import Selected from '#lib/components/Selected.svelte'
	import { traits, useQuery } from '#lib/ecs/index.js'
	import { bvh } from '#lib/hooks/plugins/bvh.svelte.js'
	import { useEnvironment } from '#lib/hooks/useEnvironment.svelte.js'
	import { providePointBudget } from '#lib/hooks/usePointBudget.svelte.js'
	import { useSettings } from '#lib/hooks/useSettings.svelte.js'
	import { useHotkey } from '#lib/keybindings/index.js'
	import { findPointerHit } from '#lib/three/pointerHit.js'

	import BatchedArrows from './BatchedArrows.svelte'
	import CameraControls from './CameraControls.svelte'
	import KeyboardBindings from './KeyboardBindings.svelte'
	import PointerMissBox from './PointerMissBox.svelte'

	interface Props {
		children?: Snippet
	}

	let { children }: Props = $props()

	const threlte = useThrelte()
	const settings = useSettings()
	const environment = useEnvironment()

	// @ts-expect-error This is for debugging
	globalThis.__threlte__ = threlte

	const { raycaster, enabled } = interactivity({
		filter: (intersections) => {
			// Replay's path lines are the thing being inspected, so they win clicks over the arm and obstacles.
			const hit = findPointerHit(intersections, environment.current.mode === 'replay')
			return hit ? [hit] : []
		},
	})

	$effect(() => {
		enabled.set(settings.current.interactionMode === 'navigate')
	})

	raycaster.params.Line2 = { threshold: LINE_HIT_MARGIN }
	bvh(raycaster, () => ({ helper: false }))

	providePointBudget(() => settings.current.pointBudget)

	const selected = useQuery(traits.Selected)
	const hidden = useQuery(traits.Invisible)

	useHotkey({
		id: 'view.toggleSelectionVisibility',
		key: 'h',
		description: 'Hide or show the selection',
		group: 'View',
		when: () => selected.current.length > 0,
		run: () => {
			for (const entity of selected.current) {
				if (entity?.has(traits.Invisible)) {
					entity.remove(traits.Invisible)
				} else {
					entity?.add(traits.Invisible)
				}
			}
		},
	})

	useHotkey({
		id: 'view.showAllHidden',
		key: 'h',
		shift: true,
		description: 'Show every hidden object',
		group: 'View',
		when: () => hidden.current.length > 0,
		run: () => {
			for (const entity of hidden.current) {
				entity?.remove(traits.Invisible)
			}
		},
	})

	useHotkey({
		id: 'selection.escape',
		key: 'escape',
		description: 'Leave the current tool, or clear the selection',
		group: 'Selection',
		when: () => settings.current.interactionMode !== 'navigate' || selected.current.length > 0,
		run: () => {
			if (settings.current.interactionMode !== 'navigate') {
				settings.current.interactionMode = 'navigate'
				return
			}

			for (const entity of selected.current) {
				entity?.remove(traits.Selected)
			}
		},
	})

	const isRealistic = $derived(settings.current.renderMode === 'realistic')
</script>

<KeyboardBindings />
<SceneEnvironment />

<PointerMissBox />

{#if !environment.current.isImmersive && settings.current.grid}
	<Grid
		oncreate={(ref) => {
			const material = ref.material as NodeMaterial
			material.depthWrite = false
		}}
		raycast={() => null}
		bvh={{ enabled: false }}
		plane="xy"
		sectionColor="#333"
		infiniteGrid
		cellSize={Number(settings.current.gridCellSize)}
		sectionSize={Number(settings.current.gridSectionSize)}
		fadeOrigin={[0, 0, 0]}
		fadeDistance={Number(settings.current.gridFadeDistance)}
	/>
{/if}

{#if !environment.current.isImmersive}
	<Camera position={[3, 3, 3]} />
	<CameraControls />
{/if}

<Selected />

<PortalTarget />

<Entities />
<BatchedArrows />

{@render children?.()}

{#if isRealistic}
	<RealisticLighting />

	{#if settings.current.ambientOcclusion}
		<Postprocessing>
			<AmbientOcclusion />
		</Postprocessing>
	{/if}
{:else}
	<T.DirectionalLight position={[3, 3, 3]} />
	<T.AmbientLight />
{/if}
