import type { ImportFileEntry } from './import-file-entry'
import type { FileImporter } from './useFileHandlers.svelte'

import { importerAccepts } from './importer-accepts'

export interface ImportJob {
	importer: FileImporter
	entry: ImportFileEntry
	drop: ImportFileEntry[]
}

export interface ImportPlan {
	jobs: ImportJob[]
	/** Files no importer accepts. */
	skipped: ImportFileEntry[]
	/** Supported files left unloaded because a claiming importer took the drop. */
	crowdedOut: ImportFileEntry[]
}

/**
 * `.DS_Store`, `.git/`, and friends ride along in most folders, and nobody means to import them.
 * Any segment counts, so a file inside a hidden folder is hidden too.
 */
const isHidden = (entry: ImportFileEntry): boolean =>
	entry.path.split('/').some((segment) => segment.startsWith('.'))

const findImporter = (entry: ImportFileEntry, importers: readonly FileImporter[]) =>
	importers.find((importer) => importerAccepts(importer, entry.file.name))

/**
 * Which importer loads which file. A file a claiming importer accepts takes the whole drop, so
 * every other file is its asset and nothing else loads, and other supported files are crowded out. Otherwise each file loads on its own,
 * whether it was dropped loose or came out of a folder, and a file matching the `assetExtensions`
 * of a loading importer rides along as its asset instead of being skipped.
 */
export const planImport = (
	entries: readonly ImportFileEntry[],
	importers: readonly FileImporter[]
): ImportPlan => {
	const drop = entries.filter((entry) => !isHidden(entry))

	const claiming = importers.filter((importer) => importer.claimsDrop)
	const claimed: ImportJob[] = []
	for (const entry of drop) {
		const importer = findImporter(entry, claiming)
		if (importer) claimed.push({ importer, entry, drop })
	}
	if (claimed.length > 0) {
		const claimedEntries = new Set(claimed.map((job) => job.entry))
		const crowdedOut = drop.filter(
			(entry) => !claimedEntries.has(entry) && findImporter(entry, importers) !== undefined
		)
		return { jobs: claimed, skipped: [], crowdedOut }
	}

	const jobs: ImportJob[] = []
	const unclaimed: ImportFileEntry[] = []
	for (const entry of drop) {
		const importer = findImporter(entry, importers)
		if (importer) jobs.push({ importer, entry, drop })
		else unclaimed.push(entry)
	}

	const assets = { extensions: jobs.flatMap(({ importer }) => importer.assetExtensions ?? []) }
	const skipped = unclaimed.filter((entry) => !importerAccepts(assets, entry.file.name))

	return { jobs, skipped, crowdedOut: [] }
}
