<script lang="ts">
	import Button from '#lib/components/overlay/dashboard/Button.svelte'
	import DashboardPortal from '#lib/components/overlay/Portals/DashboardPortal.svelte'
	import { traits, useQuery } from '#lib/ecs/index.js'
	import { useHotkey } from '#lib/keybindings/index.js'

	import { provideIsolate } from './provideIsolate.svelte'

	let isIsolating = $state(false)

	provideIsolate(() => isIsolating)

	const selected = useQuery(traits.Selected)

	const canIsolate = $derived(selected.current.length > 0 || isIsolating)

	const isolate = useHotkey({
		id: 'view.isolateSelection',
		key: '/',
		description: 'Isolate selection',
		group: 'View',
		when: () => canIsolate,
		run: () => (isIsolating = !isIsolating),
	})
</script>

<DashboardPortal>
	<fieldset class="flex">
		<Button
			icon="crop-free"
			active={isIsolating}
			disabled={!canIsolate}
			description={isolate.description}
			keybinding={isolate}
			onclick={() => (isIsolating = !isIsolating)}
		/>
	</fieldset>
</DashboardPortal>
