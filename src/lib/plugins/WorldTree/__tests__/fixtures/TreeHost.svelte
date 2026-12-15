<!--
@component

`<Tree>` with the world, environment, and persisted-state contexts it needs. Hands the world to
the spec through `onworld`, so the spec can spawn the entities its tree nodes name.
-->
<script lang="ts">
	import type { World } from 'koota'

	import { untrack } from 'svelte'

	import { provideWorld, useWorld } from '#lib/ecs/index.js'
	import { provideEnvironment } from '#lib/hooks/useEnvironment.svelte.js'
	import { providePersistedStates } from '#lib/hooks/usePersistedStates.svelte.js'

	import type { TreeNode } from '../../buildTree'

	import Tree from '../../Tree.svelte'

	interface Props {
		rootNode: TreeNode
		onworld: (world: World) => void
	}

	let { rootNode, onworld }: Props = $props()

	provideWorld()
	provideEnvironment(undefined)
	providePersistedStates(undefined)
	const world = useWorld()
	untrack(() => onworld(world))
</script>

<Tree
	{rootNode}
	parents={new Map()}
/>
