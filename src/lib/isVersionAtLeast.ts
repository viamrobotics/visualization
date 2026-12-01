const SEMANTIC_VERSION = /^v?(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/

const parse = (version: string) => {
	const match = SEMANTIC_VERSION.exec(version)
	if (!match) return undefined
	const [, major, minor, patch, prerelease] = match
	return { core: [Number(major), Number(minor), Number(patch)], isPrerelease: !!prerelease }
}

/**
 * Whether a semantic version such as a Go module's `v0.1.610` is at or after `minimum`.
 *
 * A prerelease sorts before its release, so a Go pseudo-version `v0.1.609-0.<time>-<hash>`,
 * built from a commit before `v0.1.609` was tagged, reads as older than `v0.1.609`. A version
 * that does not parse, such as rdk's `"?"` or `"unknown"`, reads as false.
 */
export const isVersionAtLeast = (version: string, minimum: string): boolean => {
	const actual = parse(version)
	const floor = parse(minimum)
	if (!actual || !floor) return false

	for (const [index, part] of actual.core.entries()) {
		const floorPart = floor.core[index] ?? 0
		if (part !== floorPart) return part > floorPart
	}

	return !actual.isPrerelease || floor.isPrerelease
}
