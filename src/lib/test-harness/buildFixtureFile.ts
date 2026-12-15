import { commands } from 'vitest/browser'

/** A `File` holding the bytes of a committed fixture, named for its last path segment. `path` is from the repo root. */
export async function buildFixtureFile(path: string): Promise<File> {
	const base64 = await commands.readFile(path, 'base64')
	const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
	return new File([bytes], path.split('/').at(-1) ?? path)
}
