<script lang="ts">
	import { NumberField } from '@viamrobotics/prime-controls'

	import type { TrajectoryPlayer } from '#lib/motion/trajectoryPlayer.svelte.js'

	import TrajectoryScrubber from '#lib/components/motion/TrajectoryScrubber.svelte'

	import type { IKCandidate } from './ik-candidates'
	import type { PoseKind, PoseSet } from './pose-sets'

	import IKStatusDot from './IKStatusDot.svelte'
	import { MAX_PATH_STEPS, MIN_PATH_STEPS } from './interpolate-configuration'
	import { hasSolution, IK_STATUS_LABEL, isScored } from './parse-ik-solutions'
	import { PATH_STYLE } from './pose-sets'

	interface Props {
		candidate: IKCandidate
		poseSets: PoseSet[]
		poseVisibility: Record<PoseKind, boolean>
		setPoseVisible: (kind: PoseKind, visible: boolean) => void
		pathSteps: number
		pathPlayer: TrajectoryPlayer
		lastGoodStepIndex: number | null
		setPathSteps: (steps: number) => void
	}

	const {
		candidate,
		poseSets,
		poseVisibility,
		setPoseVisible,
		pathSteps,
		pathPlayer,
		lastGoodStepIndex,
		setPathSteps,
	}: Props = $props()

	const stepsInputID = $props.id()
	const stepsLabelID = `${stepsInputID}-label`

	let isExpanded = $state(false)

	const cost = $derived(candidate.solution.cost)
	const detail = $derived(candidate.solution.error ?? candidate.solution.firstError ?? '')
	// Roughly the two lines the clamp shows — below it the reveal control is just noise.
	const isClampable = $derived(detail.length > 120)
	const hasStartPose = $derived(poseSets.some((poseSet) => poseSet.kind === 'start'))
	const isSolved = $derived(hasSolution(candidate.solution))
</script>

<div class="border-light flex shrink-0 flex-col gap-2 border-t p-2">
	<div class="flex items-center gap-2">
		<IKStatusDot
			status={candidate.status}
			labelled
		/>
		<span class="min-w-0 truncate">{candidate.seed} · #{candidate.indexInSeed + 1}</span>
		<span class="text-subtle-1 ml-auto shrink-0">{IK_STATUS_LABEL[candidate.status]}</span>
		<span class="font-roboto-mono shrink-0 tabular-nums">
			{#if isScored(cost)}
				{cost.toFixed(4)}
			{:else}
				<span class="text-subtle-2">unscored</span>
			{/if}
		</span>
	</div>

	<div class="flex flex-wrap items-center gap-1">
		<span class="text-subtle-1 mr-0.5">Show</span>
		{#each poseSets as poseSet (poseSet.kind)}
			{@const isShown = poseVisibility[poseSet.kind]}
			<button
				type="button"
				aria-pressed={isShown}
				class={[
					'flex items-center gap-1 rounded border px-1.5 py-0.5',
					'hover:bg-ghost-light focus-visible:ring-info-dark focus-visible:ring-1 focus-visible:outline-none',
					isShown ? 'border-medium bg-light' : 'border-light text-subtle-2',
				]}
				onclick={() => setPoseVisible(poseSet.kind, !isShown)}
			>
				<span
					class={[
						'size-2 shrink-0 rounded-full',
						poseSet.style.swatchClass,
						// Hollow rather than hidden, so the row keeps its shape and the colour stays legible.
						!isShown && 'opacity-40',
					]}
					aria-hidden="true"
				></span>
				{poseSet.label}
			</button>
		{/each}

		{#if pathPlayer.totalSteps > 0}
			{@const isShown = poseVisibility.path}
			<button
				type="button"
				aria-pressed={isShown}
				class={[
					'flex items-center gap-1 rounded border px-1.5 py-0.5',
					'hover:bg-ghost-light focus-visible:ring-info-dark focus-visible:ring-1 focus-visible:outline-none',
					isShown ? 'border-medium bg-light' : 'border-light text-subtle-2',
				]}
				onclick={() => setPoseVisible('path', !isShown)}
			>
				<span
					class={['size-2 shrink-0 rounded-full', PATH_STYLE.swatchClass, !isShown && 'opacity-40']}
					aria-hidden="true"
				></span>
				Path
			</button>
		{/if}
	</div>

	{#if pathPlayer.totalSteps > 0}
		<div class="flex flex-col gap-1">
			<div class="flex items-center gap-2">
				<label
					id={stepsLabelID}
					class="text-subtle-1"
					for={stepsInputID}
				>
					Interpolate
				</label>
				<NumberField
					id={stepsInputID}
					aria-labelledby={stepsLabelID}
					min={MIN_PATH_STEPS}
					max={MAX_PATH_STEPS}
					step={1}
					class="w-16"
					bind:value={
						() => pathSteps,
						(next) => {
							if (next !== undefined) setPathSteps(next)
						}
					}
				/>
				<span class="text-subtle-1">steps from start to end</span>
			</div>

			<TrajectoryScrubber
				player={pathPlayer}
				label="IK path"
				highlight={lastGoodStepIndex === null
					? undefined
					: { step: lastGoodStepIndex, label: 'last good' }}
			/>
		</div>
	{:else if candidate.status === 'invalid' && isSolved}
		<p class="text-subtle-2">
			No path to walk — this candidate's end pose is itself in collision, so the goal is the problem
			rather than the route to it.
		</p>
	{/if}

	{#if !hasStartPose}
		<p class="text-subtle-2">
			Start pose unavailable — the request carries no start configuration.
		</p>
	{/if}

	{#if detail}
		<div class="border-light bg-extralight rounded border p-1.5">
			<p class={['font-roboto-mono text-[11px] break-words', !isExpanded && 'line-clamp-2']}>
				{detail}
			</p>
			{#if isClampable}
				<button
					type="button"
					class="text-link hover:text-link focus-visible:ring-info-dark mt-1 rounded focus-visible:ring-1 focus-visible:outline-none"
					aria-expanded={isExpanded}
					onclick={() => (isExpanded = !isExpanded)}
				>
					{isExpanded ? 'Show less' : 'Show more'}
				</button>
			{/if}
		</div>
	{:else if !isSolved}
		<p class="text-subtle-1">
			The solver returned no configuration for this seed, so there is no pose to draw — it failed
			before producing a candidate rather than producing one that collides.
		</p>
	{:else}
		<p class="text-subtle-2">No failure detail was recorded for this candidate.</p>
	{/if}
</div>
