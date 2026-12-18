<script lang="ts">
	import type { World } from 'koota'

	import { untrack } from 'svelte'

	import { provideWorld, useWorld } from '#lib/ecs/index.js'

	import { useHideLiveFolders } from '../../useHideLiveFolders.svelte'

	interface Props {
		/** The shown plan, as the replayer tracks it. A plan shows whenever this is not `null`. */
		activePlanIndex: number | null
		/** Handed the world the hook hides folders in, once, during init. */
		onReady: (world: World) => void
	}

	const { activePlanIndex, onReady }: Props = $props()

	provideWorld()
	untrack(() => onReady(useWorld()))
	useHideLiveFolders(() => activePlanIndex !== null)
</script>
