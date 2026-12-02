<script lang="ts">
	/**
	 * `useIkGhost` reads the koota world off Svelte context, which only a `setContext` during init
	 * can supply. Mirrors `PreviewMoveHost`.
	 */

	import type { World } from 'koota'

	import { untrack } from 'svelte'

	import type { FramesContext } from '#lib/hooks/useFrames.svelte.js'

	import { provideWorld, useWorld } from '#lib/ecs/index.js'

	import type { IkGhostHandle } from '../../useIkGhost.svelte'

	import { useGhostModels } from '../../useGhostModels.svelte'
	import { useIkGhost } from '../../useIkGhost.svelte'

	interface Props {
		frames: FramesContext
		frameName: () => string
		currentPositions: (arm: string) => readonly number[] | undefined
		/** Handed the live hook and the world it draws into, once, during init. */
		onReady: (ikGhost: IkGhostHandle, world: World) => void
	}

	const { frames, frameName, currentPositions, onReady }: Props = $props()

	provideWorld()
	useGhostModels()
	// `untrack`: the hook and the world are both stable, so reading `onReady` once at init is the
	// intent rather than the stale capture the compiler otherwise warns about.
	untrack(() => onReady(useIkGhost({ frames, frameName, currentPositions }), useWorld()))
</script>
