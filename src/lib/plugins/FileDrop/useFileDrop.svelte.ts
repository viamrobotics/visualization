import type { ImportFileEntry } from '#lib/files/import-file-entry.js'

import { collectDroppedFiles } from './dropped-files'

type DropStates = 'inactive' | 'hovering' | 'loading'

const hasDraggedFiles = (dataTransfer: DataTransfer | null): boolean => {
	return dataTransfer?.types?.includes('Files') ?? false
}

/**
 * Window drag handlers that hand every dropped file, folders walked, to `importFiles`.
 * `onError` hears only failures to read the drop itself.
 */
export const useFileDrop = (
	importFiles: (entries: ImportFileEntry[]) => Promise<void>,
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
			await importFiles(await collectDroppedFiles(dataTransfer))
		} catch (error) {
			console.error('Dropped files failed to load.', error)
			onError('Dropped files failed to load.')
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
