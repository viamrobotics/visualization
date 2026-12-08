<script lang="ts">
	import type { Snippet } from 'svelte'

	import { untrack } from 'svelte'

	import ModeTogglePortal from '#lib/components/overlay/Portals/ModeTogglePortal.svelte'
	import ModeButton from '#lib/components/overlay/workspace/ModeButton.svelte'
	import { useFolder } from '#lib/ecs/index.js'
	import { useEnvironment, useEnvironmentMode } from '#lib/hooks/useEnvironment.svelte.js'

	import { type ResolveIKSolutions } from './inspect-ik/inspect-ik-client'
	import { provideIKInspection } from './inspect-ik/useIKInspection.svelte'
	import { MOTION_PLAN_FOLDER } from './motion-plan-folder'
	import MotionPlanReplayerUI from './MotionPlanReplayerUI.svelte'
	import { type ResolvePlanSnapshots } from './plan-dropper'
	import { useHideLiveFolders } from './useHideLiveFolders.svelte'
	import { type PlanEntry, provideMotionPlanReplayer } from './useMotionPlanReplayer.svelte'

	interface Props {
		/** Seed the list on mount (e.g. app DB fetch). */
		plans?: PlanEntry[]
		children?: Snippet
		/** Host hook to resolve uploaded plans server-side. Unset keeps client parsing. */
		resolvePlanSnapshots?: ResolvePlanSnapshots
		/**
		 * Host hook to run server-side IK. Required: there is no client-side IK, and a fallback here
		 * would mean a host that forgot to wire it silently showed fixture data as real results.
		 */
		resolveIKSolutions: ResolveIKSolutions
		/**
		 * The connected part. With a `ViamAppProvider` above, it enables importing the plans this
		 * part captured to Viam data. Unset leaves upload as the only source.
		 */
		partID?: string
	}

	const { plans, children, resolvePlanSnapshots, resolveIKSolutions, partID }: Props = $props()

	// Provided here rather than in the UI so loaded plans survive switching out of replay mode.
	const replayer = provideMotionPlanReplayer(untrack(() => plans))
	provideIKInspection(untrack(() => resolveIKSolutions))

	const environment = useEnvironment()

	useEnvironmentMode('replay')

	useFolder(MOTION_PLAN_FOLDER)

	useHideLiveFolders(
		() => environment.current.mode === 'replay' && replayer.activePlanIndex !== null
	)
</script>

<ModeTogglePortal>
	<ModeButton
		class="-ml-px rounded-l-none"
		mode="replay"
		description="Replay and inspect motion plans"
	/>
</ModeTogglePortal>

{#if environment.current.mode === 'replay'}
	<MotionPlanReplayerUI
		{children}
		{resolvePlanSnapshots}
		{partID}
	/>
{/if}
