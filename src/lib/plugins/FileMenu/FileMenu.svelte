<script
	module
	lang="ts"
>
	import type { FileImporter } from '#lib/files/useFileHandlers.svelte.js'

	const formatExtensions = (importer: FileImporter): string[] =>
		importer.extensions.map((extension) => `.${extension}`)
</script>

<script lang="ts">
	import { mdiChevronDown, mdiChevronUp, mdiFileOutline } from '@mdi/js'
	import { Icon, useToast } from '@viamrobotics/prime-ui'
	import { SvelteSet } from 'svelte/reactivity'

	import type { FileExporter } from '#lib/files/useFileHandlers.svelte.js'

	import Popover from '#lib/components/overlay/Popover.svelte'
	import WorkspacePortal from '#lib/components/overlay/Portals/WorkspacePortal.svelte'
	import { pickedFiles } from '#lib/files/picked-files.js'
	import { useFileHandlers } from '#lib/files/useFileHandlers.svelte.js'
	import { useImportFiles } from '#lib/files/useImportFiles.js'

	const importHeadingId = $props.id()
	const exportHeadingId = `${importHeadingId}-export`
	const formatsHeadingId = `${importHeadingId}-formats`

	const toast = useToast()
	const fileHandlers = useFileHandlers('<FileMenu>')
	const importFiles = useImportFiles('<FileMenu>')

	let fileInput = $state<HTMLInputElement>()
	let folderInput = $state<HTMLInputElement>()
	const runningExporters = new SvelteSet<FileExporter>()

	const listedImporters = $derived(fileHandlers.importers.filter((importer) => !importer.hidden))
	const accept = $derived(
		listedImporters.flatMap((importer) => formatExtensions(importer)).join(',')
	)

	function onchange(event: Event & { currentTarget: HTMLInputElement }) {
		const input = event.currentTarget
		if (input.files === null || input.files.length === 0) return

		const entries = pickedFiles(input.files)
		// Cleared so picking the same file again still fires `change`.
		input.value = ''
		void importFiles(entries)
	}

	async function runExporter(exporter: FileExporter) {
		runningExporters.add(exporter)
		try {
			await exporter.run()
		} catch (error) {
			console.error(`${exporter.label} export failed.`, error)
			toast.danger(`${exporter.label} export failed.`)
		} finally {
			runningExporters.delete(exporter)
		}
	}
</script>

<WorkspacePortal>
	<fieldset>
		<!--
			Outside the popover, which unmounts its content on close. Opening the OS file picker
			can close it, and the input must still be mounted when `change` fires.
		-->
		<input
			bind:this={fileInput}
			class="hidden"
			type="file"
			multiple
			{accept}
			{onchange}
		/>
		<input
			bind:this={folderInput}
			class="hidden"
			type="file"
			webkitdirectory
			{onchange}
		/>

		<Popover placement="bottom-end">
			{#snippet trigger(triggerProps, { isOpen })}
				<button
					{...triggerProps}
					class={[
						'text-default flex items-center gap-2 rounded border px-2.5 py-1.5 text-xs',
						'border-gray-5 hover:bg-light active:bg-medium bg-white',
					]}
				>
					<Icon icon={mdiFileOutline} />
					<span class="whitespace-nowrap">File</span>
					<Icon icon={isOpen ? mdiChevronUp : mdiChevronDown} />
				</button>
			{/snippet}

			{#snippet children({ close })}
				<div class="font-public-sans flex w-72 flex-col gap-3 p-3 text-xs">
					{#if listedImporters.length > 0}
						<section
							aria-labelledby={importHeadingId}
							class="flex flex-col gap-2"
						>
							<h2
								id={importHeadingId}
								class="text-heading font-medium"
							>
								Import
							</h2>

							<div class="flex gap-2">
								<button
									class="button button-compact button-outline"
									type="button"
									onclick={() => {
										close()
										fileInput?.click()
									}}
								>
									Open file…
								</button>
								<button
									class="button button-compact button-outline"
									type="button"
									onclick={() => {
										close()
										folderInput?.click()
									}}
								>
									Open folder…
								</button>
							</div>

							<p
								id={formatsHeadingId}
								class="text-subtle-1 pt-1 font-medium"
							>
								Supported formats
							</p>
							<ul
								aria-labelledby={formatsHeadingId}
								class="-mt-1 flex flex-col gap-1"
							>
								{#each listedImporters as importer (importer)}
									<li class="flex items-baseline justify-between gap-3">
										<span class="flex flex-col">
											<span class="text-default">{importer.label}</span>
											{#if importer.description}
												<span class="text-subtle-2">{importer.description}</span>
											{/if}
										</span>
										<span class="text-subtle-1 font-roboto-mono">
											{formatExtensions(importer).join(' ')}
										</span>
									</li>
								{/each}
							</ul>

							<p class="text-subtle-2">
								Files and folders can also be dropped anywhere in the scene.
							</p>
						</section>
					{/if}

					{#if listedImporters.length > 0 && fileHandlers.exporters.length > 0}
						<hr class="border-light" />
					{/if}

					{#if fileHandlers.exporters.length > 0}
						<section
							aria-labelledby={exportHeadingId}
							class="flex flex-col gap-2"
						>
							<h2
								id={exportHeadingId}
								class="text-heading font-medium"
							>
								Export
							</h2>

							{#each fileHandlers.exporters as exporter (exporter)}
								{@const isRunning = runningExporters.has(exporter)}
								<div class="flex items-center justify-between gap-3">
									<span class="flex flex-col">
										<span class="text-default">{exporter.label}</span>
										<span class="text-subtle-2">{exporter.description}</span>
									</span>
									<button
										aria-label={`Export ${exporter.label}`}
										class="button button-compact button-outline"
										type="button"
										disabled={isRunning}
										aria-busy={isRunning}
										onclick={() => runExporter(exporter)}
									>
										{isRunning ? 'Exporting…' : 'Export'}
									</button>
								</div>
							{/each}
						</section>
					{/if}
				</div>
			{/snippet}
		</Popover>
	</fieldset>
</WorkspacePortal>
