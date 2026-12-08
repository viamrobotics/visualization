<!--
@component

A geometry's type and size. Works for one geometry or a selection that shares a type: a dimension
that differs across the selection shows as a dash, and an edit reports only the field it changed.
-->
<script lang="ts">
	import { Tabs } from '@viamrobotics/prime-controls'
	import { Tooltip } from '@viamrobotics/prime-ui'

	import type { EditableFrameGeometry } from '#lib/defaultFrameGeometry.js'

	import { CYLINDER_UNAVAILABLE_MESSAGE } from '#lib/cylinderServerSupport.js'

	import type { GeometryDimension } from './sharedGeometryDimensions'

	import SharedNumberFields from './SharedNumberFields.svelte'
	import { MIXED, type Shared } from './sharedValue'

	type GeometryType = EditableFrameGeometry['type']

	interface Props {
		type: GeometryType
		/**
		The type's dimensions. A missing one shows as mixed.
		*/
		dimensions: Partial<Record<GeometryDimension, Shared<number>>>
		/**
		Whether `None` is offered. An obstacle geometry always has a shape, a frame may have none.
		*/
		includeNone: boolean
		/**
		Whether the part's viam-server can run a cylinder. When false the Cylinder tab stays visible
		but disabled, with a tooltip saying why, unless the selection is already a cylinder.
		*/
		canCreateCylinder: boolean
		/**
		Called when the user picks another type. The caller swaps in that type's defaults.
		*/
		ontypechange: (type: GeometryType) => void
		/**
		Called with the one dimension the user changed.
		*/
		ondimensionchange: (patch: Partial<Record<GeometryDimension, number>>) => void
	}

	const {
		type,
		dimensions,
		includeNone,
		canCreateCylinder,
		ontypechange,
		ondimensionchange,
	}: Props = $props()

	const TYPE_LABELS: Record<GeometryType, string> = {
		none: 'None',
		box: 'Box',
		sphere: 'Sphere',
		capsule: 'Capsule',
		cylinder: 'Cylinder',
	}

	const types = $derived<GeometryType[]>([
		...(includeNone ? (['none'] as const) : []),
		'box',
		'sphere',
		'capsule',
		'cylinder',
	])

	const isCylinderDisabled = $derived(!canCreateCylinder && type !== 'cylinder')

	// The picked tab shows at once, before the caller's write comes back as `type`.
	let selectedType = $derived(type)

	const BOX_FIELDS = [
		{ key: 'x', label: 'X' },
		{ key: 'y', label: 'Y' },
		{ key: 'z', label: 'Z' },
	] as const
	const SPHERE_FIELDS = [{ key: 'r', label: 'R' }] as const
	const RADIUS_LENGTH_FIELDS = [
		{ key: 'r', label: 'R' },
		{ key: 'l', label: 'L' },
	] as const

	const shown = (key: GeometryDimension): Shared<number> => dimensions[key] ?? MIXED

	// Typing isn't clamped to `min`, and a size of 0 or less is not a shape, so it is never reported.
	const changeDimension = (patch: Partial<Record<GeometryDimension, number>>) => {
		if (Object.values(patch).every((size) => size !== undefined && size > 0)) {
			ondimensionchange(patch)
		}
	}
</script>

<div>
	<strong class="font-semibold">geometry</strong>
	<span class="text-subtle-2">(mm)</span>

	<Tabs
		bind:value={
			() => selectedType,
			(next) => {
				selectedType = next as GeometryType
				ontypechange(selectedType)
			}
		}
	>
		<Tabs.List aria-label="geometry type">
			{#each types as option (option)}
				{#if option === 'cylinder' && isCylinderDisabled}
					<Tooltip>
						<Tooltip.Trigger>
							<Tabs.Trigger
								value={option}
								disabled
							>
								{TYPE_LABELS[option]}
							</Tabs.Trigger>
						</Tooltip.Trigger>
						<Tooltip.Content side="top">{CYLINDER_UNAVAILABLE_MESSAGE}</Tooltip.Content>
					</Tooltip>
				{:else}
					<Tabs.Trigger value={option}>{TYPE_LABELS[option]}</Tabs.Trigger>
				{/if}
			{/each}
		</Tabs.List>

		{#if type === 'box'}
			<Tabs.Content value="box">
				<SharedNumberFields
					aria-label="box dimensions (mm)"
					fields={BOX_FIELDS}
					values={{ x: shown('x'), y: shown('y'), z: shown('z') }}
					min={0}
					onchange={(patch) => changeDimension(patch)}
				/>
			</Tabs.Content>
		{:else if type === 'sphere'}
			<Tabs.Content value="sphere">
				<SharedNumberFields
					aria-label="sphere dimensions (mm)"
					fields={SPHERE_FIELDS}
					values={{ r: shown('r') }}
					min={0}
					onchange={(patch) => changeDimension(patch)}
				/>
			</Tabs.Content>
		{:else if type === 'capsule'}
			<Tabs.Content value="capsule">
				<SharedNumberFields
					aria-label="capsule dimensions (mm)"
					fields={RADIUS_LENGTH_FIELDS}
					values={{ r: shown('r'), l: shown('l') }}
					min={0}
					onchange={(patch) => changeDimension(patch)}
				/>
			</Tabs.Content>
		{:else if type === 'cylinder'}
			<Tabs.Content value="cylinder">
				<SharedNumberFields
					aria-label="cylinder dimensions (mm)"
					fields={RADIUS_LENGTH_FIELDS}
					values={{ r: shown('r'), l: shown('l') }}
					min={0}
					onchange={(patch) => changeDimension(patch)}
				/>
			</Tabs.Content>
		{/if}
	</Tabs>
</div>
