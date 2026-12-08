import type { ImportFileEntry } from './import-file-entry'
import type { FileImporter } from './useFileHandlers.svelte'

import { type ImportJob, planImport } from './plan-import'

export interface ImportNotice {
	level: 'success' | 'warning' | 'danger'
	message: string
}

type Notify = (notice: ImportNotice) => void

/** An error when nothing else loads, so a lone unsupported file still reads as a failure. */
const skippedNotice = (skipped: ImportFileEntry[], nothingLoads: boolean): ImportNotice => ({
	level: nothingLoads ? 'danger' : 'warning',
	message:
		skipped.length === 1
			? `${skipped[0].file.name} is not a supported file type.`
			: `Skipped ${skipped.length} files whose types are not supported.`,
})

const crowdedOutNotice = (crowdedOut: ImportFileEntry[], claimer: ImportJob): ImportNotice => ({
	level: 'warning',
	message:
		crowdedOut.length === 1
			? `Skipped ${crowdedOut[0].file.name} because ${claimer.importer.label} files take the whole drop. Load it separately.`
			: `Skipped ${crowdedOut.length} files because ${claimer.importer.label} files take the whole drop. Load them separately.`,
})

const NOTHING_TO_LOAD_NOTICE: ImportNotice = {
	level: 'danger',
	message: 'Nothing to load. Files and folders whose names start with "." are ignored.',
}

const runJob = async ({ importer, entry, drop }: ImportJob, notify: Notify): Promise<void> => {
	const { name } = entry.file
	try {
		const result = await importer.load(entry, drop)
		if (!result.success) notify({ level: 'danger', message: result.message })
		else if (result.warning) notify({ level: 'warning', message: result.warning })
		else notify({ level: 'success', message: `${name} loaded.` })
	} catch (error) {
		console.error(`${name} failed to load.`, error)
		notify({ level: 'danger', message: `${name} failed to load.` })
	}
}

/** Loads every file an importer accepts, notifying once per file as each one settles. */
export const importFiles = async (
	entries: readonly ImportFileEntry[],
	importers: readonly FileImporter[],
	notify: Notify
): Promise<void> => {
	const { jobs, skipped, crowdedOut } = planImport(entries, importers)
	if (entries.length > 0 && jobs.length === 0 && skipped.length === 0) {
		notify(NOTHING_TO_LOAD_NOTICE)
		return
	}
	if (skipped.length > 0) notify(skippedNotice(skipped, jobs.length === 0))
	if (crowdedOut.length > 0) notify(crowdedOutNotice(crowdedOut, jobs[0]))
	await Promise.all(jobs.map((job) => runJob(job, notify)))
}
