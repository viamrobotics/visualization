/**
 * Merges the per-arch latest-mac-<ARCH>.yml files the mac release legs upload into the one
 * latest-mac.yml electron-updater reads, and prints it. The first file supplies every field but
 * `files`, and each file's `files` entries are listed in argument order. Dependency free, since the
 * release workflow runs it without `pnpm install`.
 * Usage: node scripts/merge-mac-update-metadata.mjs <latest-mac-a.yml> <latest-mac-b.yml>...
 * Exit 1 when fewer than two files are given, a file has no `files:` list, or the versions differ.
 */
import { readFileSync } from 'node:fs'

const FILES_KEY = 'files:'
const VERSION_PATTERN = /^version: (.+)$/m

/** The file's lines, split at its top-level `files:` list. */
const splitAtFilesList = (filePath) => {
	const lines = readFileSync(filePath, 'utf8').trimEnd().split('\n')
	const start = lines.indexOf(FILES_KEY)
	if (start === -1) throw new Error(`${filePath} has no top-level ${FILES_KEY} list`)
	const afterList = lines.findIndex((line, index) => index > start && /^\S/.test(line))
	const end = afterList === -1 ? lines.length : afterList
	return {
		before: lines.slice(0, start + 1),
		entries: lines.slice(start + 1, end),
		after: lines.slice(end),
	}
}

const paths = process.argv.slice(2)
if (paths.length < 2) throw new Error('Pass at least two latest-mac-<ARCH>.yml files')

const versions = new Set(
	paths.map((filePath) => readFileSync(filePath, 'utf8').match(VERSION_PATTERN)?.[1])
)
if (versions.size !== 1)
	throw new Error(`The files disagree on version: ${[...versions].join(', ')}`)

const [first, ...rest] = paths.map((filePath) => splitAtFilesList(filePath))
const entries = [first, ...rest].flatMap((parts) => parts.entries)
console.log([...first.before, ...entries, ...first.after].join('\n'))
