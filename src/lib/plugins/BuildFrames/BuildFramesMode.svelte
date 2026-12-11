<script lang="ts">
	import FramelessComponentDetails from '#lib/components/overlay/details/FramelessComponentDetails.svelte'
	import ModeTogglePortal from '#lib/components/overlay/Portals/ModeTogglePortal.svelte'
	import ModeButton from '#lib/components/overlay/workspace/ModeButton.svelte'
	import { traits, useWorld } from '#lib/ecs/index.js'
	import { resetStagedEdits } from '#lib/editing/resetStagedEdits.js'
	import { useEnvironment, useEnvironmentMode } from '#lib/hooks/useEnvironment.svelte.js'
	import { usePartConfig } from '#lib/hooks/usePartConfig.svelte.js'
	import { useSelectionOrder } from '#lib/hooks/useSelectionOrder.svelte.js'

	import BuildActionsBar from './BuildActionsBar.svelte'
	import BuildDetails from './BuildDetails.svelte'
	import BuildTransformControls from './BuildTransformControls.svelte'
	import { provideObstaclePreviewToggle } from './obstaclePreviewToggle.svelte'
	import TransformDashboard from './TransformDashboard.svelte'
	import { useObstacleLivePreview } from './useObstacleLivePreview.svelte'

	const environment = useEnvironment()
	const world = useWorld()
	const partConfig = usePartConfig()
	const selection = useSelectionOrder()
	// `FramelessComponent` is set at spawn and never changes, so a plain filter stays current.
	const selectedFrames = $derived(
		selection.current.filter((entity) => !entity.has(traits.FramelessComponent))
	)
	const selectedFrameless = $derived(
		selection.current.filter((entity) => entity.has(traits.FramelessComponent))
	)

	// Registering also resolves a persisted `build` for hosts that don't mount
	// this plugin, instead of pausing live queries with no UI out.
	// Leaving with staged edits would silently hide them, so the switch asks first.
	useEnvironmentMode('build', {
		confirmLeave: () =>
			partConfig.isDirty
				? {
						description: 'Switching modes will discard your unsaved frame edits.',
						discard: () => {
							partConfig.discardChanges()
							resetStagedEdits(world)
						},
					}
				: undefined,
		ownsDetails: true,
	})

	provideObstaclePreviewToggle(useObstacleLivePreview())
</script>

<ModeTogglePortal>
	<ModeButton
		class="-ml-px rounded-none"
		mode="build"
		description="Build the scene"
	/>
</ModeTogglePortal>

<!-- Each of these gates itself on build mode being active. -->
<TransformDashboard />
<BuildActionsBar />
<BuildTransformControls />

<!-- One panel for the whole selection. Frameless components get theirs only when nothing else is selected. -->
{#if environment.current.mode === 'build'}
	{#if selectedFrames.length > 0}
		<BuildDetails
			entities={selectedFrames}
			framelessCount={selectedFrameless.length}
		/>
	{:else if selectedFrameless.length > 0}
		<FramelessComponentDetails entities={selectedFrameless} />
	{/if}
{/if}
