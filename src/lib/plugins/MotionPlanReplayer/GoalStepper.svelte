<script lang="ts">
	import { mdiChevronLeft, mdiChevronRight } from '@mdi/js'
	import { Icon } from '@viamrobotics/prime-ui'

	import {
		SCRUBBER_BUTTON_CLASS,
		SCRUBBER_BUTTON_DISABLED_CLASS,
		SCRUBBER_BUTTON_ENABLED_CLASS,
	} from '#lib/components/motion/scrubber-button-classes.js'

	interface Props {
		/** The goal shown, such as `Goal 2/3`. */
		label: string
		isPreviousDisabled: boolean
		isNextDisabled: boolean
		/** Shown on the next arrow while it is disabled, to say why. */
		nextDisabledReason: string
		onprevious: () => void
		onnext: () => void
	}

	const {
		label,
		isPreviousDisabled,
		isNextDisabled,
		nextDisabledReason,
		onprevious,
		onnext,
	}: Props = $props()
</script>

<div
	class="flex shrink-0 items-center gap-1"
	role="group"
	aria-label="Goals"
>
	<!-- `aria-disabled` rather than `disabled`, as in the scrubber, so a keyboard user keeps focus here. -->
	<button
		type="button"
		aria-label="Previous goal"
		title="Previous goal"
		class={[
			SCRUBBER_BUTTON_CLASS,
			isPreviousDisabled ? SCRUBBER_BUTTON_DISABLED_CLASS : SCRUBBER_BUTTON_ENABLED_CLASS,
		]}
		aria-disabled={isPreviousDisabled}
		onclick={() => !isPreviousDisabled && onprevious()}
	>
		<Icon
			icon={mdiChevronLeft}
			size="xs"
		/>
	</button>

	<span
		class="text-heading font-roboto-mono whitespace-nowrap tabular-nums"
		aria-live="polite"
	>
		{label}
	</span>

	<button
		type="button"
		aria-label="Next goal"
		title={isNextDisabled ? nextDisabledReason : 'Next goal'}
		class={[
			SCRUBBER_BUTTON_CLASS,
			isNextDisabled ? SCRUBBER_BUTTON_DISABLED_CLASS : SCRUBBER_BUTTON_ENABLED_CLASS,
		]}
		aria-disabled={isNextDisabled}
		onclick={() => !isNextDisabled && onnext()}
	>
		<Icon
			icon={mdiChevronRight}
			size="xs"
		/>
	</button>
</div>
