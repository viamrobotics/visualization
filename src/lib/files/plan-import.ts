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
}

/** `.DS_Store` and friends ride along in most folders, and nobody means to import them. */
const isDotFile = (entry: ImportFileEntry): boolean => entry.file.name.startsWith('.')

const findImporter = (entry: ImportFileEntry, importers: readonly FileImporter[]) =>
	importers.find((importer) => importerAccepts(importer, entry.file.name))

/**
 * Which importer loads which file. A file a claiming importer accepts takes the whole drop, so
 * every other file is its asset and nothing else loads. Otherwise each file loads on its own,
 * whether it was dropped loose or came out of a folder, and a file matching the `assetExtensions`
 * of a loading importer rides along as its asset instead of being skipped.
 */
export const planImport = (
	entries: readonly ImportFileEntry[],
	importers: readonly FileImporter[]
): ImportPlan => {
	const drop = entries.filter((entry) => !isDotFile(entry))

	const claiming = importers.filter((importer) => importer.claimsDrop)
	const claimed: ImportJob[] = []
	for (const entry of drop) {
		const importer = findImporter(entry, claiming)
		if (importer) claimed.push({ importer, entry, drop })
	}
	if (claimed.length > 0) return { jobs: claimed, skipped: [] }

	const jobs: ImportJob[] = []
	const unclaimed: ImportFileEntry[] = []
	for (const entry of drop) {
		const importer = findImporter(entry, importers)
		if (importer) jobs.push({ importer, entry, drop })
		else unclaimed.push(entry)
	}

	const assets = { extensions: jobs.flatMap(({ importer }) => importer.assetExtensions ?? []) }
	const skipped = unclaimed.filter((entry) => !importerAccepts(assets, entry.file.name))

	return { jobs, skipped }
}
