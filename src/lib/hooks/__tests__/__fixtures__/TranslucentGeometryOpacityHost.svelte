<script lang="ts">
	import { untrack } from 'svelte'

	import { provideSettings, useSettings } from '#lib/hooks/useSettings.svelte.js'
	import { useTranslucentGeometryOpacity } from '#lib/hooks/useTranslucentGeometryOpacity.svelte.js'

	interface Props {
		onsettings: (settings: ReturnType<typeof useSettings>) => void
	}

	let { onsettings }: Props = $props()

	provideSettings(undefined)
	useTranslucentGeometryOpacity()

	const settings = useSettings()
	untrack(() => onsettings)(settings)
</script>
