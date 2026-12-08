<script lang="ts">
	import type { Snippet } from 'svelte'

	import { NumberField } from '@viamrobotics/prime-controls'
	import { Switch } from '@viamrobotics/prime-ui'

	import { useSettings } from '#lib/hooks/useSettings.svelte.js'

	import Button from './Button.svelte'
	import DropdownPane from './DropdownPane.svelte'

	interface Props {
		/**
		Settings past move and rotate increments that only some gizmos apply, such as scale.
		*/
		children?: Snippet
	}

	const { children }: Props = $props()

	const settings = useSettings()
</script>

<fieldset class="flex">
	<Button
		icon={settings.current.snapping ? 'magnet' : 'magnet-off'}
		class="rounded-r-none"
		active={settings.current.snapping}
		description="Snapping"
		onclick={() => {
			settings.current.snapping = !settings.current.snapping
		}}
	/>
	<DropdownPane
		title="Snapping"
		active={settings.current.snapping}
		description="Snapping settings"
	>
		<label class="flex items-center justify-between gap-2">
			Increment <Switch bind:checked={settings.current.snapIncrement} />
		</label>
		<NumberField
			label="Move (m)"
			disabled={!settings.current.snapIncrement}
			min={0}
			step={0.01}
			bind:value={settings.current.snapTranslate}
		/>
		<NumberField
			label="Rotate (°)"
			disabled={!settings.current.snapIncrement}
			min={0}
			step={0.5}
			bind:value={settings.current.snapRotate}
		/>
		{@render children?.()}
	</DropdownPane>
</fieldset>
