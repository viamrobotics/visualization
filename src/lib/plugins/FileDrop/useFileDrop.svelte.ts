import type { FileDropperSuccess } from '#lib/fileDropper.js'

import { collectDroppedFiles, type DroppedFileEntry } from './dropped-files'
import { Extensions, parseFileName, Prefixes, readFile } from './file-names'
import { pcdDropper } from './pcd-dropper'
import { plyDropper } from './ply-dropper'
import { snapshotDropper } from './snapshot-dropper'

type DropStates = 'inactive' | 'hovering' | 'loading'

const hasDraggedFiles = (dataTransfer: DataTransfer | null): boolean => {
	return dataTransfer?.types?.includes('Files') ?? false
}

const readContent = (
	file: File,
	extension: Parameters<typeof readFile>[2]
): Promise<string | ArrayBuffer | null> =>
	new Promise((resolve, reject) => {
		const reader = new FileReader()
		reader.addEventListener('load', () => resolve(reader.result))
		reader.addEventListener('error', () => reject(reader.error))
		readFile(file, reader, extension)
	})

const createFileDropper = (extension: string, prefix: string | undefined) => {
	switch (prefix) {
		case Prefixes.Snapshot: {
			return snapshotDropper
		}
	}

	switch (extension) {
		case Extensions.PCD: {
			return pcdDropper
		}
		case Extensions.PLY: {
			return plyDropper
		}
	}

	return undefined
}

export const useFileDrop = (
	onSuccess: (result: FileDropperSuccess) => void,
	onError: (message: string) => void
) => {
	let dropState = $state<DropStates>('inactive')

	const ondragenter = (event: DragEvent) => {
		if (!hasDraggedFiles(event.dataTransfer)) return

		// A drop event only fires when dragenter cancels its default handling.
		event.preventDefault()
		dropState = 'hovering'
	}

	const ondragover = (event: DragEvent) => {
		if (!hasDraggedFiles(event.dataTransfer)) return

		// A drop event only fires when dragover cancels its default handling.
		event.preventDefault()
	}

	const ondragleave = (event: DragEvent) => {
		// A null relatedTarget means the pointer left the window, not that it moved onto a child element.
		if (event.relatedTarget === null) {
			dropState = 'inactive'
		}
	}

	const handleError = (error: string) => {
		onError(error)
	}

	const loadLooseFile = async ({ file }: DroppedFileEntry): Promise<void> => {
		const fileName = parseFileName(file.name)
		if (!fileName.success) {
			handleError(fileName.error.message)
			return
		}

		const { extension, prefix } = fileName
		const dropper = createFileDropper(extension, prefix)
		if (!dropper) {
			handleError(`${file.name} is not a supported file type.`)
			return
		}

		let content: string | ArrayBuffer | null
		try {
			content = await readContent(file, extension)
		} catch (error) {
			console.error(`${file.name} failed to load.`, error)
			handleError(`${file.name} failed to load.`)
			return
		}

		const result = await dropper({ name: file.name, extension, prefix, content })
		if (result.success) onSuccess(result)
		else handleError(result.error.message)
	}

	const loadUrdf = async (urdf: DroppedFileEntry, assets: DroppedFileEntry[]): Promise<void> => {
		try {
			// Loaded on demand: urdf-loader pulls in the Collada loader, which nothing else needs.
			const { urdfDropper } = await import('./urdf-dropper')
			const result = await urdfDropper(urdf, assets)
			if (result.success) onSuccess(result)
			else handleError(result.error.message)
		} catch (error) {
			console.error(`${urdf.file.name} failed to load.`, error)
			handleError(`${urdf.file.name} failed to load.`)
		}
	}

	/**
	 * A drop holding a URDF is a robot description: every other file in it is a mesh the URDF
	 * may reference. Otherwise each loose file loads on its own, and a folder without a URDF
	 * has nothing to load.
	 */
	const loadDrop = (dropped: DroppedFileEntry[]): Promise<void>[] => {
		const urdfs = dropped.filter(({ path }) => path.toLowerCase().endsWith(`.${Extensions.URDF}`))
		if (urdfs.length > 0) return urdfs.map((urdf) => loadUrdf(urdf, dropped))

		const looseFiles = dropped.filter(({ fromDirectory }) => !fromDirectory)
		if (looseFiles.length < dropped.length) {
			handleError(`A dropped folder must contain a .${Extensions.URDF} file.`)
		}
		return looseFiles.map((entry) => loadLooseFile(entry))
	}

	const ondrop = async (event: DragEvent) => {
		const { dataTransfer } = event
		if (dataTransfer === null || !hasDraggedFiles(dataTransfer)) {
			dropState = 'inactive'
			return
		}

		event.preventDefault()
		if (dataTransfer.files.length === 0) {
			dropState = 'inactive'
			return
		}

		dropState = 'loading'
		try {
			await Promise.all(loadDrop(await collectDroppedFiles(dataTransfer)))
		} catch (error) {
			console.error('Dropped files failed to load.', error)
			handleError('Dropped files failed to load.')
		} finally {
			dropState = 'inactive'
		}
	}

	return {
		get dropState() {
			return dropState
		},

		ondrop,
		ondragenter,
		ondragover,
		ondragleave,
	}
}
