<!--
@component

Prime's `Banner` look, a white bordered row with a tinted icon chip, sized for the visualizer's
dense panels: `text-xs`, a 20 px chip, and tight padding. Use prime's `Banner` where a full-size
notice fits, and this one inside overlay panels.
-->
<script lang="ts">
	import type { Snippet } from 'svelte'

	import {
		mdiAlertCircleOutline,
		mdiAlertOutline,
		mdiCheckCircleOutline,
		mdiInformationOutline,
	} from '@mdi/js'
	import { Icon } from '@viamrobotics/prime-ui'

	type CompactBannerVariant = 'info' | 'success' | 'warning' | 'danger'

	interface Props {
		variant?: CompactBannerVariant
		/**
		Defaults by variant as prime's `Banner` does: `status` for info and success, `alert` for
		warning and danger. Pass `note` for a standing caveat that should not announce, or `null`.
		*/
		role?: 'status' | 'alert' | 'note' | null
		/**
		A bold first line, such as "Move would collide (2)".
		*/
		title?: string
		/**
		Laid out as a block below the title, so a list or a text-and-button row both fit.
		*/
		children?: Snippet
	}

	const { variant = 'info', role, title, children }: Props = $props()

	const TITLE_CLASSES: Record<CompactBannerVariant, string> = {
		info: 'text-info-dark',
		success: 'text-success-dark',
		warning: 'text-warning-dark',
		danger: 'text-danger-dark',
	}

	const GLYPHS: Record<CompactBannerVariant, string> = {
		info: mdiInformationOutline,
		success: mdiCheckCircleOutline,
		warning: mdiAlertOutline,
		danger: mdiAlertCircleOutline,
	}

	const CHIP_CLASSES: Record<CompactBannerVariant, string> = {
		info: 'bg-info-light text-info-dark',
		success: 'bg-success-light text-success-dark',
		warning: 'bg-warning-light text-warning-dark',
		danger: 'bg-danger-light text-danger-dark',
	}

	const DEFAULT_ROLES: Record<CompactBannerVariant, 'status' | 'alert'> = {
		info: 'status',
		success: 'status',
		warning: 'alert',
		danger: 'alert',
	}
</script>

<div
	role={role === undefined ? DEFAULT_ROLES[variant] : role}
	class="border-light text-default flex items-start gap-2 border bg-white p-1 text-xs"
>
	<span
		aria-hidden="true"
		class={['flex size-5 shrink-0 items-center justify-center', CHIP_CLASSES[variant]]}
	>
		<Icon icon={GLYPHS[variant]} />
	</span>
	<!-- `py-0.5` puts the first 16 px text line on the 20 px chip's center line. -->
	<div class="flex min-w-0 flex-1 flex-col gap-1 py-0.5">
		{#if title}
			<strong class={['font-semibold', TITLE_CLASSES[variant]]}>{title}</strong>
		{/if}
		{@render children?.()}
	</div>
</div>
