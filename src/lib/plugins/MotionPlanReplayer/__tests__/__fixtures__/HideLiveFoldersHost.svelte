<script lang="ts">
	import type { World } from 'koota'

	import { untrack } from 'svelte'

	import { provideWorld, useWorld } from '#lib/ecs/index.js'

	import { useHideLiveFolders } from '../../useHideLiveFolders.svelte'

	interface Props {
		isShowing: boolean
		/**
		Handed the world the hook hides folders in, once, during init.
		*/
		onReady: (world: World) => void
	}

	const { isShowing, onReady }: Props = $props()

	provideWorld()
	untrack(() => onReady(useWorld()))
	useHideLiveFolders(() => isShowing)
</script>
