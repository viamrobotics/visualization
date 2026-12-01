import { describe, expect, it } from 'vitest'

import { isVersionAtLeast } from '#lib/isVersionAtLeast.js'

const MINIMUM = 'v0.1.609'

describe('isVersionAtLeast', () => {
	it.each([
		['the minimum itself', 'v0.1.609'],
		['a later patch', 'v0.1.610'],
		['a patch that only sorts later as a number', 'v0.1.1000'],
		['a later minor with a lower patch', 'v0.2.0'],
		['a later major', 'v1.0.0'],
		[
			'a pseudo-version built after the minimum was tagged',
			'v0.1.610-0.20261201000000-abcdef123456',
		],
		['a version without the v prefix', '0.1.609'],
	])('accepts %s', (_name, version) => {
		expect(isVersionAtLeast(version, MINIMUM)).toBe(true)
	})

	it.each([
		['an earlier patch', 'v0.1.608'],
		['a patch that only sorts earlier as a string', 'v0.1.61'],
		[
			'a pseudo-version built before the minimum was tagged',
			'v0.1.609-0.20261120000000-abcdef123456',
		],
		['rdk’s answer when the api dependency is missing', '?'],
		['rdk’s answer when build info is unreadable', 'unknown'],
		['an empty string', ''],
	])('rejects %s', (_name, version) => {
		expect(isVersionAtLeast(version, MINIMUM)).toBe(false)
	})
})
