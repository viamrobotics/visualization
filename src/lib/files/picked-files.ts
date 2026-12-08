import type { ImportFileEntry } from './import-file-entry'

/** A file input's files. A folder pick gives each file its path inside the folder. */
export const pickedFiles = (files: FileList): ImportFileEntry[] =>
	[...files].map((file) => ({ path: file.webkitRelativePath || file.name, file }))
