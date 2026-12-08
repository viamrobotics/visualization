/**
 * Path segments of an asset reference or a dropped file, lowercased. `.` and `..` are dropped
 * rather than resolved: matching is by trailing segments, which a relative prefix never reaches.
 */
const segmentsOf = (path: string): string[] =>
	path
		.replace(/^file:\/\//, '')
		.toLowerCase()
		.split('/')
		.filter((segment) => !['', '.', '..'].includes(segment))

const endsWithSegments = (path: string[], suffix: string[]): boolean =>
	suffix.length <= path.length &&
	suffix.every((segment, index) => segment === path[path.length - suffix.length + index])

/**
 * Finds the dropped asset a reference points at, such as a URDF mesh or a glTF buffer. A
 * `package://` URL names a ROS package the browser cannot see, and a dropped folder may start
 * above or below that package, so the reference is matched by its trailing path segments: longest suffix first, down to the bare
 * file name. A suffix matching more than one asset is ambiguous and keeps shortening only while
 * a longer suffix had no match at all, so an ambiguous reference resolves to nothing.
 *
 * Case is ignored, since files written on case-insensitive filesystems often disagree with the
 * files' own case.
 */
export const createTrailingPathLookup = <T extends { path: string }>(assets: T[]) => {
	const indexed = assets.map((asset) => ({ asset, segments: segmentsOf(asset.path) }))

	return (reference: string): T | undefined => {
		const wanted = segmentsOf(reference)

		for (let length = wanted.length; length > 0; length -= 1) {
			const suffix = wanted.slice(-length)
			const matches = indexed.filter(({ segments }) => endsWithSegments(segments, suffix))
			if (matches.length === 1) return matches[0]?.asset
			if (matches.length > 1) return undefined
		}

		return undefined
	}
}
