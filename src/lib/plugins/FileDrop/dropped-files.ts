/** A dropped file, with its path relative to the drop. A loose file's path is its name. */
export interface DroppedFileEntry {
	path: string
	file: File
	/** True when the file came out of a dropped folder rather than being dropped itself. */
	fromDirectory: boolean
}

const readEntryFile = (entry: FileSystemFileEntry): Promise<File> =>
	new Promise((resolve, reject) => entry.file(resolve, reject))

const readDirectoryBatch = (reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> =>
	new Promise((resolve, reject) => reader.readEntries(resolve, reject))

/** `readEntries` hands back at most 100 entries per call, so it is called until it returns none. */
const readDirectory = async (entry: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> => {
	const reader = entry.createReader()
	const entries: FileSystemEntry[] = []

	for (;;) {
		const batch = await readDirectoryBatch(reader)
		if (batch.length === 0) return entries
		entries.push(...batch)
	}
}

const isFileEntry = (entry: FileSystemEntry): entry is FileSystemFileEntry => entry.isFile

const isDirectoryEntry = (entry: FileSystemEntry): entry is FileSystemDirectoryEntry =>
	entry.isDirectory

const walkEntry = async (
	entry: FileSystemEntry,
	fromDirectory: boolean,
	out: DroppedFileEntry[]
): Promise<void> => {
	if (isFileEntry(entry)) {
		const file = await readEntryFile(entry)
		out.push({ path: entry.fullPath.replace(/^\/+/, ''), file, fromDirectory })
		return
	}

	if (!isDirectoryEntry(entry)) return

	const children = await readDirectory(entry)
	await Promise.all(children.map((child) => walkEntry(child, true, out)))
}

/**
 * Every file in a drop, descending into dropped folders. The entries are taken synchronously,
 * because a `DataTransfer` is emptied once the drop handler returns. A browser without
 * `webkitGetAsEntry` gets the loose files only.
 */
export const collectDroppedFiles = (dataTransfer: DataTransfer): Promise<DroppedFileEntry[]> => {
	const looseFiles = [...dataTransfer.files]
	const entries = [...(dataTransfer.items ?? [])]
		.filter((item) => item.kind === 'file')
		.map((item) => item.webkitGetAsEntry?.() ?? null)

	if (entries.length === 0 || entries.includes(null)) {
		return Promise.resolve(
			looseFiles.map((file) => ({ path: file.name, file, fromDirectory: false }))
		)
	}

	const out: DroppedFileEntry[] = []
	return Promise.all(entries.map((entry) => walkEntry(entry as FileSystemEntry, false, out))).then(
		() => out
	)
}
