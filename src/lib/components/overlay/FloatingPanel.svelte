<script lang="ts">
	import type { Snippet } from 'svelte'
	import type { ClassValue } from 'svelte/elements'

	import { mdiClose } from '@mdi/js'
	import { useThrelte } from '@threlte/core/webgpu'
	import { Icon } from '@viamrobotics/prime-ui'
	import * as floatingPanel from '@zag-js/floating-panel'
	import { normalizeProps, useMachine } from '@zag-js/svelte'
	import { untrack } from 'svelte'

	import DomPortal from './Portals/DomPortal.svelte'

	interface Props {
		title?: string
		defaultSize?: { width: number; height: number }
		/**
		Pass a stable object reference: the size is re-applied whenever it changes, discarding a manual resize.
		*/
		size?: { width: number; height: number }
		minSize?: { width: number; height: number }
		defaultPosition?: { x: number; y: number }
		exitable?: boolean
		resizable?: boolean
		persistRect?: boolean
		isOpen?: boolean
		bodyClass?: ClassValue
		children: Snippet
		headerPrefix?: Snippet
		headerSuffix?: Snippet
		onPositionChange?: (details: floatingPanel.PositionChangeDetails) => void
		onPositionChangeEnd?: (details: floatingPanel.PositionChangeDetails) => void
		onSizeChange?: (details: floatingPanel.SizeChangeDetails) => void
		onSizeChangeEnd?: (details: floatingPanel.SizeChangeDetails) => void
	}

	let {
		title = '',
		defaultSize = { width: 700, height: 500 },
		size,
		defaultPosition,
		exitable = true,
		resizable = false,
		persistRect = true,
		isOpen = $bindable(false),
		bodyClass = 'bg-white',
		headerPrefix,
		headerSuffix,
		children,
		...props
	}: Props = $props()

	const { dom } = useThrelte()

	const id = $props.id()

	// Stays undefined unless the caller opted in, which leaves the machine uncontrolled and every
	// other panel behaving exactly as before.
	let currentSize = $state(untrack(() => size))

	// Not derived state: `size` is a push from the caller and a resize drag is a push from the
	// machine, so whichever moved last wins — an assignment, not a computation.
	$effect(() => {
		if (size) currentSize = size
	})

	// zag works in viewport coordinates. Callers work in scene coordinates, so positions they persist
	// don't depend on how much host chrome sits above the scene.
	const toViewport = (scenePosition: { x: number; y: number }) => {
		const sceneRect = dom.getBoundingClientRect()
		return { x: scenePosition.x + sceneRect.x, y: scenePosition.y + sceneRect.y }
	}

	const toScene = (details: floatingPanel.PositionChangeDetails) => {
		const sceneRect = dom.getBoundingClientRect()
		return {
			position: { x: details.position.x - sceneRect.x, y: details.position.y - sceneRect.y },
		}
	}

	const initialPosition = untrack(() =>
		toViewport(
			defaultPosition ?? {
				x: dom.clientWidth / 2 - defaultSize.width / 2,
				y: dom.clientHeight / 2 - defaultSize.height / 2,
			}
		)
	)

	const floatingPanelService = useMachine(floatingPanel.machine, () => ({
		id,
		defaultSize,
		size: currentSize,
		defaultPosition: initialPosition,
		resizable,
		allowOverflow: false,
		strategy: 'absolute' as const,
		getBoundaryEl: () => dom,
		persistRect,
		open: isOpen,
		...props,
		onPositionChange: (details: floatingPanel.PositionChangeDetails) =>
			props.onPositionChange?.(toScene(details)),
		onPositionChangeEnd: (details: floatingPanel.PositionChangeDetails) =>
			props.onPositionChangeEnd?.(toScene(details)),
		onSizeChange: (details: floatingPanel.SizeChangeDetails) => {
			// Controlled panels have to adopt the drag's own result, or a resize snaps straight back.
			if (currentSize) currentSize = details.size
			props.onSizeChange?.(details)
		},
	}))

	const api = $derived(floatingPanel.connect(floatingPanelService, normalizeProps))
</script>

<DomPortal id="dom">
	<div
		{...api.getPositionerProps()}
		class="z-5"
	>
		<div
			{...api.getContentProps()}
			class="border-medium flex flex-col border dark:text-black"
		>
			<!--
				zag maximizes the panel on a double click of its header, with no prop to
				turn it off. Dropped: a double click here is usually a fast second click
				on a header control, and the panel that swallows the viewport offers
				nothing to undo it with.
			-->
			<div
				{...api.getDragTriggerProps()}
				ondblclick={null}
				class="sticky shrink-0"
			>
				<div
					{...api.getHeaderProps()}
					class="border-medium flex h-9 items-center justify-between gap-2 border-b bg-white p-2"
				>
					<div class="flex min-w-0 items-center gap-1.5">
						{@render headerPrefix?.()}
						<h3
							{...api.getTitleProps()}
							class="text-gray-7 truncate text-xs"
						>
							{title}
						</h3>
					</div>

					<div class="flex shrink-0 items-center gap-3">
						{@render headerSuffix?.()}

						{#if exitable}
							<div
								{...api.getControlProps()}
								class="flex gap-3"
							>
								<button
									aria-label="Close panel"
									onclick={() => (isOpen = false)}
								>
									<Icon icon={mdiClose} />
								</button>
							</div>
						{/if}
					</div>
				</div>
			</div>

			<!--
			Skip rendering the body subtree while collapsed. zag-js controls
			visibility via attributes (the panel chrome stays mounted), but the
			children don't need to react to upstream state when the user can't see them.
			Children mount fresh on open.
		-->
			<div
				{...api.getBodyProps()}
				class={['relative min-h-0 flex-1', bodyClass]}
			>
				{#if isOpen}
					{@render children()}
				{/if}
			</div>

			{#if resizable}
				<div
					{...api.getResizeTriggerProps({ axis: 'n' })}
					class="h-1.5 max-w-[90%]"
				></div>
				<div
					{...api.getResizeTriggerProps({ axis: 'e' })}
					class="max-h-[90%] w-1.5"
				></div>
				<div
					{...api.getResizeTriggerProps({ axis: 'w' })}
					class="max-h-[90%] w-1.5"
				></div>
				<div
					{...api.getResizeTriggerProps({ axis: 's' })}
					class="h-1.5 max-w-[90%]"
				></div>
				<div
					{...api.getResizeTriggerProps({ axis: 'ne' })}
					class="size-2.5"
				></div>
				<div
					{...api.getResizeTriggerProps({ axis: 'se' })}
					class="size-2.5"
				></div>
				<div
					{...api.getResizeTriggerProps({ axis: 'sw' })}
					class="size-2.5"
				></div>
				<div
					{...api.getResizeTriggerProps({ axis: 'nw' })}
					class="size-2.5"
				></div>
			{/if}
		</div>
	</div>
</DomPortal>
