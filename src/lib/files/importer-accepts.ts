import type { FileImporter } from './useFileHandlers.svelte'

type Matcher = Pick<FileImporter, 'extensions' | 'prefix'>

/** The importer extension a file name ends with, ignoring case, or undefined when it matches none. */
export const matchedExtension = (importer: Matcher, fileName: string): string | undefined => {
	if (importer.prefix !== undefined && !fileName.startsWith(importer.prefix)) return undefined

	const lower = fileName.toLowerCase()
	return importer.extensions.find((extension) => lower.endsWith(`.${extension}`))
}

export const importerAccepts = (importer: Matcher, fileName: string): boolean =>
	matchedExtension(importer, fileName) !== undefined
