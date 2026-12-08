import { useToast } from '@viamrobotics/prime-ui'

import type { ImportFileEntry } from './import-file-entry'

import { importFiles } from './import-files'
import { useFileHandlers } from './useFileHandlers.svelte'

/** Imports files through the registered importers, reporting each outcome as a toast. */
export const useImportFiles = (part: string) => {
	const toast = useToast()
	const fileHandlers = useFileHandlers(part)

	return (entries: readonly ImportFileEntry[]): Promise<void> =>
		importFiles(entries, fileHandlers.importers, ({ level, message }) => toast[level](message))
}
