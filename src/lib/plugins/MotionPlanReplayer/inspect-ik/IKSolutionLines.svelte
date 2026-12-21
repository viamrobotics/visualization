<script
	module
	lang="ts"
>
	import type { IntersectionEvent } from '@threlte/extras/webgpu'

	/** Screen pixels. */
	const LINE_WIDTH = { idle: 2, hovered: 4, selected: 5, whatRan: 4, whatRanFocused: 6 } as const
	const LINE_OPACITY = 0.9
	/** Every line but the hovered one, while nothing is selected: `gray-6`, faded behind it. */
	const DIMMED_LINE = { hex: '#9c9ca4', opacity: 0.3 } as const
	/** World meters. */
	const FAILURE_MARKER_RADIUS = 0.016
	/** Smaller than the failure dot, so the two stay apart on the collision frame. */
	const SCRUBBER_DOT_RADIUS = 0.011

	/** Lines draw over the arm ghosts, and the focused line over the rest. */
	const RENDER_ORDER = { line: 10, focused: 11 } as const

	function noRaycast(): null {
		return null
	}

	function stopClick(event: IntersectionEvent<MouseEvent>): void {
		event.stopPropagation()
	}
</script>

<script lang="ts">
	import { T } from '@threlte/core/webgpu'

	import type { SolutionLine } from './solution-lines'

	import IKSolutionLine from './IKSolutionLine.svelte'
	import { OUTCOME_STYLE, WHAT_RAN_HEX } from './outcome-style'
	import { useIKInspection } from './useIKInspection.svelte'

	const ik = useIKInspection()

	const selectedId = $derived(ik.selectedCandidate?.id ?? null)
	/** The ran solution when its line is the plan's route, drawn once as the solid line. */
	const mergedId = $derived(ik.isRouteDirect ? ik.ranCandidateId : null)
	const isMergedFocused = $derived(
		mergedId !== null && (mergedId === selectedId || mergedId === ik.hoveredId)
	)
	const listedIds = $derived(new Set(ik.listedCandidates.map((candidate) => candidate.id)))
	/** Every listed solution in an open group until one is selected, then that one alone. */
	const visibleLines = $derived(
		ik.solutionLines.filter((line) => {
			if (line.id === mergedId) return false
			if (selectedId !== null) return line.id === selectedId
			if (!listedIds.has(line.id)) return false
			return ik.groupMode === 'seed' || !ik.collapsedOutcomes.has(line.outcome)
		})
	)
	/** The hovered solution all other lines fade behind, while nothing is selected. */
	const focusedId = $derived(selectedId === null ? ik.hoveredId : null)
	/** The plan's route belongs to no other solution, so it shows only beside all of them or as the ran one. */
	const isWhatRanVisible = $derived(selectedId === null || selectedId === mergedId)

	function computeWidth(line: SolutionLine): number {
		if (line.id === selectedId) return LINE_WIDTH.selected
		if (line.id === ik.hoveredId) return LINE_WIDTH.hovered
		return LINE_WIDTH.idle
	}

	/** Whether the line for `id` fades behind a hovered one. The plan's route has no id of its own. */
	function isDimmed(id: string | null): boolean {
		return focusedId !== null && id !== focusedId
	}

	function readFailurePoint(line: SolutionLine): [number, number, number] | undefined {
		if (line.failureIndex === null) return undefined
		const offset = line.failureIndex * 3
		return [line.positions[offset]!, line.positions[offset + 1]!, line.positions[offset + 2]!]
	}
</script>

{#each visibleLines as line (line.id)}
	{@const isFocused = line.id === selectedId || line.id === ik.hoveredId}
	{@const failurePoint = line.id === selectedId ? readFailurePoint(line) : undefined}
	<IKSolutionLine
		positions={line.positions}
		color={isDimmed(line.id) ? DIMMED_LINE.hex : OUTCOME_STYLE[line.outcome].hex}
		width={computeWidth(line)}
		opacity={isDimmed(line.id) ? DIMMED_LINE.opacity : LINE_OPACITY}
		isDashed
		renderOrder={isFocused ? RENDER_ORDER.focused : RENDER_ORDER.line}
		onclick={(event) => {
			stopClick(event)
			ik.toggleSelected(line.id)
		}}
		onpointerenter={() => ik.hover(line.id)}
		onpointerleave={() => {
			if (ik.hoveredId === line.id) ik.hover(null)
		}}
	/>

	{#if failurePoint}
		<T.Mesh
			position={failurePoint}
			renderOrder={RENDER_ORDER.focused}
			raycast={noRaycast}
		>
			<T.SphereGeometry args={[FAILURE_MARKER_RADIUS]} />
			<T.MeshBasicMaterial
				color={OUTCOME_STYLE[line.outcome].hex}
				transparent
				opacity={LINE_OPACITY}
				depthTest={false}
			/>
		</T.Mesh>
	{/if}
{/each}

{#if ik.whatRanPositions && isWhatRanVisible && mergedId !== null}
	{@const id = mergedId}
	<IKSolutionLine
		positions={ik.whatRanPositions}
		color={isDimmed(id) ? DIMMED_LINE.hex : WHAT_RAN_HEX}
		width={isMergedFocused ? LINE_WIDTH.whatRanFocused : LINE_WIDTH.whatRan}
		opacity={isDimmed(id) ? DIMMED_LINE.opacity : LINE_OPACITY}
		isDashed={false}
		renderOrder={isDimmed(id) ? RENDER_ORDER.line : RENDER_ORDER.focused}
		onclick={(event) => {
			stopClick(event)
			ik.toggleSelected(id)
		}}
		onpointerenter={() => ik.hover(id)}
		onpointerleave={() => {
			if (ik.hoveredId === id) ik.hover(null)
		}}
	/>
{:else if ik.whatRanPositions && isWhatRanVisible}
	<IKSolutionLine
		positions={ik.whatRanPositions}
		color={isDimmed(null) ? DIMMED_LINE.hex : WHAT_RAN_HEX}
		width={LINE_WIDTH.whatRan}
		opacity={isDimmed(null) ? DIMMED_LINE.opacity : LINE_OPACITY}
		isDashed={false}
		renderOrder={isDimmed(null) ? RENDER_ORDER.line : RENDER_ORDER.focused}
	/>
{/if}

{#if ik.scrubberPoint && ik.selectedCandidate}
	<T.Mesh
		position={ik.scrubberPoint}
		renderOrder={RENDER_ORDER.focused}
		raycast={noRaycast}
	>
		<T.SphereGeometry args={[SCRUBBER_DOT_RADIUS]} />
		<T.MeshBasicMaterial
			color={OUTCOME_STYLE[ik.selectedCandidate.outcome].hex}
			transparent
			depthTest={false}
			depthWrite={false}
		/>
	</T.Mesh>
{/if}
