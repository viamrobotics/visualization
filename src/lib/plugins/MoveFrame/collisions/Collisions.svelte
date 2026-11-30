<!--
@component

The collision readout inside a move panel.

Reads the shared `collisionReports` store, which one `CollisionDetector` writes for every
open panel. Staged pairs lead, because where the move would put things is the warning
worth acting on before pressing Execute.
-->
<script lang="ts">
	import CompactBanner from '#lib/components/overlay/CompactBanner.svelte'

	import { type CollisionReport, collisionReports } from './collisionStore.svelte'

	const reports = $derived(collisionReports.current)
	const staged = $derived(reports.filter((report) => report.staged))
	const live = $derived(reports.filter((report) => !report.staged))
</script>

{#snippet pairList(items: CollisionReport[])}
	<ul class="font-roboto-mono flex flex-col gap-0.5">
		{#each items as report (`${report.a}\0${report.b}`)}
			<li class="flex flex-wrap items-center gap-1.5">
				<span class="text-default">{report.a}</span>
				<span
					class="text-subtle-2"
					aria-hidden="true">↔</span
				>
				<span class="text-default">{report.b}</span>
			</li>
		{/each}
	</ul>
{/snippet}

<section
	class="flex flex-col gap-2"
	aria-label="Collisions"
>
	<strong class="font-semibold">collisions</strong>

	{#if staged.length > 0}
		<!-- `role={null}`: staged collisions come and go on every drag frame, so they must not announce. -->
		<CompactBanner
			variant="danger"
			role={null}
			title="Move would collide ({staged.length})"
		>
			{@render pairList(staged)}
		</CompactBanner>
	{/if}

	{#if live.length > 0}
		<div class="flex flex-col gap-1">
			<span class="text-subtle-2">Currently touching ({live.length})</span>
			{@render pairList(live)}
		</div>
	{/if}

	{#if staged.length === 0 && live.length === 0}
		<p class="text-subtle-2">
			Nothing intersecting. An arm is never checked against its own links.
		</p>
	{/if}
</section>
