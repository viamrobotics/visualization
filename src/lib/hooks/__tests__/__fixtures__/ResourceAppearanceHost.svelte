<script lang="ts">
	import type { Struct } from '@viamrobotics/sdk'
	import type { World } from 'koota'

	import { untrack } from 'svelte'

	import type { FragmentInfo } from '#lib/hooks/useFragmentInfo.svelte.js'
	import type { ResourceAppearanceContext } from '#lib/hooks/useResourceAppearance.svelte.js'

	import { provideWorld, useWorld } from '#lib/ecs/index.js'
	import { provideEnvironment } from '#lib/hooks/useEnvironment.svelte.js'
	import { provideFragmentInfo } from '#lib/hooks/useFragmentInfo.svelte.js'
	import { providePartConfig } from '#lib/hooks/usePartConfig.svelte.js'
	import { provideResourceAppearance } from '#lib/hooks/useResourceAppearance.svelte.js'

	interface Props {
		/** The host's fragment map, as `Machine` takes it. */
		componentNameToFragmentInfo?: Record<string, FragmentInfo>
		/** The embedded part config the host stages. */
		partConfig: Struct
		/** Handed the world and the appearance context, once, during init. */
		onready: (context: { world: World; resourceAppearance: ResourceAppearanceContext }) => void
	}

	const props: Props = $props()

	provideWorld()
	provideEnvironment(undefined)
	provideFragmentInfo(
		() => 'part-id',
		() => props.componentNameToFragmentInfo,
		() => props.partConfig
	)
	providePartConfig(
		() => 'part-id',
		() => ({ current: props.partConfig, isDirty: false, setLocalPartConfig: () => {} })
	)
	const resourceAppearance = provideResourceAppearance(() => 'part-id')

	untrack(() => props.onready({ world: useWorld(), resourceAppearance }))
</script>
