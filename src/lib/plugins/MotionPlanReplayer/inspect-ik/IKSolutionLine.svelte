<script
	module
	lang="ts"
>
	/** Dash pattern along the line, in world meters: visible at arm scale, quiet next to a solid line. */
	const DASH_SIZE = 0.02
	const GAP_SIZE = 0.012
</script>

<script lang="ts">
	import type { IntersectionEvent } from '@threlte/extras/webgpu'

	import { T, useThrelte } from '@threlte/core/webgpu'
	import { useCursor } from '@threlte/extras/webgpu'
	import { LineGeometry } from 'three/addons/lines/LineGeometry.js'
	import { Line2 } from 'three/addons/lines/webgpu/Line2.js'
	import { Line2NodeMaterial } from 'three/webgpu'

	import { markPriorityPointerTarget } from '#lib/three/pointerHit.js'

	interface Props {
		positions: Float32Array
		color: string
		/** Screen pixels. */
		width: number
		opacity: number
		isDashed: boolean
		renderOrder: number
		onclick?: (event: IntersectionEvent<MouseEvent>) => void
		onpointerenter?: (event: IntersectionEvent<PointerEvent>) => void
		onpointerleave?: (event: IntersectionEvent<PointerEvent>) => void
	}

	const {
		positions,
		color,
		width,
		opacity,
		isDashed,
		renderOrder,
		onclick,
		onpointerenter,
		onpointerleave,
	}: Props = $props()

	const { invalidate } = useThrelte()
	const cursor = useCursor()

	const line = new Line2()
	markPriorityPointerTarget(line)
	// Plain, not $state: only the unmount teardown reads it, to release a cursor this line still holds.
	let isHovered = false

	// A line without a click handler only shows a route, so it never takes the pointer from lines behind it.
	line.raycast = (raycaster, intersects) => {
		if (onclick) Line2.prototype.raycast.call(line, raycaster, intersects)
	}

	const geometry = $derived.by(() => {
		const next = new LineGeometry()
		next.setPositions(positions)
		return next
	})

	$effect(() => {
		// Teardown disposes this instance. Reading `geometry` there would re-derive it from props already gone.
		const current = geometry
		line.geometry = current
		// Dashes are laid out along these distances, so they follow every new geometry.
		line.computeLineDistances()
		invalidate()
		return () => current.dispose()
	})

	$effect(() => () => {
		if (isHovered) cursor.onPointerLeave()
	})
</script>

<T
	is={line}
	{renderOrder}
	{onclick}
	onpointerenter={(event) => {
		isHovered = true
		cursor.onPointerEnter()
		onpointerenter?.(event)
	}}
	onpointerleave={(event) => {
		isHovered = false
		cursor.onPointerLeave()
		onpointerleave?.(event)
	}}
>
	<T
		is={Line2NodeMaterial}
		{color}
		transparent
		depthWrite={false}
		{opacity}
		worldUnits={false}
		linewidth={width}
		dashed={isDashed}
		dashSize={DASH_SIZE}
		gapSize={GAP_SIZE}
	/>
</T>
