import { getContext, setContext, untrack } from 'svelte'

import type { ImportFileEntry } from './import-file-entry'

export type ImportResult = { success: true; warning?: string } | { success: false; message: string }

export interface FileImporter {
	/** Names the format in the File menu's supported list, such as "Point cloud". */
	label: string
	/** A line under the label in the supported list. */
	description?: string
	/** Matched against the end of a file name, without the leading dot. `pb.gz` matches `a.pb.gz`. */
	extensions: readonly string[]
	/** When set, a file name must also start with this to match. */
	prefix?: string
	/** Loads when dropped or picked, but stays out of the supported list and the file picker's filter. */
	hidden?: boolean
	/**
	 * Claims the whole drop: every other file in it is an asset this importer may reference, so none
	 * of them load on their own. A URDF claims its drop, and its meshes are the assets.
	 */
	claimsDrop?: boolean
	/**
	 * Extensions of files this importer's files reference, such as a glTF's `.bin` buffers and
	 * textures. When a file this importer accepts is in a drop, files with these extensions are
	 * passed along in `drop` and are neither loaded on their own nor reported as skipped.
	 */
	assetExtensions?: readonly string[]
	/** `drop` holds every file dropped or picked with `entry`, `entry` included. */
	load: (entry: ImportFileEntry, drop: ImportFileEntry[]) => Promise<ImportResult>
}

export interface FileExporter {
	label: string
	description: string
	/** Reports its own outcome. The File menu reports a rejection for it. */
	run: () => Promise<void>
}

/** The importers and exporters plugins contribute to the File menu and to file drops. */
export const createFileHandlers = () => {
	let importers = $state.raw<FileImporter[]>([])
	let exporters = $state.raw<FileExporter[]>([])

	return {
		get importers() {
			return importers
		},

		get exporters() {
			return exporters
		},

		/** Returns the function that unregisters it. */
		registerImporter(importer: FileImporter): () => void {
			// Untracked, so a caller registering from an effect does not rerun on its own write.
			untrack(() => (importers = [...importers, importer]))
			return () => untrack(() => (importers = importers.filter((other) => other !== importer)))
		},

		/** Returns the function that unregisters it. */
		registerExporter(exporter: FileExporter): () => void {
			untrack(() => (exporters = [...exporters, exporter]))
			return () => untrack(() => (exporters = exporters.filter((other) => other !== exporter)))
		},
	}
}

export type FileHandlers = ReturnType<typeof createFileHandlers>

const key = Symbol('file-handlers-context')

export const provideFileHandlers = () => {
	setContext<FileHandlers>(key, createFileHandlers())
}

export const useFileHandlers = (part: string) => {
	const fileHandlers = getContext<FileHandlers | undefined>(key)
	if (fileHandlers === undefined) {
		throw new Error(`${part} must be rendered inside a <Visualizer>.`)
	}
	return fileHandlers
}
